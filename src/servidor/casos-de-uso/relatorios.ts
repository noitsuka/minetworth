import 'server-only';
import { type AnyColumn, type SQL, and, asc, between, eq, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { TIPOS_DE_CONTA, ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarMesesAoMes, fimDoMes, primeiroDiaDoMes } from '@/dominio/datas';
import { categoria, conta, divida, lancamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';

/** Meses no formato AAAA-MM, os dois incluídos. */
export interface Periodo {
  de: string;
  ate: string;
}

/**
 * competencia: receitas e despesas pela data do lançamento, em qualquer conta ou cartão;
 * cada parcela no mês dela. caixa: o que entrou e saiu das contas do dia a dia, com o
 * cartão chegando pelo pagamento da fatura.
 */
export type Regime = 'competencia' | 'caixa';

const TIPOS_DO_DIA_A_DIA = TIPOS_DE_CONTA.filter(ehContaDoDiaADia);

/** O estorno herda da compra estornada a ligação com série, parcelamento ou dívida. */
const original = alias(lancamento, 'original');

const mesDa = (data: AnyColumn) => sql<string>`to_char(${data}, 'YYYY-MM')`;

const somaSe = (valor: AnyColumn | SQL, condicao: SQL | undefined) =>
  sql<number>`coalesce(sum(${valor}) filter (where ${condicao}), 0)`.mapWith(Number);

const noPeriodo = ({ de, ate }: Periodo) => between(lancamento.data, primeiroDiaDoMes(de), fimDoMes(primeiroDiaDoMes(ate)));

function mesesDo({ de, ate }: Periodo): string[] {
  const meses: string[] = [];
  for (let mes = de; mes <= ate; mes = adicionarMesesAoMes(mes, 1)) meses.push(mes);
  return meses;
}

function umPorMes<T extends { mes: string }>(periodo: Periodo, linhas: T[], vazio: Omit<T, 'mes'>): T[] {
  const porMes = new Map(linhas.map((l) => [l.mes, l]));
  return mesesDo(periodo).map((mes) => porMes.get(mes) ?? ({ ...vazio, mes } as T));
}

export interface ReceitasEDespesasDoMes {
  mes: string;
  receitas: number;
  /** Líquidas de estornos. */
  despesas: number;
}

/** Só lançamentos efetivados. Transferências não contam, salvo o pagamento de fatura no caixa. */
export async function receitasEDespesasPorMes(
  { tx, usuarioId }: Escopo,
  { regime, ...periodo }: Periodo & { regime: Regime },
): Promise<ReceitasEDespesasDoMes[]> {
  const receitaOuDespesa = inArray(lancamento.tipo, ['receita', 'despesa']);
  const transferenciasParaCartoes = tx
    .select({ id: lancamento.transferenciaId })
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.tipo, 'transferencia'), eq(conta.tipo, 'cartao_credito')));
  const mes = mesDa(lancamento.data);

  const linhas = await tx
    .select({
      mes,
      receitas: somaSe(lancamento.valor, eq(lancamento.tipo, 'receita')),
      despesas: somaSe(sql`-${lancamento.valor}`, ne(lancamento.tipo, 'receita')),
    })
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.efetivado, true),
        noPeriodo(periodo),
        regime === 'competencia'
          ? receitaOuDespesa
          : and(
              inArray(conta.tipo, TIPOS_DO_DIA_A_DIA),
              // A perna que sai da conta para o cartão é o pagamento da fatura.
              or(receitaOuDespesa, inArray(lancamento.transferenciaId, transferenciasParaCartoes)),
            ),
      ),
    )
    .groupBy(mes);
  return umPorMes(periodo, linhas, { receitas: 0, despesas: 0 });
}

export interface GastoDaCategoria {
  categoriaId: string;
  nome: string;
  cor: string;
  total: number;
  /** Fração do total gasto no período, de 0 a 1. */
  participacao: number;
}

/**
 * Despesas efetivadas por competência, líquidas de estornos. Categoria em que os estornos
 * do período superam os gastos fica de fora: não há gasto a repartir.
 */
