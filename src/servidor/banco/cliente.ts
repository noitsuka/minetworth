import 'server-only';
import { attachDatabasePool } from '@vercel/functions';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { ambiente } from '../ambiente';
import * as esquema from './esquema';
import { type Banco, type Transacao, emTransacaoDoUsuario } from './transacao';

function criarBanco() {
  const url = ambiente().DATABASE_URL;
  // O PGlite local (npm run banco, testes E2E) é uma sessão só do Postgres: com várias
  // conexões, mensagens de consultas fora de transação se intercalam ("portal does not
  // exist"). Uma conexão enfileira tudo no pool; no Neon, cinco.
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);
  const pool = new Pool({
    connectionString: url,
    max: local ? 1 : 5,
    idleTimeoutMillis: 10_000,
    // Consulta presa não deve segurar a função serverless até o limite de tempo.
    statement_timeout: 10_000,
  });
  // Na Vercel (Fluid compute), fecha conexões ociosas antes de a instância ser suspensa.
  attachDatabasePool(pool);
  return drizzle({ client: pool, schema: esquema, casing: 'snake_case' });
}

// Em desenvolvimento o Next recarrega módulos a cada edição; guardar o pool no
// globalThis evita abrir um conjunto novo de conexões a cada recarga.
const global = globalThis as typeof globalThis & { bancoMiNetworth?: ReturnType<typeof criarBanco> };

export function banco(): ReturnType<typeof criarBanco> {
  global.bancoMiNetworth ??= criarBanco();
  return global.bancoMiNetworth;
}

export function comUsuario<T>(usuarioId: string, operacao: (tx: Transacao) => Promise<T>): Promise<T> {
  return emTransacaoDoUsuario(banco() as unknown as Banco, usuarioId, operacao);
}
