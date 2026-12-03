import { describe, expect, it } from 'vitest';
import { caminhoDaBarra, larguraDaColuna, segmentosDaColuna } from './geometria';

// Zero no y 100, uma unidade por centavo.
const y = (valor: number) => 100 - valor;

describe('colunas', () => {
  it('agrupadas ficam lado a lado, com vão, e valor zero não desenha', () => {
    expect(segmentosDaColuna([50, 0, 30], false, y)).toEqual([
      { serie: 0, x: 0, base: 100, ponta: 50, arredondado: true },
      { serie: 2, x: 44, base: 100, ponta: 70, arredondado: true },
    ]);
    expect(larguraDaColuna(3, false)).toBe(64);
  });

  it('empilhadas têm vão entre segmentos e só a ponta de fora arredondada', () => {
    expect(segmentosDaColuna([50, 30], true, y)).toEqual([
      { serie: 0, x: 0, base: 100, ponta: 51, arredondado: false },
      { serie: 1, x: 0, base: 49, ponta: 20, arredondado: true },
    ]);
  });

  it('negativos descem do zero, também na pilha', () => {
    expect(segmentosDaColuna([40, -10], true, y)).toEqual([
      { serie: 0, x: 0, base: 100, ponta: 60, arredondado: true },
      { serie: 1, x: 0, base: 100, ponta: 110, arredondado: true },
    ]);
  });

  it('a barra tem base reta e cantos arredondados na ponta', () => {
    expect(caminhoDaBarra({ serie: 0, x: 0, base: 100, ponta: 50, arredondado: true })).toBe('M0,100V54Q0,50 4,50H16Q20,50 20,54V100Z');
    expect(caminhoDaBarra({ serie: 0, x: 0, base: 100, ponta: 102, arredondado: true })).toBe('M0,100V100Q0,102 2,102H18Q20,102 20,100V100Z');
  });
});
