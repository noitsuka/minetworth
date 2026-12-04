import { describe, expect, it } from 'vitest';
import { zCodigoDoAutenticador, zValorComSinalInformado } from './validacao';

describe('código do app autenticador', () => {
  it('aceita 6 números, com espaços em volta', () => {
    expect(zCodigoDoAutenticador.safeParse('123456').success).toBe(true);
    expect(zCodigoDoAutenticador.safeParse(' 004213 ').data).toBe('004213');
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