export async function gastosPorCategoria({ tx, usuarioId }: Escopo, periodo: Periodo): Promise<GastoDaCategoria[]> {
  const linhas = await tx
    .select({
      categoriaId: categoria.id,
      nome: categoria.nome,
      cor: categoria.cor,
      total: sql<number>`-sum(${lancamento.valor})`.mapWith(Number),
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.tipo, 'despesa'), eq(lancamento.efetivado, true), noPeriodo(periodo)))
    .groupBy(categoria.id)
    .having(sql`sum(${lancamento.valor}) < 0`)
    .orderBy(sql`sum(${lancamento.valor})`, asc(categoria.nome));
  const soma = linhas.reduce((total, l) => total + l.total, 0);
  return linhas.map((l) => ({ ...l, participacao: l.total / soma }));
}

export interface PatrimonioDoMes {
  mes: string;
  /** Contas do dia a dia. */
  contas: number;
  investimentos: number;
  /** O que se deve nos cartões: compras e parcelas com data até o fim do mês, menos pagamentos e estornos. */
  cartoes: number;
  /** Parcelas de dívidas ainda não pagas no fim do mês. */
  dividas: number;
  patrimonioLiquido: number;
}

/**
 * Posição no fim de cada mês, reconstruída do livro: o saldo numa data é a soma dos
 * lançamentos efetivados até ela. No mês atual e nos seguintes, vale a posição de hoje.
 * Uma dívida conta a partir do cadastro; antes dele, o app não sabia dela.
 */
export async function evolucaoPatrimonial({ tx, usuarioId, hoje }: Escopo, periodo: Periodo): Promise<PatrimonioDoMes[]> {
  const fim = fimDoMes(primeiroDiaDoMes(periodo.ate));
  const corte = fim < hoje ? fim : hoje;
  // O que aconteceu antes do período entra no primeiro mês e forma a posição inicial.
  const mesNoPeriodo = (data: AnyColumn | SQL) =>
    sql<string>`to_char(greatest(${data}, ${primeiroDiaDoMes(periodo.de)}::date), 'YYYY-MM')`;
  // Cadastrada à noite no Brasil, a dívida já tem a data de amanhã em UTC.
  const cadastro = sql`least(${divida.criadaEm}::date, ${hoje}::date)`;
  const parcelaDeDivida = sql`${lancamento.tipo} = 'despesa' and ${lancamento.dividaId} is not null`;

  const movimentos = await tx
    .select({
      mes: mesNoPeriodo(lancamento.data),
      contas: somaSe(lancamento.valor, inArray(conta.tipo, TIPOS_DO_DIA_A_DIA)),
      investimentos: somaSe(lancamento.valor, eq(conta.tipo, 'investimento')),
      cartoes: somaSe(sql`-${lancamento.valor}`, eq(conta.tipo, 'cartao_credito')),
      dividasPagas: somaSe(sql`-${lancamento.valor}`, sql`${parcelaDeDivida} and ${lancamento.data} >= ${cadastro}`),
    })
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .leftJoin(divida, eq(divida.id, lancamento.dividaId))
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.efetivado, true), lte(lancamento.data, corte)))
    // Pela posição: o mês leva um parâmetro, e o Postgres não iguala dois parâmetros.
    .groupBy(sql`1`);

  const contraidas = await tx
    .select({ mes: mesNoPeriodo(cadastro), valor: sql<number>`-sum(${lancamento.valor})`.mapWith(Number) })
    .from(divida)
    .innerJoin(lancamento, eq(lancamento.dividaId, divida.id))
    .where(
      and(
        eq(divida.usuarioId, usuarioId),
        sql`${parcelaDeDivida} and ${cadastro} <= ${corte}`,
        // Pagas antes do cadastro nunca foram dívida no app.
        sql`not (${lancamento.efetivado} and ${lancamento.data} < ${cadastro})`,
      ),
    )
    .groupBy(sql`1`);

  const movimentosPorMes = new Map(movimentos.map((m) => [m.mes, m]));
  const contraidasPorMes = new Map(contraidas.map((c) => [c.mes, c.valor]));
  let contas = 0;
  let investimentos = 0;
  let cartoes = 0;
  let dividas = 0;
  return mesesDo(periodo).map((mes) => {
    const m = movimentosPorMes.get(mes);
    contas += m?.contas ?? 0;
    investimentos += m?.investimentos ?? 0;
    cartoes += m?.cartoes ?? 0;
    dividas += (contraidasPorMes.get(mes) ?? 0) - (m?.dividasPagas ?? 0);
    return { mes, contas, investimentos, cartoes, dividas, patrimonioLiquido: contas + investimentos - cartoes - dividas };
  });
}

