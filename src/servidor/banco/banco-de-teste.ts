import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import * as esquema from './esquema';
import type { Banco } from './transacao';

/**
 * Postgres real (PGlite, compilado para WebAssembly) em memória, com as mesmas migrações
 * de produção. Cada arquivo de teste cria o seu, então os testes não dividem estado.
 */
export async function criarBancoDeTeste(): Promise<{ banco: Banco; encerrar: () => Promise<void> }> {
  const cliente = await PGlite.create();
  const banco = drizzle({ client: cliente, schema: esquema, casing: 'snake_case' });
  await migrate(banco, { migrationsFolder: fileURLToPath(new URL('../../../drizzle', import.meta.url)) });
  return { banco: banco as unknown as Banco, encerrar: () => cliente.close() };
}

/** Cria um usuário mínimo, como o Better Auth faria no cadastro. */
export async function criarUsuarioDeTeste(banco: Banco, nome: string): Promise<string> {
  const id = `usuario-${nome}-${crypto.randomUUID()}`;
  await banco.insert(esquema.user).values({ id, name: nome, email: `${id}@exemplo.test`, emailVerified: true });
  return id;
}
