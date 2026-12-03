import 'server-only';
import { and, asc, eq, gte, inArray, lte, or } from 'drizzle-orm';
import { faturaDaCompra } from '@/dominio/cartao';
import { ehDataValida } from '@/dominio/datas';
import { MAXIMO_DE_TRANSACOES, type TransacaoImportada, ehTransacaoValida } from '@/dominio/importacao/arquivo';
import { gerarCsvDeLancamentos } from '@/dominio/importacao/exportacao';
import {
  categoria,
  conta,
  divida,
  lancamento,
  meta,
  movimentoDeMeta,
  orcamento,
  preferencia,
  recorrencia,
} from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio, naoEncontrado } from '../erros';
import { exigirCategoria } from './categorias';
import { type Conta, obterConta } from './contas';

// Importação

/**
 * Crédito em cartão (pagamento da fatura, estorno) não entra pela importação: o pagamento é
 * uma transferência da conta para o cartão, e receita em cartão contaria dinheiro que não entrou.
 */
export type SituacaoNaImportacao = 'nova' | 'duplicada' | 'credito_no_cartao';

export interface TransacaoNaPrevia extends TransacaoImportada {
  situacao: SituacaoNaImportacao;
}

/** As transações voltam do navegador entre a prévia e a confirmação; por isso são conferidas de novo aqui. */
async function contaParaImportar(escopo: Escopo, contaId: string, transacoes: TransacaoImportada[]): Promise<Conta> {
  if (transacoes.length === 0) throw new ErroDeNegocio('O arquivo não tem transações para importar.');
  if (transacoes.length > MAXIMO_DE_TRANSACOES) {
    throw new ErroDeNegocio(`Importe no máximo ${MAXIMO_DE_TRANSACOES.toLocaleString('pt-BR')} transações por vez.`);
  }
  if (!transacoes.every(ehTransacaoValida)) throw new ErroDeNegocio('Os dados da importação vieram alterados. Envie o arquivo de novo.');
  const c = await obterConta(escopo, contaId);
  if (c.arquivada) throw new ErroDeNegocio(`A conta ${c.nome} está arquivada. Reative-a para importar nela.`);
  return c;
}

const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const chave = (t: { data: string; valor: number; descricao: string }) => `${t.data}|${t.valor}|${normalizar(t.descricao)}`;

/**
 * Cada lançamento da conta absorve no máximo uma transação do arquivo, então duas compras
 * iguais no mesmo dia continuam sendo duas. Primeiro casa o FITID; depois data, valor e
 * descrição, que pegam o lançamento digitado à mão e o banco que troca o FITID a cada download.
 */
async function marcar({ tx, usuarioId }: Escopo, c: Conta, transacoes: TransacaoImportada[]): Promise<TransacaoNaPrevia[]> {
  const datas = transacoes.map((t) => t.data).sort();
  const ids = transacoes.flatMap((t) => (t.idExterno ? [t.idExterno] : []));
  const existentes = await tx
    .select({ data: lancamento.data, valor: lancamento.valor, descricao: lancamento.descricao, idExterno: lancamento.idExterno })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.contaId, c.id),
        or(
          and(gte(lancamento.data, datas[0]!), lte(lancamento.data, datas.at(-1)!)),
          ids.length ? inArray(lancamento.idExterno, ids) : undefined,
        ),
      ),
    );

  const livres = new Map<string, number>();
  for (const e of existentes) livres.set(chave(e), (livres.get(chave(e)) ?? 0) + 1);
  const absorver = (k: string) => {
    const n = livres.get(k) ?? 0;
    if (n > 0) livres.set(k, n - 1);
    return n > 0;
  };
  const chavePorId = new Map(existentes.flatMap((e) => (e.idExterno ? [[e.idExterno, chave(e)] as const] : [])));
  const idsVistos = new Set<string>();

  const pelaIdentificacao = transacoes.map((t): SituacaoNaImportacao | null => {
    if (c.cartao && t.valor > 0) return 'credito_no_cartao';
    if (!t.idExterno) return null;
    if (idsVistos.has(t.idExterno)) return 'duplicada';
    idsVistos.add(t.idExterno);
    const existente = chavePorId.get(t.idExterno);
    if (existente === undefined) return null;
    absorver(existente);
    return 'duplicada';
  });
  return transacoes.map((t, i) => ({ ...t, situacao: pelaIdentificacao[i] ?? (absorver(chave(t)) ? 'duplicada' : 'nova') }));
}

export async function prepararImportacao(
  escopo: Escopo,
  dados: { contaId: string; transacoes: TransacaoImportada[] },
): Promise<TransacaoNaPrevia[]> {
  const c = await contaParaImportar(escopo, dados.contaId, dados.transacoes);
  return marcar(escopo, c, dados.transacoes);
}

export interface ConfirmacaoDeImportacao {
  contaId: string;
  transacoes: TransacaoImportada[];
  categoriaDeDespesaId: string;
  categoriaDeReceitaId: string;
}

