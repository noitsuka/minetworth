import 'server-only';
import { and, asc, eq, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarDias, adicionarMeses, adicionarMesesAoMes, diasNoMes, fimDoMes, mesDaData, primeiroDiaDoMes, separarData } from '@/dominio/datas';
import { livreParaGastar } from '@/dominio/planejamento';
import { type PassoDaProjecao, type Projecao, projetarSaldo, resumirPorMes } from '@/dominio/projecao';
import { categoria, lancamento, recorrencia } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { type ResumoDeFatura, listarFaturas } from './cartoes';
import type { ContaComSaldo } from './contas';
import { totalReservado } from './metas';
import { dadosDaProjecao } from './projecao';
import { receitasEDespesasPorMes } from './relatorios';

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
   * Mês atual: o que vence ou entra até o fim do mês, inclusive atrasados. Mês futuro: o
   * previsto para aquele mês. Mês passado: null.
   */
  proximos: PassoDaProjecao[] | null;
  /**
   * O que ainda entra e sai das contas, com faturas e atrasados, somando os mesmos passos de
   * `proximos`: no mês atual, de hoje ao fim do mês ("Ainda a pagar" e "Ainda a receber"); no
   * futuro, o mês inteiro. Mês passado: null.
   */
  previsto: { entra: number; sai: number } | null;
  saldoDiario: PontoDoSaldo[];
  /**
   * Receitas e despesas efetivadas pela data do lançamento, inclusive compras no cartão. No mês
   * atual, só até hoje, porque as parcelas do cartão já nascem efetivadas com a data de cada mês.
   */
  recebido: number;
  gasto: number;
  /** Gasto do dia 1º ao mesmo dia no mês anterior, para comparar o mesmo período. Só no mês atual. */
  gastoNoMesmoPontoDoMesAnterior: number | null;
  /** Recebido menos gasto nos três meses antes deste, sem os meses sem registro. Mês futuro: vazio. */
  sobraPorMes: { mes: string; sobra: number }[];
  /** Os passos do primeiro dia já feitos: renda cadastrada e contas a pagar cadastradas. O painel sugere o que falta. */
  primeirosPassos: { renda: boolean; contas: boolean };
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

