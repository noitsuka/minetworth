import 'server-only';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import { datasDaFatura, faturaAtual, type SituacaoDaFatura, situacaoDaFatura } from '@/dominio/cartao';
import { adicionarMeses, formatarMes, mesDaData } from '@/dominio/datas';
import { categoria, lancamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio } from '../erros';
import { type Conta, obterConta } from './contas';
import { registrarTransferencia } from './lancamentos';

export interface ResumoDeFatura {
  fatura: string;
  fechamento: string;
  vencimento: string;
  /** Compras, encargos e ajustes menos estornos. Inclui cobranças recorrentes ainda previstas. */
  total: number;
  /** Parte do total que ainda é previsão (assinatura que não foi cobrada). */
  previsto: number;
  pago: number;
  /** O que falta pagar. Negativo quando se pagou a mais. */
  saldo: number;
  situacao: SituacaoDaFatura;
  compras: number;
}

async function exigirCartao(escopo: Escopo, cartaoId: string): Promise<Conta & { cartao: NonNullable<Conta['cartao']> }> {
  const c = await obterConta(escopo, cartaoId);
  if (!c.cartao) throw new ErroDeNegocio('Essa conta não é um cartão de crédito.');
  return c as Conta & { cartao: NonNullable<Conta['cartao']> };
}

