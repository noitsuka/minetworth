'use server';

import { revalidatePath } from 'next/cache';
import { definirEfetivado } from '@/servidor/casos-de-uso/lancamentos';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { zId } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../resultado';

async function definir(dados: FormData, efetivado: boolean): Promise<void> {
  const id = zId.parse(dados.get('id'));
  await limitarEscritas((await obterContexto()).usuarioId);
  await noEscopoDoUsuario((escopo) => definirEfetivado(escopo, id, efetivado, efetivado ? { data: escopo.hoje } : {}));
  revalidatePath('/', 'layout');
}

/** Botão "Pagar"/"Recebi" das listas: marca o lançamento como efetivado na data de hoje. */
export async function marcarComoEfetivado(dados: FormData): Promise<void> {
  await definir(dados, true);
}

/** Menu da linha em Lançamentos: marca como pago ou como pendente. Se a regra recusar, o motivo volta para a tela. */
export async function alternarEfetivado(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  try {
    await definir(dados, dados.get('efetivado') === 'sim');
    return { ok: true };
  } catch (erro) {
    return falha(erro);
  }
}
