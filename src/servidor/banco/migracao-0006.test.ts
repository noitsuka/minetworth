import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A 0006 aplicada sobre um banco que já tinha contas de e-mail, como um banco de produção criado antes
// dela: nenhuma conta, id, credencial, sessão, 2FA ou dado financeiro pode mudar.
const MIGRACOES = fileURLToPath(new URL('../../../drizzle', import.meta.url));

let cliente: PGlite;
let pastaAte0005: string;
let antes: Record<string, unknown>;
const consultar = async <T = Record<string, unknown>>(sql: string) => (await cliente.query<T>(sql)).rows;

/** Contagem e md5 de cada tabela; do "user", só as colunas de antes da 0006. */
async function retrato() {
  const tabelas = ['account', 'session', 'two_factor', 'verification', 'preferencia', 'categoria', 'conta', 'lancamento'];
  const resultado: Record<string, unknown> = {};
  for (const t of tabelas) {
    [resultado[t]] = await consultar(`select count(*)::int n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h from "${t}" x`);
  }
  [resultado.user] = await consultar(
    `select count(*)::int n, md5(coalesce(string_agg(row(id, name, email, email_verified, two_factor_enabled, created_at, updated_at)::text, '|' order by id), '')) h from "user"`,
  );
  return resultado;
}

beforeAll(async () => {
  // Pasta com as migrações até a 0005: o migrador lê o journal e os .sql listados nele.
  pastaAte0005 = await mkdtemp(join(tmpdir(), 'minetworth-0005-'));
  const journal = JSON.parse(await readFile(join(MIGRACOES, 'meta/_journal.json'), 'utf8')) as { entries: { idx: number; tag: string }[] };
  journal.entries = journal.entries.filter((e) => e.idx <= 5);
  await mkdir(join(pastaAte0005, 'meta'));
  await writeFile(join(pastaAte0005, 'meta/_journal.json'), JSON.stringify(journal));
  for (const { tag } of journal.entries) await copyFile(join(MIGRACOES, `${tag}.sql`), join(pastaAte0005, `${tag}.sql`));

  cliente = await PGlite.create();
  await migrate(drizzle({ client: cliente }), { migrationsFolder: pastaAte0005 });
  await cliente.exec(`
    insert into "user" (id, name, email, email_verified, two_factor_enabled) values
      ('antiga-a', 'Ana', 'ana@exemplo.test', true, false),
      ('antiga-b', 'Bruno', 'bruno@exemplo.test', false, false),
      ('antiga-c', 'Clara', 'clara@exemplo.test', true, true);
    insert into account (id, account_id, provider_id, user_id, password) values
      ('acc-a', 'antiga-a', 'credential', 'antiga-a', 'scrypt$hash-a'),
      ('acc-b', 'antiga-b', 'credential', 'antiga-b', 'scrypt$hash-b'),
      ('acc-c', 'antiga-c', 'credential', 'antiga-c', 'scrypt$hash-c');
    insert into session (id, expires_at, token, created_at, updated_at, user_id) values
      ('s-a', now() + interval '10 days', 'token-a', now(), now(), 'antiga-a'),
      ('s-c', now() + interval '10 days', 'token-c', now(), now(), 'antiga-c');
    insert into two_factor (id, secret, backup_codes, user_id, verified) values ('tf-c', 'segredo-cifrado', 'reserva-cifrada', 'antiga-c', true);
    insert into verification (id, identifier, value, expires_at) values ('v-c', 'trust-device-xyz', 'antiga-c', now() + interval '1 day');
    insert into rate_limit (id, key, count, last_request) values ('rl-1', '127.0.0.1/sign-in/email', 3, 0);
    insert into preferencia (usuario_id, concluiu_boas_vindas) values ('antiga-a', true), ('antiga-c', true);
    insert into categoria (id, usuario_id, nome, tipo, cor) values ('10000000-0000-4000-8000-000000000001', 'antiga-a', 'Salário', 'receita', 'verde');
    insert into conta (id, usuario_id, nome, tipo, cor) values ('11000000-0000-4000-8000-000000000001', 'antiga-a', 'Corrente', 'corrente', 'azul');
    insert into lancamento (usuario_id, conta_id, tipo, descricao, valor, data, efetivado, categoria_id) values
      ('antiga-a', '11000000-0000-4000-8000-000000000001', 'receita', 'Salário', 500000, '2026-11-05', true, '10000000-0000-4000-8000-000000000001');
  `);
  antes = await retrato();
  await migrate(drizzle({ client: cliente }), { migrationsFolder: MIGRACOES });
}, 60_000);

afterAll(async () => {
  await cliente.close();
  await rm(pastaAte0005, { recursive: true, force: true });
});

describe('0006 sobre um banco com contas antigas', () => {
  it('contas, ids, credenciais, sessões, 2FA, aparelhos confiáveis e dados financeiros continuam iguais', async () => {
    expect(await retrato()).toEqual(antes);
    expect(await consultar(`select id, email, username, display_username from "user" order by id`)).toEqual([
      { id: 'antiga-a', email: 'ana@exemplo.test', username: null, display_username: null },
      { id: 'antiga-b', email: 'bruno@exemplo.test', username: null, display_username: null },
      { id: 'antiga-c', email: 'clara@exemplo.test', username: null, display_username: null },
    ]);
  });

  it('o e-mail fica opcional e continua único; o nome de usuário é único; rate_limit sai e codigo_de_recuperacao nasce vazia', async () => {
    await consultar(`insert into "user" (id, name) values ('nova-1', 'x'), ('nova-2', 'y')`);
    await expect(consultar(`insert into "user" (id, name, email) values ('repetido', 'r', 'ana@exemplo.test')`)).rejects.toMatchObject({ code: '23505' });
    await consultar(`update "user" set username = 'nome.unico' where id = 'nova-1'`);
    await expect(consultar(`update "user" set username = 'nome.unico' where id = 'nova-2'`)).rejects.toMatchObject({ code: '23505' });
    expect(await consultar(`select to_regclass('public.rate_limit') as tabela`)).toEqual([{ tabela: null }]);
    expect(await consultar(`select count(*)::int n from codigo_de_recuperacao`)).toEqual([{ n: 0 }]);
  });
});
