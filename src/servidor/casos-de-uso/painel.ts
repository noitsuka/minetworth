import 'server-only';
import { and, asc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarDias, adicionarMeses, diasNoMes, fimDoMes, mesDaData, primeiroDiaDoMes, separarData } from '@/dominio/datas';
import { livreParaGastar } from '@/dominio/planejamento';
import { type PassoDaProjecao, type Projecao, projetarSaldo } from '@/dominio/projecao';
import { categoria, lancamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { type ResumoDeFatura, listarFaturas } from './cartoes';
import type { ContaComSaldo } from './contas';
import { totalReservado } from './metas';
import { dadosDaProjecao } from './projecao';

/** Quantos dias à frente a lista de vencimentos do painel olha. */
export const DIAS_DOS_PROXIMOS = 10;

export interface PontoDoSaldo {
  data: string;
  saldo: number;
  /** false nos dias que ainda vão acontecer. */
  realizado: boolean;
}

export interface GastoPorCategoria {
  categoriaId: string;
  nome: string;
  cor: string;
  total: number;
}

export interface FaturaDoPainel extends ResumoDeFatura {
  cartaoId: string;
  cartaoNome: string;
}

export interface Painel {
  mes: string;
  momento: 'passado' | 'atual' | 'futuro';
  contas: ContaComSaldo[];
  saldoEmContas: number;
  reservado: number;
  /** Só no mês atual. */
  livreParaGastar: number | null;
  projecao: Projecao | null;
  /**
   * Só no mês atual: o que vence ou entra nos próximos dias, inclusive atrasados. Pode
   * passar do fim do mês; o livre para gastar continua calculado até o fim dele.
   */
  proximos: PassoDaProjecao[] | null;
  saldoDiario: PontoDoSaldo[];
  receitas: { recebidas: number; previstas: number };
  /**
   * pagas: despesas efetivadas pela data da compra; no mês atual, só até hoje, porque as
   * parcelas do cartão já nascem efetivadas com a data de cada mês. pendentes: contas a
   * pagar fora das faturas (compras e cobranças no cartão chegam pela fatura).
   */
  despesas: { pagas: number; pendentes: number };
  /** Gasto até o mesmo dia no mês anterior, para comparação. Só no mês atual. */
  gastoNoMesmoPontoDoMesAnterior: number | null;
  categorias: GastoPorCategoria[];
  faturas: FaturaDoPainel[];
}

/**
 * Saldo das contas do dia a dia no fim de cada dia do intervalo, a partir do que já foi
 * efetivado. Começa no primeiro dia com algum lançamento: antes disso a conta ainda não
 * existia no app, e uma linha em zero sugeriria um saldo que a pessoa nunca teve.
 */
async function saldoRealizadoPorDia({ tx, usuarioId }: Escopo, contas: string[], inicio: string, ate: string): Promise<PontoDoSaldo[]> {
  if (contas.length === 0 || ate < inicio) return [];
  const doIntervalo = and(eq(lancamento.usuarioId, usuarioId), inArray(lancamento.contaId, contas), eq(lancamento.efetivado, true));
  const [primeiro] = await tx.select({ data: sql<string | null>`min(${lancamento.data})` }).from(lancamento).where(doIntervalo);
  if (!primeiro?.data || primeiro.data > ate) return [];
  const de = primeiro.data > inicio ? primeiro.data : inicio;
  const [anterior] = await tx
    .select({ total: sql<number>`coalesce(sum(${lancamento.valor}), 0)`.mapWith(Number) })
    .from(lancamento)
    .where(and(doIntervalo, lt(lancamento.data, de)));
  const porDia = await tx
    .select({ data: lancamento.data, total: sql<number>`sum(${lancamento.valor})`.mapWith(Number) })
    .from(lancamento)
    .where(and(doIntervalo, gte(lancamento.data, de), lte(lancamento.data, ate)))
    .groupBy(lancamento.data)
    .orderBy(asc(lancamento.data));

  const pontos: PontoDoSaldo[] = [];
  let saldo = anterior?.total ?? 0;
  let i = 0;
  for (let data = de; data <= ate; data = adicionarDias(data, 1)) {
    if (porDia[i]?.data === data) saldo += porDia[i++]!.total;
    pontos.push({ data, saldo, realizado: true });
  }
  return pontos;
}

async function totaisDoMes({ tx, usuarioId }: Escopo, de: string, ate: string) {
  const [linha] = await tx
    .select({
      recebidas: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${lancamento.tipo} = 'receita' and ${lancamento.efetivado}), 0)`.mapWith(Number),
      previstas: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${lancamento.tipo} = 'receita' and not ${lancamento.efetivado}), 0)`.mapWith(Number),
      pendentes: sql<number>`coalesce(-sum(${lancamento.valor}) filter (where ${lancamento.tipo} = 'despesa' and not ${lancamento.efetivado} and ${lancamento.fatura} is null), 0)`.mapWith(
        Number,
      ),
    })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), gte(lancamento.data, de), lte(lancamento.data, ate)));
  return linha ?? { recebidas: 0, previstas: 0, pendentes: 0 };
}

