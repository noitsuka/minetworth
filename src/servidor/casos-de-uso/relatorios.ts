import 'server-only';
import { type AnyColumn, type SQL, and, asc, between, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { faturaAtual } from '@/dominio/cartao';
import { TIPOS_DE_CONTA, ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarMesesAoMes, fimDoMes, primeiroDiaDoMes } from '@/dominio/datas';
import { resumirDivida } from '@/dominio/planejamento';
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
const compra = alias(lancamento, 'compra');

const mesDa = (data: AnyColumn) => sql<string>`to_char(${data}, 'YYYY-MM')`;

const somaSe = (valor: AnyColumn | SQL, condicao: SQL | undefined) =>
  sql<number>`coalesce(sum(${valor}) filter (where ${condicao}), 0)`.mapWith(Number);

/** Com `hoje`, o mês atual para em hoje: parcela do cartão com data futura já está efetivada, mas ainda não aconteceu. */
const noPeriodo = ({ de, ate }: Periodo, hoje?: string) => {
  const fim = fimDoMes(primeiroDiaDoMes(ate));
  return between(lancamento.data, primeiroDiaDoMes(de), hoje && hoje < fim ? hoje : fim);
};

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

/** Só lançamentos efetivados até hoje. Transferências não contam, salvo o pagamento de fatura no caixa. */
export async function receitasEDespesasPorMes(
  { tx, usuarioId, hoje }: Escopo,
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
        noPeriodo(periodo, hoje),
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
 * Despesas efetivadas até hoje, por competência, líquidas de estornos. Categoria em que os estornos
 * do período superam os gastos fica de fora: não há gasto a repartir.
 */
export async function gastosPorCategoria({ tx, usuarioId, hoje }: Escopo, periodo: Periodo): Promise<GastoDaCategoria[]> {
  const linhas = await tx
    .select({
      categoriaId: categoria.id,
      nome: categoria.nome,
      cor: categoria.cor,
      total: sql<number>`-sum(${lancamento.valor})`.mapWith(Number),
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.tipo, 'despesa'), eq(lancamento.efetivado, true), noPeriodo(periodo, hoje)))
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
  /** O que se deve nos cartões no fim do mês: compras até essa data, cada parcelamento inteiro desde a compra, menos pagamentos e estornos. */
  cartoes: number;
  /** Saldo devedor das dívidas no fim do mês, pelas regras da tela de dívidas. */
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
  // Parcelamento no cartão é dívida inteira desde a compra, como no limite usado.
  const dataDaCompra = tx
    .select({ data: sql`min(${compra.data})` })
    .from(compra)
    .where(and(eq(compra.usuarioId, lancamento.usuarioId), eq(compra.parcelamentoId, lancamento.parcelamentoId)));
  const dataNoPatrimonio = sql`case when ${conta.tipo} = 'cartao_credito' and ${lancamento.parcelamentoId} is not null
    then (${dataDaCompra}) else ${lancamento.data} end`;

  const movimentos = await tx
    .select({
      mes: mesNoPeriodo(dataNoPatrimonio),
      contas: somaSe(lancamento.valor, inArray(conta.tipo, TIPOS_DO_DIA_A_DIA)),
      investimentos: somaSe(lancamento.valor, eq(conta.tipo, 'investimento')),
      cartoes: somaSe(sql`-${lancamento.valor}`, eq(conta.tipo, 'cartao_credito')),
    })
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.efetivado, true), sql`${dataNoPatrimonio} <= ${corte}`))
    // Pela posição: o mês leva um parâmetro, e o Postgres não iguala dois parâmetros.
    .groupBy(sql`1`);

  const dividas = await tx
    .select({
      id: divida.id,
      // Cadastrada à noite no Brasil, a dívida já tem a data de amanhã em UTC.
      cadastro: sql<string>`least(${divida.criadaEm}::date, ${hoje}::date)::text`,
      valorOriginal: divida.valorOriginal,
      pagoAntesDoCadastro: divida.pagoAntesDoCadastro,
      saldoInformado: divida.saldoInformado,
      saldoInformadoEm: divida.saldoInformadoEm,
      quitadaEm: divida.quitadaEm,
    })
    .from(divida)
    .where(eq(divida.usuarioId, usuarioId));
  const ligados = await tx
    .select({ dividaId: lancamento.dividaId, data: lancamento.data, valor: lancamento.valor, efetivado: lancamento.efetivado, parcela: lancamento.parcela })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.tipo, 'despesa'), isNotNull(lancamento.dividaId)));

  /** O saldo devedor da tela de dívidas, com o que se sabia no dia. */
  const devidoEm = (dia: string) =>
    dividas.reduce((total, d) => {
      if (dia < d.cadastro) return total;
      const parcelas = ligados
        // Parcela do cronograma existe desde o cadastro; pagamento avulso, só a partir da data dele.
        .filter((l) => l.dividaId === d.id && (l.parcela !== null || !l.efetivado || l.data <= dia))
        .map((l) => ({ data: l.data, valor: -l.valor, paga: l.efetivado && l.data <= dia }));
      const { saldoDevedor } = resumirDivida({
        valorOriginal: d.valorOriginal,
        pagoAntesDoCadastro: d.pagoAntesDoCadastro,
        parcelas,
        saldoInformado: d.saldoInformado !== null && d.saldoInformadoEm && d.saldoInformadoEm <= dia ? { valor: d.saldoInformado, data: d.saldoInformadoEm } : null,
        quitadaEm: d.quitadaEm && d.quitadaEm <= dia ? d.quitadaEm : null,
      });
      return total + saldoDevedor;
    }, 0);

  const movimentosPorMes = new Map(movimentos.map((m) => [m.mes, m]));
  let contas = 0;
  let investimentos = 0;
  let cartoes = 0;
  return mesesDo(periodo).map((mes) => {
    const m = movimentosPorMes.get(mes);
    contas += m?.contas ?? 0;
    investimentos += m?.investimentos ?? 0;
    cartoes += m?.cartoes ?? 0;
    const fimDoMesNoPeriodo = fimDoMes(primeiroDiaDoMes(mes));
    const dividas = devidoEm(fimDoMesNoPeriodo < corte ? fimDoMesNoPeriodo : corte);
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

/** Despesas efetivadas até hoje, por competência: as três somam a despesa do mês em receitasEDespesasPorMes. */
export async function fixosEVariaveis({ tx, usuarioId, hoje }: Escopo, periodo: Periodo): Promise<FixosEVariaveisDoMes[]> {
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
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.tipo, 'despesa'), eq(lancamento.efetivado, true), noPeriodo(periodo, hoje)))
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
  /** A fatura que recebe as compras de hoje: o total ainda pode subir. */
  aberta: boolean;
}

export interface FaturasDoMes {
  /** Mês do vencimento. */
  mes: string;
  faturas: FaturaDoMes[];
}

export async function faturasPorMes({ tx, usuarioId, hoje }: Escopo, periodo: Periodo): Promise<FaturasDoMes[]> {
  const mes = mesDa(lancamento.fatura);
  const linhas = await tx
    .select({
      mes,
      cartaoId: conta.id,
      nome: conta.nome,
      cor: conta.cor,
      diaFechamento: conta.diaFechamento,
      diaVencimento: conta.diaVencimento,
      total: sql<number>`-sum(${lancamento.valor})`.mapWith(Number),
    })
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
    faturas: (porMes.get(m) ?? []).map(({ cartaoId, nome, cor, total, diaFechamento, diaVencimento }) => ({
      cartaoId,
      nome,
      cor,
      total,
      // Só cartão tem fatura, e cartão sempre tem os dois dias (conta_dias_do_cartao).
      aberta: faturaAtual({ diaFechamento: diaFechamento!, diaVencimento: diaVencimento! }, hoje).slice(0, 7) === m,
    })),
  }));
}
