import 'server-only';
import { and, asc, between, desc, eq, inArray, sql } from 'drizzle-orm';
import { TIPOS_DE_CONTA, ehContaDoDiaADia } from '@/dominio/contas';
import { fimDoMes, formatarMes, primeiroDiaDoMes } from '@/dominio/datas';
import { categoria, conta, lancamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { listarFaturas } from './cartoes';

export type TipoDeEvento = 'receita' | 'despesa' | 'transferencia' | 'fatura';

export interface EventoDoCalendario {
  data: string;
  tipo: TipoDeEvento;
  descricao: string;
  /** Efeito nas contas do dia a dia: positivo entra, negativo sai. Na fatura, o que falta pagar. */
  valor: number;
  /** Pago ou recebido; na fatura, quitada. */
  efetivado: boolean;
  /** Transferência entre duas contas do dia a dia: o dinheiro muda de lugar e o total não muda. */
  interna: boolean;
  lancamentoId: string | null;
  /** Conta fixa ou assinatura: a série que gerou o lançamento. */
  recorrenciaId: string | null;
  cartaoId: string | null;
  fatura: string | null;
  /** Parcela k de n. */
  parcela: number | null;
  totalDeParcelas: number | null;
  /** Só na fatura. */
  compras: number | null;
  /** Da categoria; na fatura, a do cartão. */
  cor: string | null;
}

const TIPOS_DO_DIA_A_DIA = TIPOS_DE_CONTA.filter(ehContaDoDiaADia);

/**
 * O que acontece em cada dia do mês no dinheiro das contas do dia a dia, pago ou pendente.
 * Compras no cartão não aparecem uma a uma: chegam pelo vencimento da fatura, com o
 * valor em aberto, para que nenhum gasto apareça duas vezes.
 */
export async function eventosDoMes(escopo: Escopo, mes: string): Promise<EventoDoCalendario[]> {
  const { tx, usuarioId } = escopo;
  const inicio = primeiroDiaDoMes(mes);
  const doMes = and(eq(lancamento.usuarioId, usuarioId), between(lancamento.data, inicio, fimDoMes(inicio)));
  const doDiaADia = inArray(conta.tipo, TIPOS_DO_DIA_A_DIA);
  const campos = {
    lancamentoId: lancamento.id,
    data: lancamento.data,
    tipo: lancamento.tipo,
    descricao: lancamento.descricao,
    valor: lancamento.valor,
    efetivado: lancamento.efetivado,
    recorrenciaId: lancamento.recorrenciaId,
    parcela: lancamento.parcela,
    totalDeParcelas: lancamento.totalDeParcelas,
    cor: categoria.cor,
  };

  const receitasEDespesas = await tx
    .select(campos)
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(doMes, doDiaADia, inArray(lancamento.tipo, ['receita', 'despesa'])));

  // Uma linha por transferência: a perna da conta do dia a dia ou, se as duas forem, a que sai.
  const transferencias = await tx
    .selectDistinctOn([lancamento.transferenciaId], {
      ...campos,
      pernasNoDiaADia: sql<number>`count(*) filter (where ${doDiaADia}) over (partition by ${lancamento.transferenciaId})`.mapWith(Number),
    })
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(doMes, eq(lancamento.tipo, 'transferencia')))
    .orderBy(lancamento.transferenciaId, desc(doDiaADia), asc(lancamento.valor));

  const eventos: EventoDoCalendario[] = [
    ...receitasEDespesas.map((l) => ({ ...l, interna: false })),
    // Entre investimentos, ou de investimento para cartão, o dinheiro do dia a dia não muda, como na projeção.
    ...transferencias.filter((t) => t.pernasNoDiaADia > 0).map(({ pernasNoDiaADia, ...l }) => ({ ...l, interna: pernasNoDiaADia === 2 })),
  ].map((l) => ({ ...l, tipo: l.tipo as TipoDeEvento, cartaoId: null, fatura: null, compras: null }));

  const cartoes = await tx
    .select({ id: conta.id, nome: conta.nome, cor: conta.cor })
    .from(conta)
    .where(and(eq(conta.usuarioId, usuarioId), eq(conta.tipo, 'cartao_credito')));
  for (const cartao of cartoes) {
    const [f] = await listarFaturas(escopo, cartao.id, { desde: inicio, ate: inicio });
    // Fatura sem compras nem pagamento ainda pode estar devida: uma devolução de crédito maior que o crédito que sobrou.
    if (!f || (f.total === 0 && f.pago === 0 && f.saldo <= 0)) continue;
    eventos.push({
      data: f.vencimento,
      tipo: 'fatura',
      descricao: `Fatura ${cartao.nome} de ${formatarMes(mes, 'nomeDoMes')}`,
      valor: f.saldo > 0 ? -f.saldo : 0,
      efetivado: f.situacao === 'paga',
      interna: false,
      lancamentoId: null,
      recorrenciaId: null,
      cartaoId: cartao.id,
      fatura: f.fatura,
      parcela: null,
      totalDeParcelas: null,
      compras: f.compras,
      cor: cartao.cor,
    });
  }

  return eventos.sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor);
}
