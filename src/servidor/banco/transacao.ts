import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from 'drizzle-orm/pg-core';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type * as esquema from './esquema';

type Esquema = typeof esquema;

/** Banco com o esquema da aplicação, independente do driver (node-postgres em produção, PGlite nos testes). */
export type Banco = PgDatabase<PgQueryResultHKT, Esquema>;

export type Transacao = PgTransaction<PgQueryResultHKT, Esquema, ExtractTablesWithRelations<Esquema>>;

/** O que todo caso de uso recebe: a transação já restrita ao usuário, o id dele e a data de hoje no fuso dele. */
export interface Escopo {
  tx: Transacao;
  usuarioId: string;
  hoje: string;
}

/**
 * Executa `operacao` numa transação com o papel `minetworth_app` e o usuário da sessão
 * definidos apenas para ela (`set_config(..., true)` vale até o COMMIT). Assim as
 * políticas de RLS filtram as linhas mesmo que alguma consulta esqueça o filtro por
 * usuário, e a configuração não vaza para outra requisição que reutilize a conexão.
 */
export async function emTransacaoDoUsuario<T>(
  banco: Banco,
  usuarioId: string,
  operacao: (tx: Transacao) => Promise<T>,
): Promise<T> {
  if (!usuarioId) throw new Error('Transação sem usuário.');
  return banco.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('role', 'minetworth_app', true), set_config('app.usuario_id', ${usuarioId}, true)`,
    );
    return operacao(tx);
  });
}
