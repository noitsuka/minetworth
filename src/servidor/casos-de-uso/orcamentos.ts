import 'server-only';
import { and, desc, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { adicionarMesesAoMes, fimDoMes, primeiroDiaDoMes } from '@/dominio/datas';
import { type AvaliacaoDoOrcamento, avaliarOrcamento } from '@/dominio/planejamento';
import { categoria, lancamento, orcamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { exigirCategoria } from './categorias';

export interface OrcamentoDoMes {
  categoria: { id: string; nome: string; cor: string };
  planejado: number;
  /** Despesas efetivadas no mês, em contas e cartões, descontados os estornos. */
  utilizado: number;
  /**
   * Parte do utilizado que entra no fim do mês uma vez só, fora do ritmo: data depois de hoje (parcela do
   * cartão que já nasce efetivada), contas fixas e parcelas, que têm data marcada e não seguem o ritmo dos
   * outros gastos. O estorno segue o lançamento que ele desfaz.
   */
  depoisDeHoje: number;
  /** Despesas ainda pendentes no mês. */
  previsto: number;
  avaliacao: AvaliacaoDoOrcamento;
  /** Do mais antigo ao mais recente. */
  mesesAnteriores: { mes: string; utilizado: number }[];
}

/** O valor da definição mais recente até `mes`; zero quando não há orçamento. */
async function valorVigente({ tx, usuarioId }: Escopo, categoriaId: string, mes: string): Promise<number> {
  const [linha] = await tx
    .select({ valor: orcamento.valor })
    .from(orcamento)
    .where(
      and(
        eq(orcamento.usuarioId, usuarioId),
        eq(orcamento.categoriaId, categoriaId),
        lte(orcamento.inicio, primeiroDiaDoMes(mes)),
      ),
    )
    .orderBy(desc(orcamento.inicio))
    .limit(1);
  return linha?.valor ?? 0;
}

/**
 * Vale de `mes` em diante e substitui o que estava definido para os meses seguintes,
 * inclusive a volta gravada por um "só este mês" anterior. "Só este mês" grava também o
 * mês seguinte com o valor que valia antes, para o orçamento voltar ao normal, a não ser
 * que o mês seguinte já tenha uma definição própria.
 */
export async function definirOrcamento(
  escopo: Escopo,
  dados: { categoriaId: string; mes: string; valor: number; somenteEsteMes: boolean },
): Promise<void> {
  const { tx, usuarioId } = escopo;
  await exigirCategoria(escopo, dados.categoriaId, 'despesa');
  const anterior = await valorVigente(escopo, dados.categoriaId, dados.mes);
  await tx
    .insert(orcamento)
    .values({ usuarioId, categoriaId: dados.categoriaId, inicio: primeiroDiaDoMes(dados.mes), valor: dados.valor })
    .onConflictDoUpdate({
      target: [orcamento.usuarioId, orcamento.categoriaId, orcamento.inicio],
      set: { valor: dados.valor },
    });
  if (!dados.somenteEsteMes) {
    await tx
      .delete(orcamento)
      .where(
        and(eq(orcamento.usuarioId, usuarioId), eq(orcamento.categoriaId, dados.categoriaId), gt(orcamento.inicio, primeiroDiaDoMes(dados.mes))),
      );
  } else {
    await tx
      .insert(orcamento)
      .values({
        usuarioId,
        categoriaId: dados.categoriaId,
        inicio: primeiroDiaDoMes(adicionarMesesAoMes(dados.mes, 1)),
        valor: anterior,
      })
      .onConflictDoNothing();
  }
}

/** Sem orçamento de `mes` em diante, inclusive definições futuras; os meses anteriores ficam como estavam. */
export async function removerOrcamento(escopo: Escopo, categoriaId: string, mes: string): Promise<void> {
  const { tx, usuarioId } = escopo;
  const inicio = primeiroDiaDoMes(mes);
  await tx
    .delete(orcamento)
    .where(and(eq(orcamento.usuarioId, usuarioId), eq(orcamento.categoriaId, categoriaId), gte(orcamento.inicio, inicio)));
  if ((await valorVigente(escopo, categoriaId, mes)) > 0) {
    await tx.insert(orcamento).values({ usuarioId, categoriaId, inicio, valor: 0 });
  }
}

const original = alias(lancamento, 'original');

export async function listarOrcamentosDoMes(escopo: Escopo, mes: string): Promise<OrcamentoDoMes[]> {
  const { tx, usuarioId, hoje } = escopo;
  const vigentes = (
    await tx
      .selectDistinctOn([orcamento.categoriaId], {
        valor: orcamento.valor,
        categoria: { id: categoria.id, nome: categoria.nome, cor: categoria.cor },
      })
      .from(orcamento)
      .innerJoin(categoria, eq(categoria.id, orcamento.categoriaId))
      .where(and(eq(orcamento.usuarioId, usuarioId), lte(orcamento.inicio, primeiroDiaDoMes(mes))))
      .orderBy(orcamento.categoriaId, desc(orcamento.inicio))
  ).filter((o) => o.valor > 0);
  if (vigentes.length === 0) return [];

  const anteriores = [-3, -2, -1].map((n) => adicionarMesesAoMes(mes, n));
  const mesDoLancamento = sql<string>`to_char(${lancamento.data}, 'YYYY-MM')`;
  const foraDoRitmo = (l: typeof lancamento | typeof original) => sql`(${l.data} > ${hoje} or ${l.recorrenciaId} is not null or ${l.parcelamentoId} is not null)`;
  // Estorno é despesa com valor positivo: a soma já sai líquida. O estorno de uma conta fixa ou de uma parcela sai do
  // ritmo com ela; no ritmo, só ele, viraria um gasto negativo multiplicado pelos dias do mês.
  const gastos = await tx
    .select({
      categoriaId: lancamento.categoriaId,
      mes: mesDoLancamento,
      utilizado: sql<number>`coalesce(-sum(${lancamento.valor}) filter (where ${lancamento.efetivado}), 0)`.mapWith(Number),
      depoisDeHoje: sql<number>`coalesce(-sum(${lancamento.valor}) filter (where ${lancamento.efetivado} and (${foraDoRitmo(lancamento)} or ${foraDoRitmo(original)})), 0)`.mapWith(
        Number,
      ),
      previsto: sql<number>`coalesce(-sum(${lancamento.valor}) filter (where not ${lancamento.efetivado}), 0)`.mapWith(Number),
    })
    .from(lancamento)
    .leftJoin(original, and(eq(original.id, lancamento.estornoDeId), eq(original.usuarioId, usuarioId)))
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.tipo, 'despesa'),
        inArray(
          lancamento.categoriaId,
          vigentes.map((v) => v.categoria.id),
        ),
        gte(lancamento.data, primeiroDiaDoMes(anteriores[0]!)),
        lte(lancamento.data, fimDoMes(primeiroDiaDoMes(mes))),
      ),
    )
    .groupBy(lancamento.categoriaId, mesDoLancamento);
  const gasto = (categoriaId: string, m: string) => gastos.find((g) => g.categoriaId === categoriaId && g.mes === m);

  return vigentes
    .map(({ valor, categoria: c }) => {
      const doMes = gasto(c.id, mes);
      const utilizado = doMes?.utilizado ?? 0;
      const depoisDeHoje = doMes?.depoisDeHoje ?? 0;
      return {
        categoria: c,
        planejado: valor,
        utilizado,
        depoisDeHoje,
        previsto: doMes?.previsto ?? 0,
        avaliacao: avaliarOrcamento(valor, utilizado, mes, hoje, depoisDeHoje),
        mesesAnteriores: anteriores.map((m) => ({ mes: m, utilizado: gasto(c.id, m)?.utilizado ?? 0 })),
      };
    })
    .sort((a, b) => a.categoria.nome.localeCompare(b.categoria.nome, 'pt-BR'));
}
