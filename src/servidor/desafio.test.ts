import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBancoDeTeste } from './banco/banco-de-teste';
import type { Banco } from './banco/transacao';
import { conferirDesafio } from './desafio';

// Chaves de teste publicadas pela Cloudflare (developers.cloudflare.com/turnstile/troubleshooting/testing).
const APROVA = '1x0000000000000000000000000000000AA';
const RECUSA = '2x0000000000000000000000000000000AA';
const JA_USADO = '3x0000000000000000000000000000000AA';
const TOKEN_DE_TESTE = 'XXXX.DUMMY.TOKEN.XXXX';
// Uma chave de produção fictícia: com ela valem a ação, o endereço e o uso único.
const DE_PRODUCAO = '0x4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const simulado = vi.hoisted(() => ({
  banco: undefined as unknown,
  segredo: undefined as string | undefined,
  /** Resposta do Siteverify para a chave de produção fictícia. */
  resposta: {} as Record<string, unknown>,
  foraDoAr: false,
  status: 200,
}));
vi.mock('./banco/cliente', () => ({ banco: () => simulado.banco }));
vi.mock('./ambiente', async (original) => ({
  ...(await original<typeof import('./ambiente')>()),
  ambiente: () => ({ TURNSTILE_SECRET_KEY: simulado.segredo, BETTER_AUTH_URL: 'https://minetworth.exemplo' }),
  segredoAtual: () => 'segredo-dos-testes-de-unidade-0123456789',
}));

/** O Siteverify, com o comportamento que a Cloudflare documenta para cada chave de teste. */
const siteverify = vi.fn(async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
  if (String(url) !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify') throw new Error(`Rede nos testes: ${String(url)}`);
  if (simulado.foraDoAr) throw new TypeError('fetch failed');
  if (simulado.status !== 200) return new Response('erro', { status: simulado.status });
  const corpo = init?.body as URLSearchParams;
  const [segredo, token] = [corpo.get('secret'), corpo.get('response')];
  if (segredo === APROVA) {
    return Response.json(token === TOKEN_DE_TESTE ? { success: true, hostname: 'example.com', 'error-codes': [] } : { success: false, 'error-codes': ['invalid-input-response'] });
  }
  if (segredo === RECUSA) return Response.json({ success: false, 'error-codes': ['invalid-input-response'] });
  if (segredo === JA_USADO) return Response.json({ success: false, 'error-codes': ['timeout-or-duplicate'] });
  return Response.json(simulado.resposta);
});

let encerrar: () => Promise<void>;
beforeAll(async () => {
  let banco: Banco;
  ({ banco, encerrar } = await criarBancoDeTeste());
  simulado.banco = banco;
  vi.stubGlobal('fetch', siteverify);
}, 60_000);
afterAll(async () => {
  vi.unstubAllGlobals();
  await encerrar();
});
beforeEach(() => {
  siteverify.mockClear();
  Object.assign(simulado, { segredo: APROVA, resposta: {}, foraDoAr: false, status: 200 });
});

const aprovadoEmProducao = (extra: Record<string, unknown> = {}) => ({
  success: true,
  hostname: 'minetworth.exemplo',
  action: 'entrar',
  'error-codes': [],
  ...extra,
});

describe('verificação contra robôs (Turnstile)', () => {
  it('chaves de teste: a que aprova aceita o token fictício; a que recusa e a de token já usado, não', async () => {
    expect(await conferirDesafio(TOKEN_DE_TESTE, 'entrar')).toBe(true);
    expect(await conferirDesafio('um-token-de-verdade', 'entrar')).toBe(false);
    simulado.segredo = RECUSA;
    expect(await conferirDesafio(TOKEN_DE_TESTE, 'entrar')).toBe(false);
    simulado.segredo = JA_USADO;
    expect(await conferirDesafio(TOKEN_DE_TESTE, 'criar-conta')).toBe(false);
  });

  it('sem token, com token grande demais ou com a verificação desligada, recusa sem consultar a Cloudflare', async () => {
    expect(await conferirDesafio(undefined, 'entrar')).toBe(false);
    expect(await conferirDesafio('', 'entrar')).toBe(false);
    expect(await conferirDesafio('x'.repeat(2049), 'entrar')).toBe(false);
    simulado.segredo = undefined;
    expect(await conferirDesafio(TOKEN_DE_TESTE, 'entrar')).toBe(false);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it('manda a chave secreta e o token, e não o IP do visitante', async () => {
    await conferirDesafio(TOKEN_DE_TESTE, 'entrar');
    const corpo = siteverify.mock.calls[0]![1]!.body as URLSearchParams;
    expect([...corpo.keys()].sort()).toEqual(['response', 'secret']);
  });

  it('Cloudflare fora do ar, com erro HTTP ou com a chave secreta errada: recusa e registra no log, sem o token', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    simulado.foraDoAr = true;
    expect(await conferirDesafio(TOKEN_DE_TESTE, 'entrar')).toBe(false);
    simulado.foraDoAr = false;
    simulado.status = 503;
    expect(await conferirDesafio(TOKEN_DE_TESTE, 'entrar')).toBe(false);
    simulado.status = 200;
    simulado.segredo = DE_PRODUCAO;
    simulado.resposta = { success: false, 'error-codes': ['invalid-input-secret'] };
    expect(await conferirDesafio('token-da-chave-errada', 'entrar')).toBe(false);
    expect(log.mock.calls.map(([texto]) => texto)).toEqual([
      '[desafio] TypeError: fetch failed',
      '[desafio] Error: Siteverify respondeu 503.',
      '[desafio] Error: Siteverify: invalid-input-secret.',
    ]);
    log.mockRestore();
  });

  describe('com a chave de produção', () => {
    beforeEach(() => {
      simulado.segredo = DE_PRODUCAO;
      simulado.resposta = aprovadoEmProducao();
    });

    it('aprova o token da ação e do endereço certos', async () => {
      expect(await conferirDesafio(crypto.randomUUID(), 'entrar')).toBe(true);
    });

    it('recusa o token de outra ação ou de outro endereço', async () => {
      simulado.resposta = aprovadoEmProducao({ action: 'criar-conta' });
      expect(await conferirDesafio(crypto.randomUUID(), 'entrar')).toBe(false);
      simulado.resposta = aprovadoEmProducao({ hostname: 'site-de-outra-pessoa.exemplo' });
      expect(await conferirDesafio(crypto.randomUUID(), 'entrar')).toBe(false);
    });

    it('recusa o token vencido ou já usado na Cloudflare', async () => {
      simulado.resposta = { success: false, 'error-codes': ['timeout-or-duplicate'] };
      expect(await conferirDesafio(crypto.randomUUID(), 'entrar')).toBe(false);
    });

    it('cada token vale uma vez, mesmo em pedidos simultâneos que a Cloudflare aprovaria todos', async () => {
      const token = crypto.randomUUID();
      const resultados = await Promise.all(Array.from({ length: 8 }, () => conferirDesafio(token, 'entrar')));
      expect(resultados.filter(Boolean)).toHaveLength(1);
      expect(siteverify).toHaveBeenCalledTimes(1);
      expect(await conferirDesafio(token, 'entrar')).toBe(false);
    });
  });
});
