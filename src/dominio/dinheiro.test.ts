import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  VALOR_MAXIMO,
  distribuirParcelas,
  formatarPercentual,
  formatarValor,
  formatarValorParaCampo,
  lerValor,
} from './dinheiro';

describe('lerValor', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['1234,5', 123450],
    ['0,99', 99],
    [',5', 50],
    ['R$ 10', 1000],
    ['R$ 1.000,00', 100000],
    ['10.50', 1050],
    ['1.500', 150000],
    ['12.345.678,90', 1234567890],
    ['-12,30', -1230],
    ['0', 0],
  ])('lê "%s" como %i centavos', (texto, esperado) => {
    expect(lerValor(texto)).toBe(esperado);
  });

  it.each(['', 'R$', 'abc', '1,234,56', '12,345', '1.23.4', '1,2,3', '10.5.0', '1e5', '--3', '12.3456'])(
    'recusa "%s"',
    (texto) => {
      expect(lerValor(texto)).toBeNull();
    },
  );

  it('recusa valores acima do máximo', () => {
    expect(lerValor('999.999.999,99')).toBe(VALOR_MAXIMO);
    expect(lerValor('1.000.000.000,00')).toBeNull();
    expect(lerValor('99999999999999999999')).toBeNull();
  });

  it('lê de volta o que formata', () => {
    fc.assert(
      fc.property(fc.integer({ min: -VALOR_MAXIMO, max: VALOR_MAXIMO }), (centavos) => {
        expect(lerValor(formatarValor(centavos))).toBe(centavos);
        expect(lerValor(formatarValorParaCampo(centavos))).toBe(centavos);
      }),
    );
  });
});

describe('formatação', () => {
  it('formata em reais sem erro de ponto flutuante', () => {
    expect(formatarValor(123456)).toBe('R$ 1.234,56');
    expect(formatarValor(-1)).toBe('-R$ 0,01');
    expect(formatarValor(29)).toBe('R$ 0,29');
    expect(formatarValor(VALOR_MAXIMO)).toBe('R$ 999.999.999,99');
  });

  it('formata percentuais em português', () => {
    expect(formatarPercentual(0.234)).toBe('23%');
    expect(formatarPercentual(0.2345, 1)).toBe('23,5%');
  });
});

describe('distribuirParcelas', () => {
  it('coloca a sobra na primeira parcela', () => {
    expect(distribuirParcelas(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(distribuirParcelas(1001, 3)).toEqual([335, 333, 333]);
    expect(distribuirParcelas(500, 1)).toEqual([500]);
    expect(distribuirParcelas(2, 3)).toEqual([2, 0, 0]);
  });

  it('as parcelas somam exatamente o total e diferem no máximo pela sobra', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: VALOR_MAXIMO }), fc.integer({ min: 1, max: 480 }), (total, quantidade) => {
        const parcelas = distribuirParcelas(total, quantidade);
        expect(parcelas).toHaveLength(quantidade);
        expect(parcelas.reduce((a, b) => a + b, 0)).toBe(total);
        const [primeira = 0, ...demais] = parcelas;
        expect(demais.every((p) => p === demais[0])).toBe(true);
        expect(primeira - (demais[0] ?? primeira)).toBeLessThan(quantidade);
      }),
    );
  });

  it('recusa entradas inválidas', () => {
    expect(() => distribuirParcelas(100, 0)).toThrow(RangeError);
    expect(() => distribuirParcelas(-1, 2)).toThrow(RangeError);
    expect(() => distribuirParcelas(10.5, 2)).toThrow(RangeError);
  });
});
