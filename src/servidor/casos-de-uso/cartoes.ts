import 'server-only';
import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';
import { datasDaFatura, faturaAtual, type SituacaoDaFatura, situacaoDaFatura, ultimaFaturaFechada } from '@/dominio/cartao';
import { adicionarMeses, formatarMes, mesDaData } from '@/dominio/datas';
import { categoria, lancamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio } from '../erros';
import { type CompraParceladaAntiga, type Conta, linhasDaCompraParceladaAntiga, obterConta } from './contas';
import { exigirContaAtiva, registrarTransferencia } from './lancamentos';

export interface ResumoDeFatura {
  fatura: string;
  fechamento: string;
  vencimento: string;
  /** Compras, encargos e ajustes menos estornos. Inclui cobranças recorrentes ainda previstas. */
  total: number;
  /** Parte do total que ainda é previsão (assinatura que não foi cobrada). */
  previsto: number;
  pago: number;
  /** Crédito devolvido para uma conta: a transferência que sai do cartão, o contrário de um pagamento. */
  devolvido: number;
  /** Crédito de faturas anteriores (pagamento a mais ou estorno maior que a fatura) abatido nesta. */
  creditoAnterior: number;
  /** O que falta pagar. Zero na fatura cujo crédito passou para a seguinte; negativo só na última, com o crédito que sobrou. */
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
      pago: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${lancamento.tipo} = 'transferencia' and ${lancamento.valor} > 0), 0)`.mapWith(
        Number,
      ),
      devolvido: sql<number>`coalesce(-sum(${lancamento.valor}) filter (where ${lancamento.tipo} = 'transferencia' and ${lancamento.valor} < 0), 0)`.mapWith(
        Number,
      ),
      compras: sql<number>`count(*) filter (where ${lancamento.tipo} = 'despesa')`.mapWith(Number),
    })
    .from(lancamento)
    .where(and(eq(lancamento.contaId, cartaoId), eq(lancamento.usuarioId, usuarioId), sql`${lancamento.fatura} is not null`))
    .groupBy(lancamento.fatura);

  const porFatura = new Map(linhas.map((l) => [l.fatura!, l]));
  // A atual e a última fechada sempre aparecem, mesmo vazias: quem disse no cadastro que já tinha pago
  // a fechada, e não tinha, encontra nela onde corrigir.
  const atual = faturaAtual(c.cartao, hoje);
  for (const fatura of [ultimaFaturaFechada(c.cartao, hoje), atual]) {
    if (!porFatura.has(fatura)) porFatura.set(fatura, { fatura, total: 0, previsto: 0, pago: 0, devolvido: 0, compras: 0 });
  }

  // O crédito de uma fatura abate a seguinte, como no banco. Por isso o período é filtrado
  // só no fim: o saldo de uma fatura depende de todas as anteriores.
  const ordenadas = [...porFatura.values()].sort((a, b) => a.fatura!.localeCompare(b.fatura!));
  let credito = 0;
  return ordenadas
    .map((l, i) => {
      const datas = datasDaFatura(c.cartao, l.fatura!);
      const creditoAnterior = credito;
      const devido = l.total - l.pago + l.devolvido - creditoAnterior;
      credito = devido < 0 && i < ordenadas.length - 1 ? -devido : 0;
      const saldo = credito > 0 ? 0 : devido;
      return { ...l, fatura: l.fatura!, ...datas, creditoAnterior, saldo, situacao: situacaoDaFatura(c.cartao, l.fatura!, saldo, hoje) };
    })
    .filter((f) => (!periodo.desde || f.fatura >= periodo.desde) && (!periodo.ate || f.fatura <= periodo.ate));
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
  const { cartao } = await exigirCartao(escopo, dados.cartaoId);
  const atual = faturaAtual(cartao, escopo.hoje);
  const [anterior] = dados.fatura < atual ? await listarFaturas(escopo, dados.cartaoId, { desde: dados.fatura, ate: dados.fatura }) : [];
  // O crédito numa fatura futura não abate as anteriores; quem quer adiantar paga a mais na atual.
  if (dados.fatura > atual || (dados.fatura < atual && (anterior?.saldo ?? 0) <= 0)) {
    throw new ErroDeNegocio('Só a fatura atual e as anteriores com saldo podem ser pagas.');
  }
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
 * Crédito que dá para devolver: o do cartão (a soma de todos os efetivados, parcelas futuras
 * incluídas, como no arquivamento), limitado ao que chegou à fatura atual. O de um estorno
 * numa fatura futura espera ela abrir; antes disso, a devolução deixaria a atual devida.
 */
export async function creditoParaDevolver(escopo: Escopo, cartaoId: string): Promise<number> {
  const { tx, usuarioId } = escopo;
  const [linha] = await tx
    .select({ saldo: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${lancamento.efetivado}), 0)`.mapWith(Number) })
    .from(lancamento)
    .where(and(eq(lancamento.contaId, cartaoId), eq(lancamento.usuarioId, usuarioId)));
  const atual = (await listarFaturas(escopo, cartaoId)).find((f) => f.situacao === 'aberta');
  const naAtual = atual ? atual.pago - atual.devolvido + atual.creditoAnterior - atual.total : 0;
  return Math.max(Math.min(linha?.saldo ?? 0, naAtual), 0);
}

