import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Cor } from '@/dominio/categorias';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarMeses } from '@/dominio/datas';
import { type AvaliacaoDaMeta, avaliarMeta } from '@/dominio/planejamento';
import { conta, meta, movimentoDeMeta } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio, naoEncontrado } from '../erros';
import { obterConta } from './contas';

export type Meta = typeof meta.$inferSelect;

export interface DadosDaMeta {
  nome: string;
  valorAlvo: number;
  dataAlvo: string | null;
  cor: Cor;
  /** Onde o dinheiro está guardado; sem conta, nas contas do dia a dia. */
  contaId?: string | null;
}

export interface MetaResumida extends Meta {
  acumulado: number;
  /** Aportes menos retiradas dos últimos 3 meses, dividido por 3. */
  aporteMedioMensal: number;
  avaliacao: AvaliacaoDaMeta;
}

const daMeta = (id: string, usuarioId: string) => and(eq(meta.id, id), eq(meta.usuarioId, usuarioId));

/** A conta precisa ser da pessoa (obterConta já recusa a de outro usuário) e não pode ser cartão. */
async function contaDaMeta(escopo: Escopo, contaId: string | null | undefined): Promise<string | null> {
  if (!contaId) return null;
  if ((await obterConta(escopo, contaId)).cartao) throw new ErroDeNegocio('Escolha uma conta, não um cartão de crédito.');
  return contaId;
}

export async function criarMeta(escopo: Escopo, dados: DadosDaMeta): Promise<string> {
  const { tx, usuarioId } = escopo;
  const contaId = await contaDaMeta(escopo, dados.contaId);
  const [criada] = await tx
    .insert(meta)
    .values({ usuarioId, nome: dados.nome, valorAlvo: dados.valorAlvo, dataAlvo: dados.dataAlvo, cor: dados.cor, contaId })
    .returning({ id: meta.id });
  if (!criada) throw new Error('Meta não criada.');
  return criada.id;
}

export async function editarMeta(escopo: Escopo, id: string, dados: DadosDaMeta): Promise<void> {
  const { tx, usuarioId } = escopo;
  const contaId = await contaDaMeta(escopo, dados.contaId);
  const alteradas = await tx
    .update(meta)
    .set({ nome: dados.nome, valorAlvo: dados.valorAlvo, dataAlvo: dados.dataAlvo, cor: dados.cor, contaId })
    .where(daMeta(id, usuarioId))
    .returning({ id: meta.id });
  if (alteradas.length === 0) naoEncontrado('essa meta');
}

/** Aporte positivo, retirada negativa. Retirada não passa do que está guardado. */
export async function registrarMovimentoDeMeta(
  escopo: Escopo,
  metaId: string,
  movimento: { valor: number; data: string; observacao?: string | null },
): Promise<string> {
  const { tx, usuarioId, hoje } = escopo;
  // A trava impede que duas retiradas simultâneas passem juntas do acumulado.
  const [atual] = await tx.select({ situacao: meta.situacao }).from(meta).where(daMeta(metaId, usuarioId)).for('update');
  if (!atual) return naoEncontrado('essa meta');
  if (atual.situacao !== 'ativa') throw new ErroDeNegocio('Reative a meta para guardar ou retirar dinheiro.');
  if (movimento.data > hoje) throw new ErroDeNegocio('Para guardar ou retirar, use a data de hoje ou uma data passada.');
  if (movimento.valor < 0) {
    const [guardado] = await tx
      .select({ total: sql<number>`coalesce(sum(${movimentoDeMeta.valor}), 0)`.mapWith(Number) })
      .from(movimentoDeMeta)
      .where(and(eq(movimentoDeMeta.metaId, metaId), eq(movimentoDeMeta.usuarioId, usuarioId)));
    if (-movimento.valor > (guardado?.total ?? 0)) {
      throw new ErroDeNegocio('A retirada não pode passar do valor guardado na meta.');
    }
  }
  const [criado] = await tx
    .insert(movimentoDeMeta)
    .values({ usuarioId, metaId, valor: movimento.valor, data: movimento.data, observacao: movimento.observacao ?? null })
    .returning({ id: movimentoDeMeta.id });
  if (!criado) throw new Error('Movimento não registrado.');
  return criado.id;
}

