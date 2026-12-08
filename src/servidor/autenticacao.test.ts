import { APIError } from 'better-auth/api';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acompanharEnvio,
  ativacaoDoDoisFatoresNoPrazo,
  autenticacao,
  encerrarAtivacaoDoDoisFatores,
  registrarAtivacaoDoDoisFatores,
} from './autenticacao';
import { criarBancoDeTeste } from './banco/banco-de-teste';
import { user, verification } from './banco/esquema';
import type { Banco } from './banco/transacao';

// A configuração real do Better Auth (autenticacao.ts) contra um PGlite com as migrações, com o
// fetch da Resend simulado. Cobre o que a tela de cadastro afirma e os links de redefinição.
const bd = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('RESEND_API_KEY', 're_chave_falsa');
  vi.stubEnv('EMAIL_REMETENTE', 'MiNetworth <nao-responda@avisos.exemplo.com.br>');
  vi.stubEnv('VERIFICAR_SENHA_VAZADA', 'nao');
  return { atual: undefined as unknown };
});
vi.mock('./banco/cliente', async () => {
  const { emTransacaoDoUsuario } = await import('./banco/transacao');
  return {
    banco: () => bd.atual,
    comUsuario: (usuarioId: string, operacao: Parameters<typeof emTransacaoDoUsuario>[2]) => emTransacaoDoUsuario(bd.atual as Banco, usuarioId, operacao),
  };
});

let banco: Banco;
let encerrar: () => Promise<void>;
let n = 0;
const endereco = () => `conta-${Date.now()}-${n++}@exemplo.test`;
const SENHA = 'lampada verde no corredor';

