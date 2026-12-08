import 'server-only';
import { attachDatabasePool } from '@vercel/functions';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { ambiente } from '../ambiente';
import * as esquema from './esquema';
import { type Banco, type Transacao, emTransacaoDoUsuario } from './transacao';

function criarPool() {
  const url = ambiente().DATABASE_URL;
  // O PGlite local (npm run banco, testes E2E) é uma sessão só do Postgres: com várias
  // conexões, mensagens de consultas fora de transação se intercalam ("portal does not
  // exist"). Uma conexão enfileira tudo no pool; no Neon, cinco.
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);
  const pool = new Pool({
    connectionString: url,
    max: local ? 1 : 5,
    idleTimeoutMillis: 10_000,
    // Conexão que não abre ou pool cheio não devem segurar a função serverless até o limite de
    // tempo (300 s no Hobby). Os 5 s não foram medidos contra o Neon acordando da suspensão; se
    // aparecerem erros de conexão logo depois de um período parado, aumente.
    // O limite de 10 s por consulta fica no papel do banco (IMPLANTACAO.md, seção 2, passo 5), e não
    // aqui: o pg mandaria statement_timeout na abertura da conexão, e o pooler do Neon a recusa.
    connectionTimeoutMillis: 5_000,
  });
  // Na Vercel (Fluid compute), fecha conexões ociosas antes de a instância ser suspensa.
  attachDatabasePool(pool);
  return pool;
}

// Em desenvolvimento o Next recarrega módulos a cada edição. Só o pool fica no globalThis,
// para não abrir conexões novas a cada recarga; o drizzle é recriado com o módulo e enxerga
// colunas novas do esquema sem reiniciar o servidor.
const global = globalThis as typeof globalThis & { poolMiNetworth?: Pool };

function criarBanco() {
  global.poolMiNetworth ??= criarPool();
  return drizzle({ client: global.poolMiNetworth, schema: esquema, casing: 'snake_case' });
}

let instancia: ReturnType<typeof criarBanco> | undefined;

export function banco(): ReturnType<typeof criarBanco> {
  instancia ??= criarBanco();
  return instancia;
}

export function comUsuario<T>(usuarioId: string, operacao: (tx: Transacao) => Promise<T>): Promise<T> {
  return emTransacaoDoUsuario(banco() as unknown as Banco, usuarioId, operacao);
}