async function definirSituacao({ tx, usuarioId }: Escopo, id: string, situacao: Meta['situacao']): Promise<void> {
  const alteradas = await tx.update(meta).set({ situacao }).where(daMeta(id, usuarioId)).returning({ id: meta.id });
  if (alteradas.length === 0) naoEncontrado('essa meta');
}

export function concluirMeta(escopo: Escopo, id: string): Promise<void> {
  return definirSituacao(escopo, id, 'concluida');
}

export function arquivarMeta(escopo: Escopo, id: string): Promise<void> {
  return definirSituacao(escopo, id, 'arquivada');
}

export function reativarMeta(escopo: Escopo, id: string): Promise<void> {
  return definirSituacao(escopo, id, 'ativa');
}

/** Os movimentos saem junto, pela chave estrangeira em cascata. */
export async function excluirMeta({ tx, usuarioId }: Escopo, id: string): Promise<void> {
  const apagadas = await tx.delete(meta).where(daMeta(id, usuarioId)).returning({ id: meta.id });
  if (apagadas.length === 0) naoEncontrado('essa meta');
}

export async function listarMetas({ tx, usuarioId, hoje }: Escopo): Promise<MetaResumida[]> {
  const inicioDaMedia = adicionarMeses(hoje, -3);
  const linhas = await tx
    .select({
      meta,
      acumulado: sql<number>`coalesce(sum(${movimentoDeMeta.valor}), 0)`.mapWith(Number),
      // O já guardado ao criar a meta não é ritmo de aporte. Ele é gravado na mesma transação da meta, e o now()
      // do Postgres é o mesmo durante a transação: o movimento nasce com o criadoEm igual ao criadaEm da meta.
      ultimosTresMeses: sql<number>`coalesce(sum(${movimentoDeMeta.valor}) filter (where ${movimentoDeMeta.data} > ${inicioDaMedia}
        and ${movimentoDeMeta.criadoEm} <> ${meta.criadaEm}), 0)`.mapWith(Number),
    })
    .from(meta)
    .leftJoin(movimentoDeMeta, eq(movimentoDeMeta.metaId, meta.id))
    .where(eq(meta.usuarioId, usuarioId))
    .groupBy(meta.id)
    .orderBy(asc(meta.situacao), asc(meta.criadaEm));

  return linhas.map(({ meta: m, acumulado, ultimosTresMeses }) => {
    const aporteMedioMensal = Math.round(ultimosTresMeses / 3);
    return {
      ...m,
      acumulado,
      aporteMedioMensal,
      avaliacao: avaliarMeta({ alvo: m.valorAlvo, acumulado, dataAlvo: m.dataAlvo, hoje, aporteMedioMensal }),
    };
  });
}

/**
 * Dinheiro separado nas metas ativas que ainda está nas contas do dia a dia: é o que o
 * livre para gastar do painel desconta. A reserva guardada num investimento já saiu do
 * saldo dessas contas e não é descontada de novo. Uma meta com saldo negativo não
 * desconta das outras.
 */
export async function totalReservado({ tx, usuarioId }: Escopo): Promise<number> {
  const porMeta = await tx
    .select({ acumulado: sql<number>`sum(${movimentoDeMeta.valor})`.mapWith(Number), tipo: conta.tipo })
    .from(movimentoDeMeta)
    .innerJoin(meta, eq(meta.id, movimentoDeMeta.metaId))
    .leftJoin(conta, eq(conta.id, meta.contaId))
    .where(and(eq(meta.usuarioId, usuarioId), eq(meta.situacao, 'ativa')))
    .groupBy(meta.id, conta.id);
  return porMeta.reduce((total, m) => (m.tipo === null || ehContaDoDiaADia(m.tipo) ? total + Math.max(m.acumulado, 0) : total), 0);
}
