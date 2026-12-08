import { PGlite } from '@electric-sql/pglite';
import { createOTP } from '@better-auth/utils/otp';
import { symmetricEncrypt } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { autenticacao } from '../autenticacao';
import { listarFaturas, pagarFatura } from '../casos-de-uso/cartoes';
import { categoriaPeloNome } from '../casos-de-uso/categorias';
import { criarCartao, criarConta } from '../casos-de-uso/contas';
import { criarDivida } from '../casos-de-uso/dividas';
import { registrarLancamento, registrarTransferencia } from '../casos-de-uso/lancamentos';
import { criarMeta, registrarMovimentoDeMeta } from '../casos-de-uso/metas';
import { garantirDadosIniciais } from '../casos-de-uso/novo-usuario';
import { definirOrcamento } from '../casos-de-uso/orcamentos';
import { criarRecorrencia } from '../casos-de-uso/recorrencias';
import { gerarHashDeSenha } from '../senha';
import { comoUsuario } from './banco-de-teste';
import * as esquema from './esquema';
import { type Banco, emTransacaoDoUsuario } from './transacao';

// Um banco como o de produção criado antes da 0006: contas de e-mail com dados financeiros em todas as tabelas
// do usuário. Aplicadas a 0006 e as seguintes, e depois a escolha do nome pelo Better Auth real, nenhuma linha
// financeira, credencial, sessão antiga ou 2FA pode mudar. (Em produção não haverá conta antiga: o banco de
// produção nasce depois da 0006. O teste cobre os bancos locais e a própria migração.)
const SEGREDO = 'segredo-dos-testes-de-unidade-0123456789';
const bd = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('VERIFICAR_SENHA_VAZADA', 'nao');
  return { atual: undefined as unknown };
});
vi.mock('./cliente', () => ({
  banco: () => bd.atual,
  comUsuario: (usuarioId: string, operacao: Parameters<typeof emTransacaoDoUsuario>[2]) => emTransacaoDoUsuario(bd.atual as Banco, usuarioId, operacao),
}));

const MIGRACOES = fileURLToPath(new URL('../../../drizzle', import.meta.url));
const SENHA = 'lampada verde no corredor';
const SEGREDO_TOTP = 'segredo-totp-da-conta-antiga-0123';
const HOJE = '2026-11-20';
const CONTAS = [
  { id: 'antiga-a', email: 'ana@exemplo.test', verificado: true, doisFatores: false },
  { id: 'antiga-b', email: 'bruno@exemplo.test', verificado: false, doisFatores: false },
  { id: 'antiga-c', email: 'clara@exemplo.test', verificado: true, doisFatores: true },
] as const;
/** Todas as tabelas com usuario_id antes da 0006, e a coluna de valor em centavos de cada uma (null: sem valor). */
const TABELAS_DO_USUARIO = {
  categoria: null,
  conta: 'limite',
  recorrencia: 'valor',
  divida: 'valor_original',
  lancamento: 'valor',
  meta: 'valor_alvo',
  movimento_de_meta: 'valor',
  orcamento: 'valor',
  preferencia: null,
} as const;

let cliente: PGlite;
let banco: Banco;
let pastaAte0005: string;
const consultar = async <T = Record<string, unknown>>(texto: string) => (await cliente.query<T>(texto)).rows;

/** Por usuário e por tabela: quantas linhas, a soma dos valores e o md5 de todas as colunas de todas as linhas. */
async function retratoFinanceiro() {
  const retrato: Record<string, unknown> = {};
  for (const [tabela, valor] of Object.entries(TABELAS_DO_USUARIO)) {
    retrato[tabela] = await consultar(
      `select usuario_id, count(*)::int linhas, ${valor ? `sum(${valor})::bigint::text` : 'null'} soma,
         md5(string_agg(x::text, '|' order by x::text)) conteudo
       from "${tabela}" x group by usuario_id order by usuario_id`,
    );
  }
  return retrato;
}

