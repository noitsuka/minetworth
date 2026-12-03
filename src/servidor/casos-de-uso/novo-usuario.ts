import 'server-only';
import { CATEGORIAS_INICIAIS } from '@/dominio/categorias';
import { comUsuario } from '../banco/cliente';
import { categoria, preferencia } from '../banco/esquema';
import type { Transacao } from '../banco/transacao';

/** Preferências e categorias padrão. Idempotente: pode rodar de novo sem duplicar nada. */
export async function garantirDadosIniciais(tx: Transacao, usuarioId: string): Promise<void> {
  await tx.insert(preferencia).values({ usuarioId }).onConflictDoNothing();
  await tx
    .insert(categoria)
    .values(CATEGORIAS_INICIAIS.map((c) => ({ ...c, usuarioId })))
    .onConflictDoNothing();
}

/**
 * Chamado pelo Better Auth depois de criar o usuário. Uma falha aqui não pode desfazer
 * o cadastro; o primeiro acesso refaz o preparo (ver sessao.ts).
 */
export async function prepararNovoUsuario(usuarioId: string): Promise<void> {
  try {
    await comUsuario(usuarioId, (tx) => garantirDadosIniciais(tx, usuarioId));
  } catch (erro) {
    console.error('Falha ao preparar dados iniciais do usuário; serão criados no primeiro acesso.', erro);
  }
}
