import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { marcasDoEixo, rotulosDoEixo } from './escala';

describe('marcasDoEixo', () => {
  it('escolhe passos redondos e inclui o zero', () => {
    expect(marcasDoEixo(234000, 519000)).toEqual({ inicio: 0, fim: 600000, marcas: [0, 200000, 400000, 600000] });
  });

  it('desce abaixo de zero quando o saldo fica negativo', () => {
    const { inicio, marcas } = marcasDoEixo(-70000, 430000);
    expect(inicio).toBeLessThan(0);
    expect(marcas).toContain(0);
  });

  it('com tudo negativo, o zero fica no topo: a barra nunca começa fora do plano', () => {
    const { fim, marcas } = marcasDoEixo(-500000, -100000);
    expect(fim).toBe(0);
    expect(marcas.at(-1)).toBe(0);
  });

  it('tudo zero: eixo até R$ 100, sem marcas de centavos', () => {
    expect(marcasDoEixo(0, 0).marcas).toEqual([0, 2500, 5000, 7500, 10000]);
    // Um centavo já dá a ordem de grandeza: continua em centavos.
    expect(marcasDoEixo(0, 85).marcas).toEqual([0, 25, 50, 75, 100]);
  });

  it('o domínio sempre cobre os dados e o zero', () => {
    fc.assert(
      fc.property(fc.integer({ min: -10_000_000_000, max: 10_000_000_000 }), fc.integer({ min: -10_000_000_000, max: 10_000_000_000 }), (a, b) => {
        const [minimo, maximo] = a < b ? [a, b] : [b, a];
        const { inicio, fim, marcas } = marcasDoEixo(minimo, maximo);
        expect(inicio).toBeLessThanOrEqual(Math.min(minimo, 0));
        expect(fim).toBeGreaterThanOrEqual(Math.max(maximo, 0));
        expect(marcas).toContain(0);
        expect(marcas.length).toBeLessThanOrEqual(12);
        expect(marcas.every(Number.isFinite)).toBe(true);
      }),
    );
  });
});

describe('rotulosDoEixo', () => {
  const limpar = (rotulos: string[]) => rotulos.map((r) => r.replace(/\s/g, ' '));

  it('abrevia sem repetir a unidade, que vai só na marca do topo', () => {
    expect(limpar(rotulosDoEixo([0, 250000, 500000, 750000, 1000000]))).toEqual(['0', '2,5 mil', '5 mil', '7,5 mil', 'R$ 10 mil']);
  });

  it('mantém as duas casas de 1,25 mi', () => {
    expect(limpar(rotulosDoEixo([0, 25000000, 50000000, 75000000, 100000000, 125000000])).at(-2)).toBe('1 mi');
    expect(limpar(rotulosDoEixo([100000000, 125000000]))).toEqual(['1 mi', 'R$ 1,25 mi']);
  });

  it('abaixo de R$ 1 por marca, duas casas: 0,25 não vira 0,3', () => {
    expect(limpar(rotulosDoEixo([0, 25, 50, 75, 100]))).toEqual(['0,00', '0,25', '0,50', '0,75', 'R$ 1,00']);
  });

  it('usa o sinal de menos tipográfico, como as outras cifras', () => {
    expect(limpar(rotulosDoEixo([-500000, 0, 500000]))).toEqual(['−5 mil', '0', 'R$ 5 mil']);
  });
});
