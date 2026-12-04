'use server';

import { revalidatePath } from 'next/cache';
import { definirEfetivado } from '@/servidor/casos-de-uso/lancamentos';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { zId } from '@/servidor/validacao';

/** Botão "Pagar"/"Recebi" das listas: marca o lançamento como efetivado na data de hoje. */
export async function marcarComoEfetivado(dados: FormData): Promise<void> {
  const id = zId.parse(dados.get('id'));
  await limitarEscritas((await obterContexto()).usuarioId);
  await noEscopoDoUsuario((escopo) => definirEfetivado(escopo, id, true, { data: escopo.hoje }));
  revalidatePath('/', 'layout');
}

export async function marcarComoPendente(dados: FormData): Promise<void> {
  const id = zId.parse(dados.get('id'));
  await limitarEscritas((await obterContexto()).usuarioId);
  await noEscopoDoUsuario((escopo) => definirEfetivado(escopo, id, false));
  revalidatePath('/', 'layout');
}
