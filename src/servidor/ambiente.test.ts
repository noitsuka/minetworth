import { afterEach, describe, expect, it, vi } from 'vitest';
import { lerAmbiente } from './ambiente';

const BASE = {
  DATABASE_URL: 'postgres://postgres@127.0.0.1:5433/postgres',
  BETTER_AUTH_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres',
  BETTER_AUTH_URL: 'http://localhost:3100',
};

const PRODUCAO = {
  ...BASE,
  NODE_ENV: 'production',
  BETTER_AUTH_URL: 'https://minetworth.com.br',
  RESPONSAVEL_PELOS_DADOS: 'Pessoa Responsável',
  EMAIL_DE_PRIVACIDADE: 'privacidade@exemplo.invalid',
  // Formato das chaves do Turnstile, com valores fictícios.
  TURNSTILE_SITE_KEY: '0x4AAAAAAAAAAAAAAAAAAAAA',
  TURNSTILE_SECRET_KEY: '0x4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
};

// As chaves de teste publicadas pela Cloudflare: a do site que aprova sempre e a secreta que aprova sempre.
const TESTE = { TURNSTILE_SITE_KEY: '1x00000000000000000000AA', TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' };

const erroDe = (variaveis: Record<string, string | undefined>) => {
  try {
    lerAmbiente(variaveis);
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
};

describe('variáveis de ambiente', () => {
  it('obrigatória vazia, como no .env.exemplo, diz em português o que fazer', () => {
    const erro = erroDe({ DATABASE_URL: '', BETTER_AUTH_SECRET: '', BETTER_AUTH_URL: '' });
    expect(erro).toMatch(/BETTER_AUTH_SECRET: .*\.env\.exemplo/);
    expect(erro).toMatch(/DATABASE_URL: .*postgres:\/\//);
    expect(erro).toMatch(/BETTER_AUTH_URL: .*http/);
    expect(erro).not.toMatch(/Invalid/);
  });

  it('segredo curto é recusado', () => {
    expect(erroDe({ ...BASE, BETTER_AUTH_SECRET: 'curto' })).toMatch(/pelo menos 32 caracteres/);
  });

  it('na rotação, todo segredo de BETTER_AUTH_SECRETS precisa de 32 caracteres e da versão, também em produção', () => {
    const longo = BASE.BETTER_AUTH_SECRET;
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_SECRETS: `2:curto,1:${longo}` })).toMatch(/^Configuração inválida:\nBETTER_AUTH_SECRETS: .*pelo menos 32 caracteres/);
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_SECRETS: `2:${longo}-novo,1:curto` })).toMatch(/BETTER_AUTH_SECRETS/);
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_SECRETS: `${longo}-novo` })).toMatch(/BETTER_AUTH_SECRETS/);
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_SECRETS: `2:${longo}-novo, 1:${longo}` })).toBeNull();
  });

  it('aceita a configuração de produção completa, sem nenhuma variável de e-mail', () => {
    expect(erroDe(PRODUCAO)).toBeNull();
  });

  it('em produção exige https, salvo no próprio computador', () => {
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'http://minetworth.com.br' })).toMatch(/BETTER_AUTH_URL precisa começar com https/);
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'http://127.0.0.1:3200' })).toBeNull();
  });

  it('publicada, exige o responsável pelos dados e o contato de privacidade que a política mostra', () => {
    const erro = erroDe({ ...PRODUCAO, RESPONSAVEL_PELOS_DADOS: '', EMAIL_DE_PRIVACIDADE: '' });
    expect(erro).toMatch(/RESPONSAVEL_PELOS_DADOS: .*obrigatória em produção/);
    expect(erro).toMatch(/EMAIL_DE_PRIVACIDADE: .*obrigatória em produção/);
    expect(erroDe({ ...PRODUCAO, RESPONSAVEL_PELOS_DADOS: '   ' })).toMatch(/RESPONSAVEL_PELOS_DADOS/);
    expect(erroDe({ ...PRODUCAO, EMAIL_DE_PRIVACIDADE: 'sem arroba' })).toMatch(/EMAIL_DE_PRIVACIDADE precisa ser um endereço/);
  });

  it('aceita o ambiente do E2E: next start em produção com http://localhost e as chaves de teste do Turnstile', () => {
    expect(erroDe({ ...BASE, NODE_ENV: 'production', BETTER_AUTH_URL: 'http://localhost:3200' })).toBeNull();
    expect(erroDe({ ...BASE, ...TESTE, NODE_ENV: 'production', BETTER_AUTH_URL: 'http://localhost:3200' })).toBeNull();
  });

  it('publicada, exige as chaves do Turnstile, e não as de teste, que aprovam qualquer um', () => {
    const erro = erroDe({ ...PRODUCAO, TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '' });
    expect(erro).toMatch(/TURNSTILE_SITE_KEY: .*obrigatória em produção/);
    expect(erro).toMatch(/TURNSTILE_SECRET_KEY: .*obrigatória em produção/);
    expect(erroDe({ ...PRODUCAO, ...TESTE })).toMatch(/não pode ser uma chave de teste/);
    expect(erroDe({ ...PRODUCAO, TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AA' })).toMatch(/TURNSTILE_SECRET_KEY: .*chave de teste/);
  });

  it('as chaves do Turnstile vão juntas; sem nenhuma, fora de produção, a verificação fica desligada', () => {
    expect(erroDe({ ...BASE, TURNSTILE_SITE_KEY: TESTE.TURNSTILE_SITE_KEY })).toMatch(/TURNSTILE_SECRET_KEY: .*as duas ou nenhuma/);
    expect(erroDe({ ...BASE, ...TESTE })).toBeNull();
    expect(erroDe(BASE)).toBeNull();
  });

  it('URL inválida vira mensagem de configuração, não exceção do validador', () => {
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'nada' })).toMatch(/^Configuração inválida:\nBETTER_AUTH_URL/);
  });
});

describe('segredo em uso', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const segredoCom = async (variaveis: Record<string, string>) => {
    for (const [nome, valor] of Object.entries({ ...BASE, ...variaveis })) vi.stubEnv(nome, valor);
    vi.resetModules();
    return (await import('./ambiente')).segredoAtual();
  };

  it('sem rotação, é o BETTER_AUTH_SECRET', async () => {
    expect(await segredoCom({})).toBe(BASE.BETTER_AUTH_SECRET);
  });

  it('com BETTER_AUTH_SECRETS ("versão:segredo,…"), é o primeiro da lista, como no Better Auth', async () => {
    expect(await segredoCom({ BETTER_AUTH_SECRETS: `2:segredo-novo-com-mais-de-32-caracteres-aqui, 1:${BASE.BETTER_AUTH_SECRET}` })).toBe(
      'segredo-novo-com-mais-de-32-caracteres-aqui',
    );
  });
});