/** Tabelas de autenticação inteiras e, do "user", só as colunas de antes da 0006. */
async function retratoDaAutenticacao() {
  const retrato: Record<string, unknown> = {};
  for (const t of ['account', 'two_factor']) {
    [retrato[t]] = await consultar(`select count(*)::int n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h from "${t}" x`);
  }
  retrato.session = await consultar(`select id, token, user_id, expires_at from session order by id`);
  retrato.verification = await consultar(`select id, identifier, value from verification order by id`);
  retrato.user = await consultar(`select id, name, two_factor_enabled, created_at from "user" order by id`);
  return retrato;
}

/** Uma conta antiga usando o app: contas, cartão com compras parceladas e fatura paga, transferência, conta fixa, dívida, metas e orçamento. */
async function popular(usuarioId: string, fator: number) {
  const como = comoUsuario(banco, usuarioId);
  await emTransacaoDoUsuario(banco, usuarioId, (tx) => garantirDadosIniciais(tx, usuarioId));
  const salario = (await como(HOJE, (e) => categoriaPeloNome(e, 'Salário', 'receita')))!;
  const mercado = (await como(HOJE, (e) => categoriaPeloNome(e, 'Mercado', 'despesa')))!;
  const corrente = await como(HOJE, (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 150_000 * fator }));
  const reserva = await como(HOJE, (e) => criarConta(e, { nome: 'Reserva', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
  const cartao = await como(HOJE, (e) => criarCartao(e, { nome: 'Cartão', cor: 'ardosia', limite: 500_000, diaFechamento: 3, diaVencimento: 10 }));
  const lancar = (tipo: 'receita' | 'despesa', descricao: string, valor: number, data: string, contaId: string, categoriaId: string, parcelas = 1) =>
    como(HOJE, (e) =>
      registrarLancamento(e, {
        tipo,
        descricao,
        valor,
        data,
        contaId,
        categoriaId,
        efetivado: data <= HOJE,
        formaDePagamento: null,
        parcelas,
        fatura: null,
        observacoes: 'dado fictício',
        etiquetas: [],
      }),
    );
  await lancar('receita', 'Salário', 520_000 * fator, '2026-10-05', corrente, salario);
  await lancar('despesa', 'Mercado', 23_456 * fator, '2026-09-12', cartao, mercado);
  await lancar('despesa', 'Geladeira', 360_000, '2026-09-15', cartao, mercado, 10);
  await como(HOJE, (e) =>
    registrarTransferencia(e, { origemId: corrente, destinoId: reserva, valor: 50_000, data: '2026-10-06', descricao: 'Guardar', efetivado: true, fatura: null }),
  );
  for (const f of await como(HOJE, (e) => listarFaturas(e, cartao))) {
    if (f.vencimento < HOJE && f.saldo > 0) await como(HOJE, (e) => pagarFatura(e, { cartaoId: cartao, fatura: f.fatura, contaId: corrente, valor: f.saldo, data: f.vencimento }));
  }
  await como(HOJE, (e) =>
    criarRecorrencia(e, {
      tipo: 'despesa',
      descricao: 'Aluguel',
      valor: 165_000,
      contaId: corrente,
      categoriaId: mercado,
      formaDePagamento: 'boleto',
      frequencia: 'mensal',
      inicio: '2026-09-10',
      fim: null,
      observacoes: null,
      primeiraJaEfetivada: true,
    }),
  );
  await como(HOJE, (e) =>
    criarDivida(e, {
      credor: 'Banco do empréstimo',
      descricao: 'Empréstimo pessoal',
      valorOriginal: 933_600,
      pagoAntesDoCadastro: 389_000,
      encargos: '1,9% a.m.',
      cronograma: { quantidade: 14, valorDaParcela: 38_900, primeiroVencimento: '2026-12-20', contaId: corrente },
    }),
  );
  const metaId = await como(HOJE, (e) => criarMeta(e, { nome: 'Reserva de emergência', valorAlvo: 2_000_000, dataAlvo: null, cor: 'jade' }));
  await como(HOJE, (e) => registrarMovimentoDeMeta(e, metaId, { valor: 50_000, data: '2026-10-06' }));
  await como(HOJE, (e) => definirOrcamento(e, { categoriaId: mercado, mes: '2026-11', valor: 140_000, somenteEsteMes: false }));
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
  banco = drizzle({ client: cliente, schema: esquema, casing: 'snake_case' }) as unknown as Banco;
  bd.atual = banco;
  await migrate(banco as never, { migrationsFolder: pastaAte0005 });

  const hash = await gerarHashDeSenha(SENHA);
  for (const c of CONTAS) {
    await cliente.query(`insert into "user" (id, name, email, email_verified, two_factor_enabled) values ($1, $2, $3, $4, $5)`, [
      c.id,
      c.id.toUpperCase(),
      c.email,
      c.verificado,
      c.doisFatores,
    ]);
    await cliente.query(`insert into account (id, account_id, provider_id, user_id, password) values ($1, $2, 'credential', $2, $3)`, [`acc-${c.id}`, c.id, hash]);
  }
  // 2FA gravado como o plugin twoFactor grava: segredo e códigos de reserva cifrados com o segredo do Better Auth.
  await cliente.query(`insert into two_factor (id, secret, backup_codes, user_id, verified) values ('tf-c', $1, $2, 'antiga-c', true)`, [
    await symmetricEncrypt({ key: SEGREDO, data: SEGREDO_TOTP }),
    await symmetricEncrypt({ key: SEGREDO, data: JSON.stringify(['AAAAA-BBBBB', 'CCCCC-DDDDD']) }),
  ]);
  await cliente.exec(`
    insert into session (id, expires_at, token, created_at, updated_at, user_id) values
      ('s-a', now() + interval '10 days', 'token-a', now(), now(), 'antiga-a'),
      ('s-c', now() + interval '10 days', 'token-c', now(), now(), 'antiga-c');
    insert into verification (id, identifier, value, expires_at) values ('v-c', 'trust-device-xyz', 'antiga-c', now() + interval '1 day');
    insert into rate_limit (id, key, count, last_request) values ('rl-1', '127.0.0.1/sign-in/email', 3, 0);
  `);
  await popular('antiga-a', 1);
  await popular('antiga-c', 3);
  // A conta de e-mail nunca confirmado nunca entrou: só tem o que o cadastro antigo criava.
  await emTransacaoDoUsuario(banco, 'antiga-b', (tx) => garantirDadosIniciais(tx, 'antiga-b'));
}, 120_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await cliente.close();
  await rm(pastaAte0005, { recursive: true, force: true });
});

