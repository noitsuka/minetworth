import { describe, expect, it } from 'vitest';
import { zCodigoDeVerificacao, zCodigoDoAutenticador, zValorComSinalInformado } from './validacao';

describe('código do app autenticador', () => {
  it('aceita 6 números, com espaços em volta', () => {
    expect(zCodigoDoAutenticador.safeParse('123456').success).toBe(true);
    expect(zCodigoDoAutenticador.safeParse(' 004213 ').data).toBe('004213');
  });

  it('aceita o código colado com espaço no meio, como o app mostra', () => {
    expect(zCodigoDoAutenticador.safeParse('123 456').data).toBe('123456');
    expect(zCodigoDoAutenticador.safeParse(' 12 34 56 ').data).toBe('123456');
    expect(zCodigoDeVerificacao.safeParse('123 456').data).toBe('123456');
  });

  it('na entrada, mantém o hífen do código de recuperação', () => {
    expect(zCodigoDeVerificacao.safeParse(' AbCdE-fGhIj ').data).toBe('AbCdE-fGhIj');
    expect(zCodigoDeVerificacao.safeParse('123-456').success).toBe(false);
    expect(zCodigoDeVerificacao.safeParse('AbCdE fGhIj').success).toBe(false);
  });

  it('recusa o que não são exatamente 6 números', () => {
    for (const codigo of ['12345', '1234567', 'abcdef', 'dddddd', '12 456', '']) {
      expect(zCodigoDoAutenticador.safeParse(codigo).success, codigo).toBe(false);
    }
  });
});

describe('valor com sinal informado', () => {
  it('aceita negativo e zero digitado, mas recusa o campo vazio', () => {
    expect(zValorComSinalInformado.safeParse('-80,00').data).toBe(-8000);
    expect(zValorComSinalInformado.safeParse('0,00').data).toBe(0);
    expect(zValorComSinalInformado.safeParse('').success).toBe(false);
  });
});
