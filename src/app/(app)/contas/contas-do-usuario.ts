import 'server-only';
import { cache } from 'react';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { noEscopoDoUsuario } from '@/servidor/sessao';

/** Contas e cartões, arquivados inclusive, lidos uma vez por requisição: a página e o título da aba usam a mesma consulta. */
export const contasDoUsuario = cache(() => noEscopoDoUsuario((escopo) => listarContas(escopo, { incluirArquivadas: true })));

/** Título da aba das telas de detalhe: o nome da conta ou do cartão. */
export async function tituloDaConta(params: Promise<{ id: string }>): Promise<{ title: string }> {
  const { id } = await params;
  return { title: (await contasDoUsuario()).find((c) => c.id === id)?.nome ?? 'Não encontrado' };
}
