import 'server-only';
import { cache } from 'react';
import { CORES, type Cor } from '@/dominio/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { noEscopoDoUsuario } from '@/servidor/sessao';

/** Contas e cartões, arquivados inclusive, lidos uma vez por requisição: a página e o título da aba usam a mesma consulta. */
export const contasDoUsuario = cache(() => noEscopoDoUsuario((escopo) => listarContas(escopo, { incluirArquivadas: true })));

/** Título da aba das telas de detalhe: o nome da conta ou do cartão. */
export async function tituloDaConta(params: Promise<{ id: string }>): Promise<{ title: string }> {
  const { id } = await params;
  return { title: (await contasDoUsuario()).find((c) => c.id === id)?.nome ?? 'Não encontrado' };
}

/** Cor de uma conta ou cartão novo: a primeira que nenhum ativo usa, para os pontos de cor se distinguirem. */
export async function corLivre(): Promise<Cor> {
  const ativas = (await contasDoUsuario()).filter((c) => !c.arquivada);
  return CORES.find((cor) => !ativas.some((c) => c.cor === cor)) ?? CORES[ativas.length % CORES.length]!;
}
