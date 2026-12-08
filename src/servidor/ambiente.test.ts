import { describe, expect, it } from 'vitest';
import { lerAmbiente } from './ambiente';

const BASE = {
  DATABASE_URL: 'postgres://postgres@127.0.0.1:5433/postgres',
  BETTER_AUTH_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres',
  BETTER_AUTH_URL: 'http://localhost:3100',
};

const PRODUCAO = { ...BASE, NODE_ENV: 'production', BETTER_AUTH_URL: 'https://minetworth.com.br' };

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

  it('aceita a configuração de produção completa, sem nenhuma variável de e-mail', () => {
    expect(erroDe(PRODUCAO)).toBeNull();
  });

  it('em produção exige https, salvo no próprio computador', () => {
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'http://minetworth.com.br' })).toMatch(/BETTER_AUTH_URL precisa começar com https/);
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'http://127.0.0.1:3200' })).toBeNull();
  });

  it('aceita o ambiente do E2E: next start em produção com http://localhost', () => {
    expect(erroDe({ ...BASE, NODE_ENV: 'production', BETTER_AUTH_URL: 'http://localhost:3200' })).toBeNull();
  });

  it('URL inválida vira mensagem de configuração, não exceção do validador', () => {
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'nada' })).toMatch(/^Configuração inválida:\nBETTER_AUTH_URL/);
  });
});
