import 'server-only';
import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { hojeNoFuso } from '@/dominio/datas';
import { MOEDAS, type Moeda } from '@/dominio/dinheiro';
import { autenticacao } from './autenticacao';
import { comUsuario } from './banco/cliente';
import { preferencia } from './banco/esquema';
import type { Escopo } from './banco/transacao';
import { garantirDadosIniciais } from './casos-de-uso/novo-usuario';
import { sincronizarAgendamentos } from './casos-de-uso/recorrencias';

/** Sessão da requisição atual, lida uma vez por renderização (cache do React). */
export const obterSessao = cache(async () => autenticacao().api.getSession({ headers: await headers() }));

export interface Contexto {
  usuarioId: string;
  nome: string;
  nomeDeUsuario: string;
  moeda: Moeda;
  fuso: string;
  /** Data de hoje no fuso do usuário. */
  hoje: string;
  ocultarValores: boolean;
  concluiuBoasVindas: boolean;
}

/**
 * Usuário autenticado e suas preferências. Sem sessão válida, redireciona para a entrada.
 * Toda página privada e toda Server Action começam por aqui: o id do usuário vem sempre
 * da sessão, nunca de um campo enviado pelo navegador.
 */
export const obterContexto = cache(async (): Promise<Contexto> => {
  const sessao = await obterSessao();
  if (!sessao) redirect('/entrar');
  const { user } = sessao;
  // Conta antiga, de e-mail: antes de qualquer tela, escolhe o nome de usuário e recebe os códigos.
  if (!user.username) redirect('/escolher-nome');

  const pref = await comUsuario(user.id, async (tx) => {
    const buscar = () => tx.select().from(preferencia).where(eq(preferencia.usuarioId, user.id));
    let [linha] = await buscar();
    if (!linha) {
      await garantirDadosIniciais(tx, user.id);
      [linha] = await buscar();
      if (!linha) throw new Error('Preferências do usuário não foram criadas.');
    }
    // Primeiro acesso do dia: estende séries e efetiva cobranças automáticas.
    const hoje = hojeNoFuso(linha.fuso);
    if (linha.sincronizadoEm !== hoje) {
      await sincronizarAgendamentos({ tx, usuarioId: user.id, hoje });
      await tx.update(preferencia).set({ sincronizadoEm: hoje }).where(eq(preferencia.usuarioId, user.id));
    }
    return { ...linha, hoje };
  });

  const moeda = (MOEDAS as readonly string[]).includes(pref.moeda) ? (pref.moeda as Moeda) : 'BRL';
  return {
    usuarioId: user.id,
    nome: user.name,
    nomeDeUsuario: user.username,
    moeda,
    fuso: pref.fuso,
    hoje: pref.hoje,
    ocultarValores: pref.ocultarValores,
    concluiuBoasVindas: pref.concluiuBoasVindas,
  };
});

/** Atalho das páginas e ações: roda a operação na transação do usuário da sessão. */
export async function noEscopoDoUsuario<T>(operacao: (escopo: Escopo) => Promise<T>): Promise<T> {
  const ctx = await obterContexto();
  return comUsuario(ctx.usuarioId, (tx) => operacao({ tx, usuarioId: ctx.usuarioId, hoje: ctx.hoje }));
}
