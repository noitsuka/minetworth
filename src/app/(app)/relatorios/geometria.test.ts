import { describe, expect, it } from 'vitest';
import { caminhoDaBarra, ladoDoRotuloFinal, larguraDaColuna, segmentosDaColuna } from './geometria';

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

describe('rótulo do último valor da linha', () => {
  // Valor em % do topo do plano: 100 no topo, 0 na base.
  const topo = (valor: number) => 100 - valor;

  it('fica do lado oposto ao do último trecho', () => {
    expect(ladoDoRotuloFinal([20, 50], topo)).toBe('acima');
    expect(ladoDoRotuloFinal([80, 50], topo)).toBe('abaixo');
    expect(ladoDoRotuloFinal([50, 50], topo)).toBe('acima');
  });

  it('perto da borda, sem espaço do lado oposto, vai para a esquerda do ponto', () => {
    expect(ladoDoRotuloFinal([20, 90], topo)).toBe('esquerda');
    expect(ladoDoRotuloFinal([60, 10], topo)).toBe('esquerda');
    // Na horizontal, nada passa embaixo do ponto.
    expect(ladoDoRotuloFinal([90, 90], topo)).toBe('abaixo');
    expect(ladoDoRotuloFinal([90], topo)).toBe('abaixo');
  });

  it('perto da borda, com o trecho quase plano, fica do mesmo lado dele: à esquerda cobriria a linha', () => {
    expect(ladoDoRotuloFinal([88, 90], topo)).toBe('abaixo');
    expect(ladoDoRotuloFinal([12, 10], topo)).toBe('acima');
  });
});
