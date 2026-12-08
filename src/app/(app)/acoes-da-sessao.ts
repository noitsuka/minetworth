'use server';

import { eq } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { autenticacao } from '@/servidor/autenticacao';
import { preferencia } from '@/servidor/banco/esquema';
import { noEscopoDoUsuario } from '@/servidor/sessao';

export async function sair(): Promise<void> {
  await autenticacao().api.signOut({ headers: await headers() });
  redirect('/entrar');
}

/**
 * O tema fica num cookie para o HTML já sair do servidor com as cores certas, sem piscar. Com
 * JavaScript, a tela já trocou no toque (PilulasDoTema); gravar o cookie basta, porque o Next devolve
 * a página de novo depois de uma Server Action que mexe em cookie.
 */
export async function escolherTema(dados: FormData): Promise<void> {
  const tema = dados.get('tema');
  const guardados = await cookies();
  if (tema === 'claro' || tema === 'escuro') {
    guardados.set('tema', tema, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production' });
  } else {
    guardados.delete('tema');
  }
}

export async function alternarValoresOcultos(): Promise<void> {
  await noEscopoDoUsuario(async ({ tx, usuarioId }) => {
    const [atual] = await tx.select({ ocultar: preferencia.ocultarValores }).from(preferencia).where(eq(preferencia.usuarioId, usuarioId));
    await tx.update(preferencia).set({ ocultarValores: !atual?.ocultar }).where(eq(preferencia.usuarioId, usuarioId));
  });
  revalidatePath('/', 'layout');
}