export async function listarFaturas(
  escopo: Escopo,
  cartaoId: string,
  periodo: { desde?: string; ate?: string } = {},
): Promise<ResumoDeFatura[]> {
  const { tx, usuarioId, hoje } = escopo;
  const c = await exigirCartao(escopo, cartaoId);
  const linhas = await tx
    .select({
      fatura: lancamento.fatura,
      total: sql<number>`coalesce(-sum(${lancamento.valor}) filter (where ${lancamento.tipo} <> 'transferencia'), 0)`.mapWith(Number),
      previsto: sql<number>`coalesce(-sum(${lancamento.valor}) filter (where ${lancamento.tipo} <> 'transferencia' and not ${lancamento.efetivado}), 0)`.mapWith(
        Number,
      ),
      pago: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${lancamento.tipo} = 'transferencia'), 0)`.mapWith(Number),
      compras: sql<number>`count(*) filter (where ${lancamento.tipo} = 'despesa')`.mapWith(Number),
    })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.contaId, cartaoId),
        eq(lancamento.usuarioId, usuarioId),
        sql`${lancamento.fatura} is not null`,
        periodo.desde ? gte(lancamento.fatura, periodo.desde) : undefined,
        periodo.ate ? lte(lancamento.fatura, periodo.ate) : undefined,
      ),
    )
    .groupBy(lancamento.fatura)
    .orderBy(asc(lancamento.fatura));

  const porFatura = new Map(linhas.map((l) => [l.fatura!, l]));
  const atual = faturaAtual(c.cartao, hoje);
  if (!porFatura.has(atual) && (!periodo.desde || atual >= periodo.desde) && (!periodo.ate || atual <= periodo.ate)) {
    porFatura.set(atual, { fatura: atual, total: 0, previsto: 0, pago: 0, compras: 0 });
  }

  return [...porFatura.values()]
    .sort((a, b) => a.fatura!.localeCompare(b.fatura!))
    .map((l) => {
      const datas = datasDaFatura(c.cartao, l.fatura!);
      const saldo = l.total - l.pago;
      return { ...l, fatura: l.fatura!, ...datas, saldo, situacao: situacaoDaFatura(datas, saldo, hoje) };
    });
}

/** Fatura sugerida para pagamento: a mais antiga já fechada com saldo; se não houver, a atual. */
export async function faturaParaPagar(escopo: Escopo, cartaoId: string): Promise<ResumoDeFatura | null> {
  const { cartao } = await exigirCartao(escopo, cartaoId);
  const faturas = await listarFaturas(escopo, cartaoId);
  const atual = faturaAtual(cartao, escopo.hoje);
  return (
    faturas.find((f) => f.saldo > 0 && (f.situacao === 'fechada' || f.situacao === 'vencida')) ??
    faturas.find((f) => f.fatura === atual) ??
    null
  );
}

export interface ItemDaFatura {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  tipo: string;
  efetivado: boolean;
  parcela: number | null;
  totalDeParcelas: number | null;
  parcelamentoId: string | null;
  recorrenciaId: string | null;
  estornoDeId: string | null;
  categoria: { nome: string; cor: string } | null;
}

export async function itensDaFatura({ tx, usuarioId }: Escopo, cartaoId: string, fatura: string): Promise<ItemDaFatura[]> {
  const linhas = await tx
    .select({
      id: lancamento.id,
      data: lancamento.data,
      descricao: lancamento.descricao,
      valor: lancamento.valor,
      tipo: lancamento.tipo,
      efetivado: lancamento.efetivado,
      parcela: lancamento.parcela,
      totalDeParcelas: lancamento.totalDeParcelas,
      parcelamentoId: lancamento.parcelamentoId,
      recorrenciaId: lancamento.recorrenciaId,
      estornoDeId: lancamento.estornoDeId,
      categoria: { nome: categoria.nome, cor: categoria.cor },
    })
    .from(lancamento)
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.contaId, cartaoId), eq(lancamento.usuarioId, usuarioId), eq(lancamento.fatura, fatura)))
    .orderBy(asc(lancamento.data), asc(lancamento.criadoEm));
  return linhas.map((l) => ({ ...l, categoria: l.categoria?.nome ? l.categoria : null }));
}

export async function pagarFatura(
  escopo: Escopo,
  dados: { cartaoId: string; fatura: string; contaId: string; valor: number; data: string },
): Promise<string> {
  await exigirCartao(escopo, dados.cartaoId);
  return registrarTransferencia(escopo, {
    origemId: dados.contaId,
    destinoId: dados.cartaoId,
    valor: dados.valor,
    data: dados.data,
    descricao: `Pagamento da fatura de ${formatarMes(mesDaData(dados.fatura), 'nomeDoMes')}`,
    efetivado: true,
    fatura: dados.fatura,
  });
}

/**
 * Cancela as parcelas de uma compra que ainda não entraram numa fatura fechada, como no
 * cancelamento de uma compra parcelada. As parcelas de faturas já fechadas ficam: para
 * elas, o caminho é o estorno. Num parcelamento em conta, saem as parcelas pendentes.
 */
export async function cancelarParcelasFuturas(escopo: Escopo, parcelamentoId: string): Promise<number> {
  const { tx, usuarioId, hoje } = escopo;
  const [amostra] = await tx
    .select({ contaId: lancamento.contaId })
    .from(lancamento)
    .where(and(eq(lancamento.parcelamentoId, parcelamentoId), eq(lancamento.usuarioId, usuarioId)))
    .limit(1);
  if (!amostra) throw new ErroDeNegocio('Não encontramos esse parcelamento.');
  const c = await obterConta(escopo, amostra.contaId);

  const futuras = c.cartao
    ? gte(lancamento.fatura, faturaAtual(c.cartao, hoje))
    : and(eq(lancamento.efetivado, false), gte(lancamento.data, hoje));
  const apagadas = await tx
    .delete(lancamento)
    .where(and(eq(lancamento.parcelamentoId, parcelamentoId), eq(lancamento.usuarioId, usuarioId), futuras))
    .returning({ id: lancamento.id });
  return apagadas.length;
}

/**
 * Pagamento parcial deixa saldo na fatura. Levar esse saldo para a próxima fatura gera
 * dois ajustes que se anulam na dívida total: crédito na fatura de origem e débito na
 * seguinte. Juros e encargos o usuário lança como despesa, com o valor que o banco cobrou.
 */
export async function levarSaldoParaProximaFatura(escopo: Escopo, cartaoId: string, fatura: string): Promise<void> {
  const { tx, usuarioId, hoje } = escopo;
  const [resumo] = await listarFaturas(escopo, cartaoId, { desde: fatura, ate: fatura });
  if (!resumo || resumo.saldo <= 0) throw new ErroDeNegocio('Essa fatura não tem saldo em aberto.');
  if (resumo.situacao === 'aberta') throw new ErroDeNegocio('A fatura ainda está aberta; o saldo já vai para o pagamento dela.');

  const proxima = adicionarMeses(fatura, 1);
  const nome = (f: string) => formatarMes(mesDaData(f), 'nomeDoMes');
  const base = { usuarioId, contaId: cartaoId, tipo: 'ajuste' as const, data: hoje, efetivado: true };
  await tx.insert(lancamento).values([
    { ...base, descricao: `Saldo levado para a fatura de ${nome(proxima)}`, valor: resumo.saldo, fatura },
    { ...base, descricao: `Saldo restante da fatura de ${nome(fatura)}`, valor: -resumo.saldo, fatura: proxima },
  ]);
}
