import 'server-only';
import { and, eq, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { formatarMes, mesDaData } from '@/dominio/datas';
import { ehContaDoDiaADia } from '@/dominio/contas';
import type { EntradaDaProjecao, Movimento } from '@/dominio/projecao';
import type { CartaoSimulado } from '@/dominio/simulacao';
import { lancamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { listarFaturas } from './cartoes';
import { type ContaComSaldo, listarContas } from './contas';

export interface DadosDaProjecao {
  entrada: EntradaDaProjecao;
  contas: ContaComSaldo[];
  cartoes: CartaoSimulado[];
}

/**
 * Reúne o que a projeção precisa até a data `ate`:
 * - saldo de hoje nas contas do dia a dia;
 * - lançamentos pendentes (ou com data futura) dessas contas, inclusive atrasados;
 * - o saldo em aberto de cada fatura, no dia do vencimento.
 *
 * Transferência entre duas contas do dia a dia não muda o total e fica de fora. Para
 * investimento ou cartão, a perna que sai da conta entra: é dinheiro deixando o caixa.
 * Compras no cartão nunca entram uma a uma; chegam ao caixa pela fatura.
 */
export async function dadosDaProjecao(escopo: Escopo, ate: string): Promise<DadosDaProjecao> {
  const { tx, usuarioId, hoje } = escopo;
  const contas = await listarContas(escopo);
  const doDiaADia = contas.filter((c) => ehContaDoDiaADia(c.tipo)).map((c) => c.id);
  const cartoes = contas.filter((c) => c.cartao);
  const saldoAtual = contas.filter((c) => ehContaDoDiaADia(c.tipo)).reduce((total, c) => total + c.saldo, 0);

  const idsDoDiaADia = sql.join(
    doDiaADia.map((id) => sql`${id}`),
    sql`, `,
  );
  const pendentes = doDiaADia.length
    ? await tx
        .select({
          id: lancamento.id,
          data: lancamento.data,
          descricao: lancamento.descricao,
          valor: lancamento.valor,
          tipo: lancamento.tipo,
          efetivado: lancamento.efetivado,
          recorrenciaId: lancamento.recorrenciaId,
        })
        .from(lancamento)
        .where(
          and(
            eq(lancamento.usuarioId, usuarioId),
            inArray(lancamento.contaId, doDiaADia),
            lte(lancamento.data, ate),
            or(eq(lancamento.efetivado, false), sql`${lancamento.data} > ${hoje}`),
            or(
              ne(lancamento.tipo, 'transferencia'),
              sql`not exists (
                select 1 from lancamento o
                where o.transferencia_id = ${lancamento.transferenciaId}
                  and o.id <> ${lancamento.id}
                  and o.conta_id in (${idsDoDiaADia})
              )`,
            ),
          ),
        )
    : [];

  const movimentos: Movimento[] = pendentes.map((l) => ({
    id: l.id,
    data: l.data,
    descricao: l.descricao,
    valor: l.valor,
    tipo: l.tipo === 'ajuste' ? 'transferencia' : l.tipo,
    certeza: l.efetivado ? 'confirmado' : 'previsto',
    ...(l.recorrenciaId && { recorrenciaId: l.recorrenciaId }),
  }));

  for (const cartao of cartoes) {
    for (const f of await listarFaturas(escopo, cartao.id, { ate: `${mesDaData(ate)}-01` })) {
      if (f.saldo <= 0 || f.vencimento > ate) continue;
      movimentos.push({
        id: `fatura:${cartao.id}:${f.fatura}`,
        data: f.vencimento,
        descricao: `Fatura ${cartao.nome} de ${formatarMes(mesDaData(f.fatura), 'nomeDoMes')}`,
        valor: -f.saldo,
        tipo: 'fatura',
        certeza: f.previsto > 0 ? 'previsto' : 'confirmado',
        cartaoId: cartao.id,
        fatura: f.fatura,
      });
    }
  }

  return {
    entrada: { hoje, saldoAtual, movimentos },
    contas,
    cartoes: cartoes.map((c) => ({ id: c.id, nome: c.nome, ciclo: c.cartao! })),
  };
}
