import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Cor } from '@/dominio/categorias';
import { categoria, lancamento, orcamento, recorrencia } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio, naoEncontrado } from '../erros';

export type TipoDeCategoria = 'receita' | 'despesa';

export interface Categoria {
  id: string;
  nome: string;
  tipo: TipoDeCategoria;
  cor: Cor;
  arquivada: boolean;
}

const colunas = {
  id: categoria.id,
  nome: categoria.nome,
  tipo: categoria.tipo,
  cor: categoria.cor,
  arquivada: categoria.arquivada,
};

export async function listarCategorias(
  { tx, usuarioId }: Escopo,
  opcoes: { tipo?: TipoDeCategoria; incluirArquivadas?: boolean } = {},
): Promise<Categoria[]> {
  const linhas = await tx
    .select(colunas)
    .from(categoria)
    .where(
      and(
        eq(categoria.usuarioId, usuarioId),
        opcoes.tipo ? eq(categoria.tipo, opcoes.tipo) : undefined,
        opcoes.incluirArquivadas ? undefined : eq(categoria.arquivada, false),
      ),
    )
    .orderBy(asc(categoria.tipo), asc(categoria.arquivada), asc(sql`lower(${categoria.nome})`));
  return linhas as Categoria[];
}

/** Garante que a categoria existe, é do usuário, está ativa e combina com o tipo do lançamento. */
export async function exigirCategoria({ tx, usuarioId }: Escopo, id: string, tipo: TipoDeCategoria): Promise<Categoria> {
  const [linha] = await tx
    .select(colunas)
    .from(categoria)
    .where(and(eq(categoria.id, id), eq(categoria.usuarioId, usuarioId)));
  if (!linha) return naoEncontrado('essa categoria');
  if (linha.tipo !== tipo) {
    throw new ErroDeNegocio(
      tipo === 'despesa' ? 'Escolha uma categoria de despesa.' : 'Escolha uma categoria de receita.',
    );
  }
  if (linha.arquivada) throw new ErroDeNegocio('Essa categoria está arquivada. Escolha outra ou reative-a.');
  return linha as Categoria;
}

function ehNomeRepetido(erro: unknown): boolean {
  const codigo = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? (e as { code: unknown }).code : undefined);
  return codigo(erro) === '23505' || codigo((erro as { cause?: unknown })?.cause) === '23505';
}

export async function criarCategoria(
  { tx, usuarioId }: Escopo,
  dados: { nome: string; tipo: TipoDeCategoria; cor: Cor },
): Promise<string> {
  try {
    const [criada] = await tx.insert(categoria).values({ ...dados, usuarioId }).returning({ id: categoria.id });
    if (!criada) throw new Error('Categoria não criada.');
    return criada.id;
  } catch (erro) {
    if (ehNomeRepetido(erro)) throw new ErroDeNegocio('Já existe uma categoria com esse nome.');
    throw erro;
  }
}

export async function editarCategoria(escopo: Escopo, id: string, dados: { nome: string; cor: Cor }): Promise<void> {
  const { tx, usuarioId } = escopo;
  try {
    const alteradas = await tx
      .update(categoria)
      .set(dados)
      .where(and(eq(categoria.id, id), eq(categoria.usuarioId, usuarioId)))
      .returning({ id: categoria.id });
    if (alteradas.length === 0) naoEncontrado('essa categoria');
  } catch (erro) {
    if (ehNomeRepetido(erro)) throw new ErroDeNegocio('Já existe uma categoria com esse nome.');
    throw erro;
  }
}

export async function definirArquivamentoDaCategoria(
  { tx, usuarioId }: Escopo,
  id: string,
  arquivada: boolean,
): Promise<void> {
  const alteradas = await tx
    .update(categoria)
    .set({ arquivada })
    .where(and(eq(categoria.id, id), eq(categoria.usuarioId, usuarioId)))
    .returning({ id: categoria.id });
  if (alteradas.length === 0) naoEncontrado('essa categoria');
}

/** Categorias com lançamento ou conta fixa: a tela não oferece excluí-las, só arquivar. */
export async function categoriasEmUso({ tx, usuarioId }: Escopo): Promise<Set<string>> {
  const comLancamento = await tx.selectDistinct({ id: lancamento.categoriaId }).from(lancamento).where(eq(lancamento.usuarioId, usuarioId));
  const comSerie = await tx.selectDistinct({ id: recorrencia.categoriaId }).from(recorrencia).where(eq(recorrencia.usuarioId, usuarioId));
  return new Set([...comLancamento, ...comSerie].flatMap((l) => (l.id ? [l.id] : [])));
}

/** Só exclui categoria sem uso; com histórico, o caminho é arquivar. */
export async function excluirCategoria({ tx, usuarioId }: Escopo, id: string): Promise<void> {
  const [emUso] = await tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.categoriaId, id)))
    .limit(1);
  const [emSerie] = await tx
    .select({ id: recorrencia.id })
    .from(recorrencia)
    .where(and(eq(recorrencia.usuarioId, usuarioId), eq(recorrencia.categoriaId, id)))
    .limit(1);
  if (emUso || emSerie) {
    throw new ErroDeNegocio(
      'Essa categoria tem lançamentos. Arquive-a para tirá-la dos formulários sem perder o histórico.',
    );
  }
  await tx.delete(orcamento).where(and(eq(orcamento.usuarioId, usuarioId), eq(orcamento.categoriaId, id)));
  const apagadas = await tx
    .delete(categoria)
    .where(and(eq(categoria.id, id), eq(categoria.usuarioId, usuarioId)))
    .returning({ id: categoria.id });
  if (apagadas.length === 0) naoEncontrado('essa categoria');
}

/** Categoria de despesa pelo nome (as iniciais existem em toda conta nova). */
export async function categoriaPeloNome(
  { tx, usuarioId }: Escopo,
  nome: string,
  tipo: TipoDeCategoria,
): Promise<string | null> {
  const [linha] = await tx
    .select({ id: categoria.id })
    .from(categoria)
    .where(
      and(eq(categoria.usuarioId, usuarioId), eq(categoria.tipo, tipo), eq(sql`lower(${categoria.nome})`, nome.toLowerCase())),
    );
  return linha?.id ?? null;
}
