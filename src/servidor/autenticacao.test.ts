import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ativacaoDoDoisFatoresNoPrazo,
  autenticacao,
  encerrarAtivacaoDoDoisFatores,
  registrarAtivacaoDoDoisFatores,
  rotularUriDoAutenticador,
} from './autenticacao';
import { criarBancoDeTeste } from './banco/banco-de-teste';
import { user, verification } from './banco/esquema';
import type { Banco } from './banco/transacao';

// A configuração real do Better Auth (autenticacao.ts) contra um PGlite com as migrações.
const bd = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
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
const SENHA = 'lampada verde no corredor';

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  bd.atual = banco;
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await encerrar();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function novoUsuario() {
  const nome = `conta${Date.now().toString(36)}${n++}`;
  await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: SENHA } });
  const [conta] = await banco.select({ id: user.id }).from(user).where(eq(user.username, nome));
  return conta!.id;
}

describe('configuração', () => {
  it('ninguém cadastra por e-mail, nem chamando a API do Better Auth direto', async () => {
    const erro = await autenticacao()
      .api.signUpEmail({ body: { name: 'Pessoa', email: 'alguem@exemplo.test', password: SENHA } })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(APIError);
    expect((erro as APIError).body?.code).toBe('EMAIL_PASSWORD_SIGN_UP_DISABLED');
    expect(await banco.select().from(user).where(eq(user.email, 'alguem@exemplo.test'))).toHaveLength(0);
  });

  it('ninguém entra por e-mail, nem com um endereço gravado na conta e a senha certa', async () => {
    // O Better Auth registra a chamada recusada no log.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const id = await novoUsuario();
    await banco.update(user).set({ email: `${id}@exemplo.test` }).where(eq(user.id, id));
    const erro = await autenticacao()
      .api.signInEmail({ body: { email: `${id}@exemplo.test`, password: SENHA } })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(APIError);
    expect((erro as APIError).body?.code).toBe('EMAIL_PASSWORD_DISABLED');
  });
});

describe('rótulo do app autenticador', () => {
  it('troca o e-mail (vazio na MiNetworth) pelo nome de usuário e mantém segredo e parâmetros', () => {
    const doBetterAuth = 'otpauth://totp/MiNetworth:null?secret=JBSWY3DPEHPK3PXP&issuer=MiNetworth&digits=6&period=30';
    const rotulado = rotularUriDoAutenticador(doBetterAuth, 'marina.souza');
    expect(rotulado).toBe('otpauth://totp/MiNetworth:marina.souza?secret=JBSWY3DPEHPK3PXP&issuer=MiNetworth&digits=6&period=30');
    expect(new URL(rotulado).searchParams.get('secret')).toBe(new URL(doBetterAuth).searchParams.get('secret'));
  });
});

describe('ativação pendente do 2FA', () => {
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