export interface FixosEVariaveisDoMes {
  mes: string;
  /** De contas fixas e assinaturas (séries). */
  recorrentes: number;
  parceladas: number;
  avulsas: number;
}

/** Despesas efetivadas por competência: as três somam a despesa do mês em receitasEDespesasPorMes. */
export async function fixosEVariaveis({ tx, usuarioId }: Escopo, periodo: Periodo): Promise<FixosEVariaveisDoMes[]> {
  const recorrente = sql`(coalesce(${original.recorrenciaId}, ${lancamento.recorrenciaId}) is not null)`;
  const parcelada = sql`(coalesce(${original.parcelamentoId}, ${lancamento.parcelamentoId}) is not null)`;
  const valor = sql`-${lancamento.valor}`;
  const mes = mesDa(lancamento.data);
  const linhas = await tx
    .select({
      mes,
      recorrentes: somaSe(valor, recorrente),
      parceladas: somaSe(valor, sql`not ${recorrente} and ${parcelada}`),
      avulsas: somaSe(valor, sql`not ${recorrente} and not ${parcelada}`),
    })
    .from(lancamento)
    .leftJoin(original, eq(original.id, lancamento.estornoDeId))
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.tipo, 'despesa'), eq(lancamento.efetivado, true), noPeriodo(periodo)))
    .groupBy(mes);
  return umPorMes(periodo, linhas, { recorrentes: 0, parceladas: 0, avulsas: 0 });
}

export interface ComprometimentoDaRenda {
  mes: string;
  /** Contas fixas, parcelas e parcelas de dívidas do mês, pagas ou pendentes, menos estornos delas. */
  compromissos: number;
  /** Receitas do mês, recebidas ou previstas. */
  receitas: number;
  /** compromissos ÷ receitas; null quando o mês não tem receita. */
  proporcao: number | null;
}

export async function comprometimentoDaRenda({ tx, usuarioId }: Escopo, mes: string): Promise<ComprometimentoDaRenda> {
  const compromisso = sql`coalesce(${original.recorrenciaId}, ${original.parcelamentoId}, ${original.dividaId},
    ${lancamento.recorrenciaId}, ${lancamento.parcelamentoId}, ${lancamento.dividaId}) is not null`;
  const [linha] = await tx
    .select({
      compromissos: somaSe(sql`-${lancamento.valor}`, sql`${lancamento.tipo} = 'despesa' and ${compromisso}`),
      receitas: somaSe(lancamento.valor, eq(lancamento.tipo, 'receita')),
    })
    .from(lancamento)
    .leftJoin(original, eq(original.id, lancamento.estornoDeId))
    .where(and(eq(lancamento.usuarioId, usuarioId), noPeriodo({ de: mes, ate: mes })));
  const compromissos = linha?.compromissos ?? 0;
  const receitas = linha?.receitas ?? 0;
  return { mes, compromissos, receitas, proporcao: receitas > 0 ? compromissos / receitas : null };
}

export interface FaturaDoMes {
  cartaoId: string;
  nome: string;
  cor: string;
  /** Como em listarFaturas: compras, encargos e ajustes menos estornos, inclusive cobranças previstas. */
  total: number;
}

export interface FaturasDoMes {
  /** Mês do vencimento. */
  mes: string;
  faturas: FaturaDoMes[];
}

export async function faturasPorMes({ tx, usuarioId }: Escopo, periodo: Periodo): Promise<FaturasDoMes[]> {
  const mes = mesDa(lancamento.fatura);
  const linhas = await tx
    .select({ mes, cartaoId: conta.id, nome: conta.nome, cor: conta.cor, total: sql<number>`-sum(${lancamento.valor})`.mapWith(Number) })
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        ne(lancamento.tipo, 'transferencia'),
        between(lancamento.fatura, primeiroDiaDoMes(periodo.de), primeiroDiaDoMes(periodo.ate)),
      ),
    )
    .groupBy(mes, conta.id)
    .orderBy(asc(conta.nome));
  const porMes = Map.groupBy(linhas, (l) => l.mes);
  return mesesDo(periodo).map((m) => ({
    mes: m,
    faturas: (porMes.get(m) ?? []).map(({ cartaoId, nome, cor, total }) => ({ cartaoId, nome, cor, total })),
  }));
}
