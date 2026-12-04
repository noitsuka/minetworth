import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { marcasDoEixo, rotuloCompacto } from './escala';

describe('marcasDoEixo', () => {
  it('escolhe passos redondos e inclui o zero', () => {
    expect(marcasDoEixo(234000, 519000)).toEqual({ inicio: 0, fim: 600000, marcas: [0, 200000, 400000, 600000] });
  });

  it('desce abaixo de zero quando o saldo fica negativo', () => {
    const { inicio, marcas } = marcasDoEixo(-70000, 430000);
    expect(inicio).toBeLessThan(0);
    expect(marcas).toContain(0);
  });

  it('o domínio sempre cobre os dados', () => {
    fc.assert(
      fc.property(fc.integer({ min: -10_000_000, max: 10_000_000 }), fc.integer({ min: 0, max: 10_000_000 }), (a, b) => {
        const [minimo, maximo] = a < b ? [a, b] : [b, a];
        const { inicio, fim, marcas } = marcasDoEixo(minimo, maximo);
        expect(inicio).toBeLessThanOrEqual(Math.min(minimo, 0));
        expect(fim).toBeGreaterThanOrEqual(maximo);
        expect(marcas.length).toBeLessThanOrEqual(12);
      }),
    );
  });
});

describe('rotuloCompacto', () => {
  it('abrevia em português', () => {
    expect(rotuloCompacto(120000)).toMatch(/R\$\s?1,2\s?mil/);
    expect(rotuloCompacto(0)).toMatch(/R\$\s?0/);
  });

  it('usa o sinal de menos tipográfico, como as outras cifras', () => {
    expect(rotuloCompacto(-500000)).toMatch(/^−R\$\s?5\s?mil$/);
  });
});