async function gastoEfetivado({ tx, usuarioId }: Escopo, de: string, ate: string): Promise<number> {
  const [linha] = await tx
    .select({ total: sql<number>`coalesce(-sum(${lancamento.valor}), 0)`.mapWith(Number) })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.tipo, 'despesa'),
        eq(lancamento.efetivado, true),
        gte(lancamento.data, de),
        lte(lancamento.data, ate),
      ),
    );
  return linha?.total ?? 0;
}

async function gastosPorCategoria({ tx, usuarioId }: Escopo, de: string, ate: string): Promise<GastoPorCategoria[]> {
  const linhas = await tx
    .select({
      categoriaId: categoria.id,
      nome: categoria.nome,
      cor: categoria.cor,
      total: sql<number>`-sum(${lancamento.valor})`.mapWith(Number),
    })
    .from(lancamento)
    .innerJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.tipo, 'despesa'),
        eq(lancamento.efetivado, true),
        gte(lancamento.data, de),
        lte(lancamento.data, ate),
      ),
    )
    .groupBy(categoria.id)
    .orderBy(sql`4 desc`);
  return linhas.filter((l) => l.total > 0);
}

/**
 * Resumo de um mês. No mês atual, combina o realizado até hoje com a projeção até o fim
 * do mês. Em meses passados, mostra só o realizado; em meses futuros, só o previsto.
 */
export async function obterPainel(escopo: Escopo, mes: string): Promise<Painel> {
  const { hoje } = escopo;
  const mesAtual = mesDaData(hoje);
  const momento = mes === mesAtual ? 'atual' : mes < mesAtual ? 'passado' : 'futuro';
  const inicio = primeiroDiaDoMes(mes);
  const fim = fimDoMes(inicio);

  const fimDosProximos = adicionarDias(hoje, DIAS_DOS_PROXIMOS);
  const { entrada, contas } = await dadosDaProjecao(escopo, momento === 'atual' && fimDosProximos > fim ? fimDosProximos : fim);
  const doDiaADia = contas.filter((c) => ehContaDoDiaADia(c.tipo)).map((c) => c.id);
  const reservado = await totalReservado(escopo);

  let projecao: Projecao | null = null;
  let saldoDiario: PontoDoSaldo[];
  if (momento === 'passado') {
    saldoDiario = await saldoRealizadoPorDia(escopo, doDiaADia, inicio, fim);
  } else {
    projecao = projetarSaldo(entrada, fim);
    // No mês atual, hoje aparece duas vezes: o saldo real e o previsto para o fim do dia,
    // que já desconta o que vence hoje ou está atrasado.
    const realizado = momento === 'atual' ? await saldoRealizadoPorDia(escopo, doDiaADia, inicio, hoje) : [];
    const previsto: PontoDoSaldo[] = [];
    let saldo = projecao.saldoInicial;
    let i = 0;
    for (let data = momento === 'atual' ? hoje : inicio; data <= fim; data = adicionarDias(data, 1)) {
      while (projecao.fimDoDia[i] && projecao.fimDoDia[i]!.data <= data) saldo = projecao.fimDoDia[i++]!.saldo;
      previsto.push({ data, saldo, realizado: false });
    }
    saldoDiario = [...realizado, ...previsto];
  }

  const { recebidas, previstas, pendentes } = await totaisDoMes(escopo, inicio, fim);
  const pagas = await gastoEfetivado(escopo, inicio, momento === 'atual' ? hoje : fim);

  let gastoNoMesmoPontoDoMesAnterior: number | null = null;
  if (momento === 'atual') {
    const inicioAnterior = adicionarMeses(inicio, -1);
    const { ano, mes: m } = separarData(inicioAnterior);
    const diaEquivalente = Math.min(separarData(hoje).dia, diasNoMes(ano, m));
    gastoNoMesmoPontoDoMesAnterior = await gastoEfetivado(escopo, inicioAnterior, adicionarDias(inicioAnterior, diaEquivalente - 1));
  }

  const faturas: FaturaDoPainel[] = [];
  for (const cartao of contas.filter((c) => c.cartao)) {
    for (const f of await listarFaturas(escopo, cartao.id, { desde: adicionarMeses(inicio, -2), ate: adicionarMeses(inicio, 1) })) {
      const relevante = f.saldo > 0 && (f.situacao !== 'aberta' || mesDaData(f.vencimento) <= mesDaData(adicionarMeses(inicio, 1)));
      if (relevante) faturas.push({ ...f, cartaoId: cartao.id, cartaoNome: cartao.nome });
    }
  }

  return {
    mes,
    momento,
    contas,
    saldoEmContas: entrada.saldoAtual,
    reservado,
    livreParaGastar: momento === 'atual' && projecao ? livreParaGastar(projecao, reservado) : null,
    projecao,
    proximos: momento === 'atual' ? projetarSaldo(entrada, fimDosProximos).passos : null,
    saldoDiario,
    receitas: { recebidas, previstas },
    despesas: { pagas, pendentes },
    gastoNoMesmoPontoDoMesAnterior,
    categorias: await gastosPorCategoria(escopo, inicio, momento === 'atual' ? hoje : fim),
    faturas: faturas.sort((a, b) => a.vencimento.localeCompare(b.vencimento)),
  };
}