let fetchSimulado: ReturnType<typeof vi.fn>;
const aceitar = () => new Response(JSON.stringify({ id: 'id-da-resend' }), { status: 200 });
const recusar = () => new Response(JSON.stringify({ name: 'validation_error', message: 'x' }), { status: 403 });
const enviados = () => fetchSimulado.mock.calls.map(([, pedido]) => JSON.parse((pedido as RequestInit).body as string) as { subject: string; text: string });

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  bd.atual = banco;
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await encerrar();
});
beforeEach(async () => {
  await banco.execute(sql`delete from limite_de_taxa`);
  fetchSimulado = vi.fn(async () => aceitar());
  vi.stubGlobal('fetch', fetchSimulado);
  for (const nivel of ['info', 'warn', 'error'] as const) vi.spyOn(console, nivel).mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const cadastrar = (email: string) =>
  acompanharEnvio(() => autenticacao().api.signUpEmail({ body: { name: 'Pessoa', email, password: SENHA, callbackURL: '/entrar' } }));

describe('cadastro com o resultado do envio', () => {
  it('conta nova e e-mail já cadastrado devolvem o resultado do próprio envio', async () => {
    const email = endereco();
    expect(await cadastrar(email)).toBe('aceito');
    expect(await cadastrar(email)).toBe('aceito');
    expect(enviados().map((e) => e.subject)).toEqual(['Confirme seu e-mail na MiNetworth', 'Tentativa de cadastro com o seu e-mail']);
  });

  it('recusa do provedor chega à ação nos dois caminhos, com o mesmo resultado', async () => {
    fetchSimulado.mockImplementation(async () => recusar());
    const email = endereco();
    expect(await cadastrar(email)).toBe('recusado');
    expect(await cadastrar(email)).toBe('recusado');
  });

  it('teto do destinatário: conta nova e já cadastrada chegam ao mesmo "descartado"', async () => {
    const nova = endereco();
    const antiga = endereco();
    await cadastrar(antiga);
    await banco.execute(sql`delete from limite_de_taxa`);
    // Seis tentativas em cada endereço: a primeira do novo cria a conta, as outras avisam o dono.
    const resultados = { nova: [] as unknown[], antiga: [] as unknown[] };
    for (let i = 0; i < 6; i++) {
      resultados.nova.push(await cadastrar(nova));
      resultados.antiga.push(await cadastrar(antiga));
    }
    expect(resultados.nova).toEqual(['aceito', 'aceito', 'aceito', 'aceito', 'aceito', 'descartado']);
    expect(resultados.antiga).toEqual(resultados.nova);
  }, 30_000); // 13 cadastros, cada um com um scrypt de ~0,3 s

  it('reenvio pela API, sem sessão, devolve o resultado só para conta não confirmada', async () => {
    const email = endereco();
    await cadastrar(email);
    const reenviar = (para: string) => acompanharEnvio(() => autenticacao().api.sendVerificationEmail({ body: { email: para, callbackURL: '/entrar' } }));
    expect(await reenviar(email)).toBe('aceito');
    expect(await reenviar(endereco())).toBeNull();
    await banco.update(user).set({ emailVerified: true }).where(eq(user.email, email));
    expect(await reenviar(email)).toBeNull();
  });

  it('sem o contexto da ação, o envio continua e nada vaza para a próxima chamada', async () => {
    await autenticacao().api.signUpEmail({ body: { name: 'Pessoa', email: endereco(), password: SENHA } });
    await vi.waitFor(() => expect(fetchSimulado).toHaveBeenCalledTimes(1));
    expect(await acompanharEnvio(async () => {})).toBeNull();
  });
});

describe('links de redefinição de senha', () => {
  async function pedirLink(email: string, quantos: number) {
    await autenticacao().api.requestPasswordReset({ body: { email, redirectTo: '/redefinir-senha' } });
    // O pedido de nova senha manda o e-mail em segundo plano.
    await vi.waitFor(() => expect(enviados().filter((e) => e.subject.startsWith('Redefinição'))).toHaveLength(quantos));
    return enviados().at(-1)!.text.match(/reset-password\/([^?\s]+)/)![1]!;
  }
  const redefinir = (token: string, senha: string) => autenticacao().api.resetPassword({ body: { token, newPassword: senha } });

  it('trocar a senha por um link invalida os outros, e o token fica no banco com hash', async () => {
    const email = endereco();
    await cadastrar(email);
    const primeiro = await pedirLink(email, 1);
    const segundo = await pedirLink(email, 2);

    const identificadores = (await banco.select({ identifier: verification.identifier }).from(verification)).map((v) => v.identifier);
    expect(identificadores.some((i) => i.includes(primeiro) || i.includes(segundo))).toBe(false);

    await redefinir(segundo, 'janela azul sobre a ponte');
    const erro = await redefinir(primeiro, 'outra frase qualquer longa').catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(APIError);
    expect((erro as APIError).body?.code).toBe('INVALID_TOKEN');
  });

  it('um link gravado antes do hash, em texto puro, ainda vale', async () => {
    const email = endereco();
    await cadastrar(email);
    const [conta] = await banco.select({ id: user.id }).from(user).where(eq(user.email, email));
    await banco.insert(verification).values({
      id: crypto.randomUUID(),
      identifier: 'reset-password:token-antigo-em-texto-puro',
      value: conta!.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    await expect(redefinir('token-antigo-em-texto-puro', 'janela azul sobre a ponte')).resolves.toEqual({ status: true });
  });
});

describe('ativação pendente do 2FA', () => {
  async function novoUsuario() {
    const email = endereco();
    await cadastrar(email);
    const [conta] = await banco.select({ id: user.id }).from(user).where(eq(user.email, email));
    return conta!.id;
  }

  it('vale por 10 minutos depois de gerada', async () => {
    const usuarioId = await novoUsuario();
    expect(await ativacaoDoDoisFatoresNoPrazo(usuarioId)).toBe(false);
    await registrarAtivacaoDoDoisFatores(usuarioId);
    expect(await ativacaoDoDoisFatoresNoPrazo(usuarioId)).toBe(true);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 9 * 60 * 1000);
    expect(await ativacaoDoDoisFatoresNoPrazo(usuarioId)).toBe(true);
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    expect(await ativacaoDoDoisFatoresNoPrazo(usuarioId)).toBe(false);
  });

  it('gerar de novo renova o prazo, e confirmar encerra a marca', async () => {
    const usuarioId = await novoUsuario();
    await registrarAtivacaoDoDoisFatores(usuarioId);
    await registrarAtivacaoDoDoisFatores(usuarioId);
    const linhas = await banco.select().from(verification).where(eq(verification.identifier, `2fa-pendente:${usuarioId}`));
    expect(linhas).toHaveLength(1);
    await encerrarAtivacaoDoDoisFatores(usuarioId);
    expect(await ativacaoDoDoisFatoresNoPrazo(usuarioId)).toBe(false);
  });

  it('a marca de um usuário não vale para outro', async () => {
    const ana = await novoUsuario();
    const bruno = await novoUsuario();
    await registrarAtivacaoDoDoisFatores(ana);
    expect(await ativacaoDoDoisFatoresNoPrazo(bruno)).toBe(false);
  });
});
