import 'server-only';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { banco as bancoDaAplicacao } from './banco/cliente';
import { session } from './banco/esquema';
import type { Banco } from './banco/transacao';

/**
 * Sessões ainda válidas do usuário, da mais usada para a menos, sem o token. Lidas direto da
 * tabela: o listSessions do Better Auth exige sessão criada há menos de freshAge (15 min) e
 * derrubaria a tela de configurações de quem entrou antes disso.
 */
export async function listarSessoes(usuarioId: string, banco: Banco = bancoDaAplicacao() as unknown as Banco) {
  return banco
    .select({ id: session.id, criadaEm: session.createdAt, ip: session.ipAddress, navegador: session.userAgent })
    .from(session)
    .where(and(eq(session.userId, usuarioId), gt(session.expiresAt, sql`now()`)))
    .orderBy(desc(session.updatedAt));
}

/** Token de uma sessão do próprio usuário, para encerrá-la; nunca sai do servidor. */
export async function tokenDaSessao(usuarioId: string, id: string, banco: Banco = bancoDaAplicacao() as unknown as Banco): Promise<string | null> {
  const [linha] = await banco
    .select({ token: session.token })
    .from(session)
    .where(and(eq(session.id, id), eq(session.userId, usuarioId)));
  return linha?.token ?? null;
}
