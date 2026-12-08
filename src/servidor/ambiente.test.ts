import { describe, expect, it } from 'vitest';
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
  RESEND_API_KEY: 're_chave_de_teste',
  EMAIL_REMETENTE: 'MiNetworth <nao-responda@avisos.minetworth.com.br>',
};

const erroDe = (variaveis: Record<string, string | undefined>) => {
  try {
    lerAmbiente(variaveis);
    return null;
  } catch (erro) {
    return (erro as Error).message;
  }
};

describe('variáveis de ambiente', () => {
  it('linha vazia copiada do .env.exemplo conta como ausente', () => {
    const env = lerAmbiente({ ...BASE, RESEND_API_KEY: '', EMAIL_REMETENTE: '' });
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.EMAIL_REMETENTE).toBe('MiNetworth <nao-responda@minetworth.localhost>');
  });

  it('obrigatória vazia, como no .env.exemplo, diz em português o que fazer', () => {
    const erro = erroDe({ DATABASE_URL: '', BETTER_AUTH_SECRET: '', BETTER_AUTH_URL: '' });
    expect(erro).toMatch(/BETTER_AUTH_SECRET: .*\.env\.exemplo/);
    expect(erro).toMatch(/DATABASE_URL: .*postgres:\/\//);
    expect(erro).toMatch(/BETTER_AUTH_URL: .*http/);
    expect(erro).not.toMatch(/Invalid/);
  });

  it('em desenvolvimento aceita a chave com o remetente de teste da Resend', () => {
    expect(erroDe({ ...BASE, RESEND_API_KEY: 're_x', EMAIL_REMETENTE: 'MiNetworth <onboarding@resend.dev>' })).toBeNull();
  });

  it('aceita a configuração de produção completa', () => {
    expect(lerAmbiente(PRODUCAO).EMAIL_REMETENTE).toBe(PRODUCAO.EMAIL_REMETENTE);
    expect(erroDe({ ...PRODUCAO, EMAIL_REMETENTE: 'avisos@minetworth.com.br' })).toBeNull();
  });

  it('em produção exige a chave da Resend', () => {
    expect(erroDe({ ...PRODUCAO, RESEND_API_KEY: '' })).toMatch(/RESEND_API_KEY é obrigatória em produção/);
  });

  it('com a chave em produção, exige remetente explícito', () => {
    expect(erroDe({ ...PRODUCAO, EMAIL_REMETENTE: undefined })).toMatch(/defina EMAIL_REMETENTE/);
    expect(erroDe({ ...PRODUCAO, EMAIL_REMETENTE: 'MiNetworth sem endereço' })).toMatch(/defina EMAIL_REMETENTE/);
  });

  it.each([
    'MiNetworth <nao-responda@minetworth.localhost>',
    'MiNetworth <nao-responda@app.test>',
    'nao-responda@algo.invalid',
    'nao-responda@loja.example',
    'nao-responda@example.com',
    'MiNetworth <onboarding@resend.dev>',
    'MiNetworth <nao-responda@minetworth.vercel.app>',
    'MiNetworth <nao-responda@seu-dominio.com.br>',
    'MiNetworth <nao-responda@AVISOS.Resend.Dev>',
  ])('recusa em produção o remetente %s', (remetente) => {
    expect(erroDe({ ...PRODUCAO, EMAIL_REMETENTE: remetente })).toMatch(/EMAIL_REMETENTE: A Resend não entrega/);
  });

  it('não confunde domínio que só contém as palavras reservadas', () => {
    expect(erroDe({ ...PRODUCAO, EMAIL_REMETENTE: 'avisos@contest.com.br' })).toBeNull();
    expect(erroDe({ ...PRODUCAO, EMAIL_REMETENTE: 'avisos@vercel.app.minetworth.com.br' })).toBeNull();
  });

  it('em produção exige https, salvo no próprio computador', () => {
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'http://minetworth.com.br' })).toMatch(/BETTER_AUTH_URL precisa começar com https/);
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'http://127.0.0.1:3200' })).toBeNull();
  });

  it('aceita o ambiente do E2E: next start em produção, http://localhost e e-mail em arquivo', () => {
    expect(
      erroDe({ ...BASE, NODE_ENV: 'production', BETTER_AUTH_URL: 'http://localhost:3200', EMAIL_EM_ARQUIVO_SO_PARA_TESTES: 'sim' }),
    ).toBeNull();
  });

  it('URL inválida vira mensagem de configuração, não exceção do validador', () => {
    expect(erroDe({ ...PRODUCAO, BETTER_AUTH_URL: 'nada' })).toMatch(/^Configuração inválida:\nBETTER_AUTH_URL/);
  });
});
