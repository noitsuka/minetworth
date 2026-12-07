import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contornoAcimaDoZero, estiloDoSegmento, ladoDoRotuloFinal, larguraDaColuna, segmentosDaColuna } from './geometria';

// Zero a 50% da base, um ponto por centavo.
const altura = (valor: number) => 50 + valor;

describe('colunas', () => {
  it('agrupadas ficam lado a lado, e valor zero não desenha', () => {
    expect(segmentosDaColuna([30, 0, -10], false, altura)).toEqual([
      { serie: 0, de: 50, ate: 80, recuoDe: 0, recuoAte: 0, ponta: 'cima' },
      { serie: 2, de: 40, ate: 50, recuoDe: 0, recuoAte: 0, ponta: 'baixo' },
    ]);
    expect(larguraDaColuna(3, false)).toBe(100);
    expect(larguraDaColuna(3, true)).toBe(32);
  });

  it('empilhadas têm o vão entre segmentos e só a ponta de fora arredondada', () => {
    expect(segmentosDaColuna([20, 10], true, altura)).toEqual([
      { serie: 0, de: 50, ate: 70, recuoDe: 0, recuoAte: 1, ponta: null },
      { serie: 1, de: 70, ate: 80, recuoDe: 1, recuoAte: 0, ponta: 'cima' },
    ]);
  });

  it('negativos descem do zero, também na pilha', () => {
    expect(segmentosDaColuna([20, -10, -5], true, altura)).toEqual([
      { serie: 0, de: 50, ate: 70, recuoDe: 0, recuoAte: 0, ponta: 'cima' },
      { serie: 1, de: 40, ate: 50, recuoDe: 1, recuoAte: 0, ponta: null },
      { serie: 2, de: 35, ate: 40, recuoDe: 0, recuoAte: 1, ponta: 'baixo' },
    ]);
  });

  it('o estilo junta a posição em % com o vão em px, e a ponta de fora guarda 2 px', () => {
    expect(estiloDoSegmento({ serie: 0, de: 50, ate: 70, recuoDe: 0, recuoAte: 1, ponta: null })).toEqual({
      bottom: 'calc(50% + 0px)',
      height: 'max(0px, calc(20% - 1px))',
    });
    expect(estiloDoSegmento({ serie: 1, de: 70, ate: 70.01, recuoDe: 1, recuoAte: 0, ponta: 'cima' }).height).toBe('max(2px, calc(0.01% - 1px))');
  });

  it('negativo minúsculo fica preso no zero e cresce para baixo, agrupado e na pilha', () => {
    // Domínio de −R$ 1.000 a R$ 4.000 em centavos: o zero fica a 20% da base.
    const emPorcento = (v: number) => ((v + 100000) / 500000) * 100;
    for (const [valores, empilhado] of [
      [[500000, -50], false],
      [[280000, 40000, -50], true],
    ] as const) {
      const negativo = segmentosDaColuna([...valores], empilhado, emPorcento).find((s) => s.ponta === 'baixo')!;
      // Lado de cima no zero (80% a partir do topo), e o mínimo de 2 px vai para baixo dele.
      expect(estiloDoSegmento(negativo)).toEqual({ top: 'calc(80% + 0px)', height: 'max(2px, calc(0.01% - 0px))' });
    }
    // Na pilha, abaixo de outro negativo, prende embaixo do vão dele.
    const pilha = segmentosDaColuna([100, -20000, -50], true, emPorcento);
    expect(estiloDoSegmento(pilha.find((s) => s.ponta === 'baixo')!).top).toBe('calc(84% + 1px)');
  });

  it('nenhum segmento sai do plano nem tem tamanho negativo', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -1000, max: 1000 }), { minLength: 1, maxLength: 8 }), fc.boolean(), (valores, empilhado) => {
        // Domínio que cobre a soma dos positivos e a dos negativos, como o do gráfico.
        const baixo = Math.min(0, valores.filter((v) => v < 0).reduce((a, b) => a + b, 0), ...valores);
        const alto = Math.max(1, valores.filter((v) => v > 0).reduce((a, b) => a + b, 0), ...valores);
        const emPorcento = (v: number) => ((v - baixo) / (alto - baixo)) * 100;
        for (const s of segmentosDaColuna(valores, empilhado, emPorcento)) {
          expect(s.de).toBeGreaterThanOrEqual(0);
          expect(s.ate).toBeLessThanOrEqual(100);
          expect(s.ate).toBeGreaterThan(s.de);
        }
      }),
    );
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

describe('área sob a linha', () => {
  it('para no zero: o trecho que cruza ganha o ponto do cruzamento, e o que fica abaixo encosta no zero', () => {
    expect(contornoAcimaDoZero([100, -300, -100, 300])).toEqual([
      { i: 0, valor: 100 },
      { i: 0.25, valor: 0 },
      { i: 1, valor: 0 },
      { i: 2, valor: 0 },
      { i: 2.25, valor: 0 },
      { i: 3, valor: 300 },
    ]);
    // Tudo acima: a linha inteira; tocar o zero não é cruzar.
    expect(contornoAcimaDoZero([0, 50, 0])).toEqual([
      { i: 0, valor: 0 },
      { i: 1, valor: 50 },
      { i: 2, valor: 0 },
    ]);
  });
});
