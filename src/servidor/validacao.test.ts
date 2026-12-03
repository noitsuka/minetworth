import { describe, expect, it } from 'vitest';
import { zCodigoDoAutenticador } from './validacao';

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
