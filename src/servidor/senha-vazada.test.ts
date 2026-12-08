import { createHash } from 'node:crypto';
import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { autenticacao } from './autenticacao';
import { criarBancoDeTeste } from './banco/banco-de-teste';
import { codigoDeRecuperacao, user } from './banco/esquema';
import type { Banco } from './banco/transacao';

// O haveIBeenPwned ligado, com a API do Have I Been Pwned simulada: o plugin confere a senha no hash
// só nos caminhos que a configuração lista, e os do cadastro e da recuperação por código são novos.
const bd = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('VERIFICAR_SENHA_VAZADA', '');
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
const novoNome = () => `vazada${Date.now().toString(36)}${n++}`;
const BOA = 'lampada verde no corredor';
const VAZADA = 'senha vazada de exemplo 123';
const sha1 = (texto: string) => createHash('sha1').update(texto).digest('hex').toUpperCase();
const consultas: string[] = [];

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  bd.atual = banco;
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await encerrar();
});
beforeEach(() => {
  consultas.length = 0;
  // A API responde os sufixos do prefixo pedido; só a senha VAZADA aparece na lista.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (endereco: string | URL) => {
      const url = String(endereco);
      consultas.push(url);
      const prefixo = url.split('/range/')[1]!;
      const corpo = sha1(VAZADA).startsWith(prefixo) ? `${sha1(VAZADA).slice(5)}:42\r\n0000000000000000000000000000000000A:1` : '0000000000000000000000000000000000A:1';
      return new Response(corpo, { status: 200 });
    }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

const codigoDoErro = (erro: unknown) => (erro instanceof APIError ? erro.body?.code : erro);

describe('senha vazada no cadastro e na recuperação por código', () => {
  it('o cadastro recusa a senha vazada sem criar a conta e aceita a outra; só os 5 primeiros caracteres do hash saem', async () => {
    const nome = novoNome();
    const erro = await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: VAZADA } }).catch((e: unknown) => e);
    expect(codigoDoErro(erro)).toBe('PASSWORD_COMPROMISED');
    expect(await banco.select().from(user).where(eq(user.username, nome))).toHaveLength(0);
    expect(consultas).toEqual([`https://api.pwnedpasswords.com/range/${sha1(VAZADA).slice(0, 5)}`]);

    await expect(autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: BOA } })).resolves.toMatchObject({ codigos: expect.any(Array) });
  });

  it('a redefinição recusa a senha vazada antes de gastar o código', async () => {
    const nome = novoNome();
    const { codigos } = await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: BOA } });
    const erro = await autenticacao()
      .api.redefinirSenhaComCodigo({ body: { nomeDeUsuario: nome, codigo: codigos[0]!, senha: VAZADA } })
      .catch((e: unknown) => e);
    expect(codigoDoErro(erro)).toBe('PASSWORD_COMPROMISED');
    const [conta] = await banco.select({ id: user.id }).from(user).where(eq(user.username, nome));
    const usados = (await banco.select().from(codigoDeRecuperacao).where(eq(codigoDeRecuperacao.usuarioId, conta!.id))).filter((c) => c.usadoEm);
    expect(usados).toHaveLength(0);
  });

  it('entrar não consulta o serviço: a senha só é conferida onde ela é escolhida', async () => {
    const nome = novoNome();
    await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: BOA } });
    consultas.length = 0;
    await autenticacao().api.signInUsername({ body: { username: nome, password: BOA } });
    await autenticacao().api.signInUsername({ body: { username: novoNome(), password: BOA } }).catch(() => {});
    expect(consultas).toEqual([]);
  });
});