/**
 * O banco devolve para uma conta o crédito que sobrou no cartão (pagamento a mais ou estorno
 * maior que a fatura), como ao cancelar o cartão. A perna do cartão entra na fatura atual: o
 * crédito das anteriores passa adiante até ela, e a devolução, limitada a ele, o zera sem
 * deixar a fatura devida.
 */
export async function devolverCredito(
  escopo: Escopo,
  dados: { cartaoId: string; contaId: string; valor: number; data: string },
): Promise<string> {
  const { tx, usuarioId, hoje } = escopo;
  const c = await exigirCartao(escopo, dados.cartaoId);
  const destino = await obterConta(escopo, dados.contaId);
  exigirContaAtiva(c);
  if (destino.cartao) throw new ErroDeNegocio('O crédito volta para uma conta, não para um cartão.');
  exigirContaAtiva(destino);
  if (dados.data > hoje) throw new ErroDeNegocio('A devolução registra um crédito que já voltou: a data não pode ser futura.');
  if (!(dados.valor > 0)) throw new ErroDeNegocio('Informe um valor maior que zero.');
  const credito = await creditoParaDevolver(escopo, c.id);
  if (credito === 0) throw new ErroDeNegocio('Este cartão não tem crédito para devolver na fatura atual.');
  if (dados.valor > credito) throw new ErroDeNegocio('A devolução não pode passar do crédito do cartão.');

  const transferenciaId = crypto.randomUUID();
  const base = { usuarioId, tipo: 'transferencia' as const, descricao: `Devolução de crédito do cartão ${c.nome}`, data: dados.data, efetivado: true, transferenciaId };
  await tx.insert(lancamento).values([
    { ...base, contaId: c.id, valor: -dados.valor, fatura: faturaAtual(c.cartao, hoje) },
    { ...base, contaId: destino.id, valor: dados.valor },
  ]);
  return transferenciaId;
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
  const canceladas = and(eq(lancamento.parcelamentoId, parcelamentoId), eq(lancamento.usuarioId, usuarioId), futuras);
  // Os estornos das parcelas canceladas saem com elas, como na exclusão da compra.
  await tx.delete(lancamento).where(inArray(lancamento.estornoDeId, tx.select({ id: lancamento.id }).from(lancamento).where(canceladas)));
  const apagadas = await tx.delete(lancamento).where(canceladas).returning({ id: lancamento.id });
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
  if (resumo.situacao === 'aberta' || resumo.situacao === 'futura') {
    throw new ErroDeNegocio('A fatura ainda não fechou; o saldo já vai para o pagamento dela.');
  }

  const proxima = adicionarMeses(fatura, 1);
  const nome = (f: string) => formatarMes(mesDaData(f), 'nomeDoMes');
  const base = { usuarioId, contaId: cartaoId, tipo: 'ajuste' as const, data: hoje, efetivado: true };
  await tx.insert(lancamento).values([
    { ...base, descricao: `Saldo levado para a fatura de ${nome(proxima)}`, valor: resumo.saldo, fatura },
    { ...base, descricao: `Saldo restante da fatura de ${nome(fatura)}`, valor: -resumo.saldo, fatura: proxima },
  ]);
}

/** Compra parcelada de antes do app num cartão já cadastrado: entram as parcelas que faltam, da fatura atual em diante. */
export async function registrarCompraParceladaAntiga(escopo: Escopo, cartaoId: string, compra: CompraParceladaAntiga): Promise<number> {
  const c = await exigirCartao(escopo, cartaoId);
  exigirContaAtiva(c);
  const linhas = linhasDaCompraParceladaAntiga(escopo, { id: c.id, ...c.cartao }, compra);
  await escopo.tx.insert(lancamento).values(linhas);
  return linhas.length;
}

/**
 * Acerta o que falta pagar numa fatura com o valor do banco, como o ajuste de saldo de uma conta:
 * a diferença entra como ajuste nela, sem pagamento e sem mexer no saldo das contas. Serve para quem
 * informou errado a situação da fatura ao cadastrar o cartão. Pagamento feito depois do cadastro é
 * transferência e se registra em "Pagar fatura", para sair da conta.
 */
export async function corrigirFatura(escopo: Escopo, dados: { cartaoId: string; fatura: string; faltaPagar: number }): Promise<number> {
  const { tx, usuarioId, hoje } = escopo;
  const c = await exigirCartao(escopo, dados.cartaoId);
  exigirContaAtiva(c);
  if (dados.faltaPagar < 0) throw new ErroDeNegocio('O valor que falta pagar não pode ser negativo.');
  const [resumo] = await listarFaturas(escopo, c.id, { desde: dados.fatura, ate: dados.fatura });
  // A futura ainda não tem o que corrigir; as compras dela entram pela data.
  if (!resumo || resumo.situacao === 'futura') throw new ErroDeNegocio('Só a fatura atual e as anteriores podem ser corrigidas.');
  // Pelo devido, e não pelo saldo: numa fatura cujo crédito passou para a seguinte, o saldo é zero e o devido, negativo.
  const devido = resumo.total - resumo.pago + resumo.devolvido - resumo.creditoAnterior;
  const diferenca = dados.faltaPagar - devido;
  if (diferenca !== 0) {
    await tx.insert(lancamento).values({
      usuarioId,
      contaId: c.id,
      tipo: 'ajuste',
      descricao: 'Correção do valor da fatura',
      valor: -diferenca,
      data: hoje,
      efetivado: true,
      fatura: dados.fatura,
    });
  }
  return diferenca;
}