/** Grava só as novas, efetivadas e com o mesmo lote, para a importação poder ser desfeita de uma vez. */
export async function confirmarImportacao(
  escopo: Escopo,
  dados: ConfirmacaoDeImportacao,
): Promise<{ loteId: string; importadas: number }> {
  const { tx, usuarioId } = escopo;
  const c = await contaParaImportar(escopo, dados.contaId, dados.transacoes);
  const novas = (await marcar(escopo, c, dados.transacoes)).filter((t) => t.situacao === 'nova');
  if (novas.some((t) => t.valor < 0)) await exigirCategoria(escopo, dados.categoriaDeDespesaId, 'despesa');
  if (novas.some((t) => t.valor > 0)) await exigirCategoria(escopo, dados.categoriaDeReceitaId, 'receita');

  const loteId = crypto.randomUUID();
  const linhas = novas.map((t) => ({
    usuarioId,
    contaId: c.id,
    tipo: t.valor > 0 ? ('receita' as const) : ('despesa' as const),
    descricao: t.descricao,
    valor: t.valor,
    data: t.data,
    efetivado: true,
    categoriaId: t.valor > 0 ? dados.categoriaDeReceitaId : dados.categoriaDeDespesaId,
    fatura: c.cartao ? faturaDaCompra(c.cartao, t.data) : null,
    idExterno: t.idExterno,
    loteDeImportacao: loteId,
  }));

  let importadas = 0;
  // Em blocos: 5.000 linhas num comando só chegariam perto do limite de 65.535 parâmetros do Postgres.
  for (let i = 0; i < linhas.length; i += 1000) {
    const gravadas = await tx
      .insert(lancamento)
      .values(linhas.slice(i, i + 1000))
      .onConflictDoNothing()
      .returning({ id: lancamento.id });
    importadas += gravadas.length;
  }
  return { loteId, importadas };
}

/** Apaga o lote e os estornos ligados aos lançamentos dele, como na exclusão de um lançamento. */
export async function desfazerImportacao({ tx, usuarioId }: Escopo, loteId: string): Promise<number> {
  const doLote = and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.loteDeImportacao, loteId));
  await tx
    .delete(lancamento)
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        inArray(lancamento.estornoDeId, tx.select({ id: lancamento.id }).from(lancamento).where(doLote)),
      ),
    );
  const apagados = await tx.delete(lancamento).where(doLote).returning({ id: lancamento.id });
  if (apagados.length === 0) naoEncontrado('essa importação');
  return apagados.length;
}

// Exportação

function semUsuario<T extends { usuarioId: string }>(linhas: T[]): Omit<T, 'usuarioId'>[] {
  return linhas.map(({ usuarioId: _, ...resto }) => resto);
}

/** Portabilidade (LGPD, art. 18, V): tudo o que o usuário cadastrou, sem as tabelas de autenticação. */
export async function exportarDados({ tx, usuarioId }: Escopo) {
  return {
    contas: semUsuario(await tx.select().from(conta).where(eq(conta.usuarioId, usuarioId))),
    categorias: semUsuario(await tx.select().from(categoria).where(eq(categoria.usuarioId, usuarioId))),
    lancamentos: semUsuario(
      await tx
        .select()
        .from(lancamento)
        .where(eq(lancamento.usuarioId, usuarioId))
        .orderBy(asc(lancamento.data), asc(lancamento.criadoEm)),
    ),
    contasFixas: semUsuario(await tx.select().from(recorrencia).where(eq(recorrencia.usuarioId, usuarioId))),
    dividas: semUsuario(await tx.select().from(divida).where(eq(divida.usuarioId, usuarioId))),
    metas: semUsuario(await tx.select().from(meta).where(eq(meta.usuarioId, usuarioId))),
    movimentosDeMetas: semUsuario(await tx.select().from(movimentoDeMeta).where(eq(movimentoDeMeta.usuarioId, usuarioId))),
    orcamentos: semUsuario(await tx.select().from(orcamento).where(eq(orcamento.usuarioId, usuarioId))),
    preferencias: semUsuario(await tx.select().from(preferencia).where(eq(preferencia.usuarioId, usuarioId)))[0] ?? null,
  };
}

/** Todos os lançamentos do período, as duas pernas de cada transferência, na ordem do extrato. */
export async function exportarLancamentosCsv({ tx, usuarioId }: Escopo, periodo: { de: string; ate: string }): Promise<string> {
  if (!ehDataValida(periodo.de) || !ehDataValida(periodo.ate) || periodo.de > periodo.ate) {
    throw new ErroDeNegocio('Escolha um período válido.');
  }
  const linhas = await tx
    .select({
      data: lancamento.data,
      descricao: lancamento.descricao,
      valor: lancamento.valor,
      tipo: lancamento.tipo,
      conta: conta.nome,
      categoria: categoria.nome,
      efetivado: lancamento.efetivado,
      observacoes: lancamento.observacoes,
    })
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(and(eq(lancamento.usuarioId, usuarioId), gte(lancamento.data, periodo.de), lte(lancamento.data, periodo.ate)))
    .orderBy(asc(lancamento.data), asc(lancamento.criadoEm));
  return gerarCsvDeLancamentos(linhas);
}