async function realizado({ tx, usuarioId }: Escopo, de: string, ate: string): Promise<{ recebido: number; gasto: number }> {
  const [linha] = await tx
    .select({
      recebido: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${lancamento.tipo} = 'receita'), 0)`.mapWith(Number),
      gasto: sql<number>`coalesce(-sum(${lancamento.valor}) filter (where ${lancamento.tipo} = 'despesa'), 0)`.mapWith(Number),
    })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.efetivado, true), gte(lancamento.data, de), lte(lancamento.data, ate)));
  return linha ?? { recebido: 0, gasto: 0 };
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
 * Renda feita: conta fixa de receita ativa ou alguma receita nos últimos três meses (renda variável
 * entra avulsa). Contas feitas: conta fixa de despesa ativa ou alguma despesa a pagar cadastrada. Um
 * gasto já pago não conta: ele não diz ao livre para gastar o que ainda vai vencer.
 */
async function primeirosPassos({ tx, usuarioId, hoje }: Escopo): Promise<Painel['primeirosPassos']> {
  const tipos = await tx
    .selectDistinct({ tipo: recorrencia.tipo })
    .from(recorrencia)
    .where(and(eq(recorrencia.usuarioId, usuarioId), eq(recorrencia.situacao, 'ativa')));
  const receita = and(eq(lancamento.tipo, 'receita'), isNull(lancamento.estornoDeId), gte(lancamento.data, adicionarMeses(hoje, -3)));
  const aPagar = and(eq(lancamento.tipo, 'despesa'), eq(lancamento.efetivado, false));
  const [avulsos] = await tx
    .select({
      renda: sql<boolean>`coalesce(bool_or(${receita}), false)`,
      contas: sql<boolean>`coalesce(bool_or(${aPagar}), false)`,
    })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), or(receita, aPagar)));
  return {
    renda: tipos.some((t) => t.tipo === 'receita') || avulsos?.renda === true,
    contas: tipos.some((t) => t.tipo === 'despesa') || avulsos?.contas === true,
  };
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

  const { entrada, contas } = await dadosDaProjecao(escopo, fim);
  const doDiaADia = contas.filter((c) => ehContaDoDiaADia(c.tipo)).map((c) => c.id);
  const reservado = await totalReservado(escopo);

  let projecao: Projecao | null = null;
  let proximos: PassoDaProjecao[] | null = null;
  let previsto: Painel['previsto'] = null;
  let saldoDiario: PontoDoSaldo[];
  if (momento === 'passado') {
    saldoDiario = await saldoRealizadoPorDia(escopo, doDiaADia, inicio, fim);
  } else {
    projecao = projetarSaldo(entrada, fim);
    // No futuro, a projeção começa hoje: os passos e os totais ficam só com os do mês pedido.
    proximos = momento === 'atual' ? projecao.passos : projecao.passos.filter((p) => mesDaData(p.data) === mes);
    const doMes = resumirPorMes(projecao).find((r) => r.mes === mes);
    previsto = momento === 'atual' ? { entra: projecao.entradas, sai: projecao.saidas } : { entra: doMes?.entradas ?? 0, sai: doMes?.saidas ?? 0 };
    // No mês atual, hoje aparece duas vezes: o saldo real e o previsto para o fim do dia,
    // que já desconta o que vence hoje ou está atrasado.
    const realizadoAteHoje = momento === 'atual' ? await saldoRealizadoPorDia(escopo, doDiaADia, inicio, hoje) : [];
    const pontosPrevistos: PontoDoSaldo[] = [];
    let saldo = projecao.saldoInicial;
    let i = 0;
    for (let data = momento === 'atual' ? hoje : inicio; data <= fim; data = adicionarDias(data, 1)) {
      while (projecao.fimDoDia[i] && projecao.fimDoDia[i]!.data <= data) saldo = projecao.fimDoDia[i++]!.saldo;
      pontosPrevistos.push({ data, saldo, realizado: false });
    }
    saldoDiario = [...realizadoAteHoje, ...pontosPrevistos];
  }

  const { recebido, gasto } = await realizado(escopo, inicio, momento === 'atual' ? hoje : fim);

  let gastoNoMesmoPontoDoMesAnterior: number | null = null;
  if (momento === 'atual') {
    const inicioAnterior = adicionarMeses(inicio, -1);
    const { ano, mes: m } = separarData(inicioAnterior);
    const diaEquivalente = Math.min(separarData(hoje).dia, diasNoMes(ano, m));
    gastoNoMesmoPontoDoMesAnterior = (await realizado(escopo, inicioAnterior, adicionarDias(inicioAnterior, diaEquivalente - 1))).gasto;
  }

  // Os meses antes de um mês futuro incluem o atual, que ainda não fechou.
  const sobraPorMes =
    momento === 'futuro'
      ? []
      : (await receitasEDespesasPorMes(escopo, { de: adicionarMesesAoMes(mes, -3), ate: adicionarMesesAoMes(mes, -1), regime: 'competencia' }))
          .filter((m) => m.receitas !== 0 || m.despesas !== 0)
          .map((m) => ({ mes: m.mes, sobra: m.receitas - m.despesas }));

  // Toda fatura com saldo, de qualquer mês: a seção Cartões só diz "Sem fatura a pagar" quando não há nenhuma. Num
  // cartão que vence no mês seguinte ao do fechamento, a fatura aberta vence daqui a dois meses.
  const faturas: FaturaDoPainel[] = [];
  for (const cartao of contas.filter((c) => c.cartao)) {
    for (const f of await listarFaturas(escopo, cartao.id)) {
      if (f.saldo > 0) faturas.push({ ...f, cartaoId: cartao.id, cartaoNome: cartao.nome });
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
    proximos,
    previsto,
    saldoDiario,
    recebido,
    gasto,
    gastoNoMesmoPontoDoMesAnterior,
    sobraPorMes,
    primeirosPassos: await primeirosPassos(escopo),
    categorias: await gastosPorCategoria(escopo, inicio, momento === 'atual' ? hoje : fim),
    faturas: faturas.sort((a, b) => a.vencimento.localeCompare(b.vencimento)),
  };
}