describe('0006 e seguintes sobre um banco com contas antigas', () => {
  let financeiroAntes: Record<string, unknown>;
  let autenticacaoAntes: Record<string, unknown>;

  it('o banco antigo tem dados de todas as tabelas do usuário para as contas que usavam o app', async () => {
    financeiroAntes = await retratoFinanceiro();
    autenticacaoAntes = await retratoDaAutenticacao();
    for (const tabela of Object.keys(TABELAS_DO_USUARIO)) {
      const porUsuario = financeiroAntes[tabela] as { usuario_id: string; linhas: number }[];
      expect(porUsuario.map((l) => l.usuario_id), tabela).toEqual(expect.arrayContaining(['antiga-a', 'antiga-c']));
      for (const l of porUsuario) expect(l.linhas, tabela).toBeGreaterThan(0);
    }
    // Compras no cartão, parcelas, pagamento de fatura e lançamentos da conta fixa e da dívida.
    const [lancamentos] = await consultar<{ n: number }>(`select count(*)::int n from lancamento where usuario_id = 'antiga-a'`);
    expect(lancamentos!.n).toBeGreaterThan(15);
  });

  it('as migrações não mudam contagem, soma nem conteúdo de nenhuma tabela, por usuário', async () => {
    await migrate(banco as never, { migrationsFolder: MIGRACOES });
    expect(await retratoFinanceiro()).toEqual(financeiroAntes);
    expect(await retratoDaAutenticacao()).toEqual(autenticacaoAntes);
    expect(await consultar(`select id, email, username, display_username, versao_dos_termos, termos_aceitos_em from "user" order by id`)).toEqual(
      CONTAS.map((c) => ({ id: c.id, email: c.email, username: null, display_username: null, versao_dos_termos: null, termos_aceitos_em: null })),
    );
  });

  it('o e-mail fica opcional e único; o nome de usuário é único; rate_limit sai e codigo_de_recuperacao nasce vazia', async () => {
    await expect(consultar(`insert into "user" (id, name, email) values ('repetido', 'r', 'ana@exemplo.test')`)).rejects.toMatchObject({ code: '23505' });
    expect(await consultar(`select to_regclass('public.rate_limit') as tabela`)).toEqual([{ tabela: null }]);
    expect(await consultar(`select count(*)::int n from codigo_de_recuperacao`)).toEqual([{ n: 0 }]);
  });

  it('cada conta antiga entra com e-mail e senha (e o 2FA, se tiver), escolhe o nome, e nada além de nome, e-mail e códigos muda', async () => {
    const api = autenticacao().api;
    const sessaoDe = (cabecalhos: Headers) => cabecalhos.get('set-cookie')?.match(/minetworth\.(session_token|two_factor)=[^;]+/)?.[0] ?? '';

    for (const c of CONTAS) {
      const entrada = await api.signInEmail({ body: { email: c.email, password: SENHA }, returnHeaders: true });
      let cookie = sessaoDe(entrada.headers);
      if (c.doisFatores) {
        expect(entrada.response).toMatchObject({ twoFactorRedirect: true });
        const codigo = await createOTP(SEGREDO_TOTP, { digits: 6, period: 30 }).totp();
        cookie = sessaoDe((await api.verifyTOTP({ body: { code: codigo }, headers: new Headers({ cookie }), returnHeaders: true })).headers);
      }
      const { codigos } = await api.escolherNomeDeUsuario({ body: { nomeDeUsuario: `nome.${c.id.slice(-1)}` }, headers: new Headers({ cookie }) });
      expect(codigos).toHaveLength(10);
    }

    expect(await retratoFinanceiro()).toEqual(financeiroAntes);
    const depois = await retratoDaAutenticacao();
    expect(depois.account).toEqual(autenticacaoAntes.account);
    expect(depois.two_factor).toEqual(autenticacaoAntes.two_factor);
    expect(depois.user).toEqual(autenticacaoAntes.user);
    // As sessões e o aparelho confiável de antes continuam; as entradas de agora acrescentaram sessões.
    expect(depois.session).toEqual(expect.arrayContaining(autenticacaoAntes.session as unknown[]));
    expect(depois.verification).toEqual(expect.arrayContaining(autenticacaoAntes.verification as unknown[]));
    expect(await consultar(`select id, email, username from "user" order by id`)).toEqual(CONTAS.map((c) => ({ id: c.id, email: null, username: `nome.${c.id.slice(-1)}` })));
    expect(await consultar(`select usuario_id, count(*)::int n from codigo_de_recuperacao group by usuario_id order by usuario_id`)).toEqual(
      CONTAS.map((c) => ({ usuario_id: c.id, n: 10 })),
    );

    // Daqui em diante, entram pelo nome com a mesma senha; a conta com 2FA continua pedindo o código.
    expect(await api.signInUsername({ body: { username: 'nome.a', password: SENHA } })).toMatchObject({ user: { id: 'antiga-a' } });
    expect(await api.signInUsername({ body: { username: 'nome.c', password: SENHA } })).toMatchObject({ twoFactorRedirect: true });
    const [conta] = await banco.select({ doisFatores: esquema.user.twoFactorEnabled }).from(esquema.user).where(eq(esquema.user.id, 'antiga-c'));
    expect(conta!.doisFatores).toBe(true);
  }, 60_000);
});
