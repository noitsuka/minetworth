import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { coresDasFaturas, estiloDoSegmento, resultadoCurto, segmentosDaColuna } from './geometria';

// Zero a 50% da base, um ponto por centavo.
const altura = (valor: number) => 50 + valor;

describe('colunas', () => {
  it('uma coluna por mês: positivos sobem do zero, negativos descem, e valor zero não desenha', () => {
    // Receitas e despesas espelhadas: a mesma coluna, uma ponta de cada lado do zero e o vão entre os dois.
    expect(segmentosDaColuna([30, 0, -10], altura)).toEqual([
      { serie: 0, de: 50, ate: 80, recuoDe: 1, recuoAte: 0, ponta: 'cima' },
      { serie: 2, de: 40, ate: 50, recuoDe: 0, recuoAte: 1, ponta: 'baixo' },
    ]);
    // Um lado só: a coluna encosta no zero.
    expect(segmentosDaColuna([30, 0], altura)[0]!.recuoDe).toBe(0);
  });

  it('empilhadas têm o vão entre segmentos e só a ponta de fora arredondada', () => {
    expect(segmentosDaColuna([20, 10], altura)).toEqual([
      { serie: 0, de: 50, ate: 70, recuoDe: 0, recuoAte: 1, ponta: null },
      { serie: 1, de: 70, ate: 80, recuoDe: 1, recuoAte: 0, ponta: 'cima' },
    ]);
  });

  it('negativos descem do zero, também na pilha', () => {
    expect(segmentosDaColuna([20, -10, -5], altura)).toEqual([
      { serie: 0, de: 50, ate: 70, recuoDe: 1, recuoAte: 0, ponta: 'cima' },
      { serie: 1, de: 40, ate: 50, recuoDe: 1, recuoAte: 1, ponta: null },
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

  it('negativo minúsculo fica preso no zero e cresce para baixo, sozinho e na pilha', () => {
    // Domínio de −R$ 1.000 a R$ 4.000 em centavos: o zero fica a 20% da base.
    const emPorcento = (v: number) => ((v + 100000) / 500000) * 100;
    for (const valores of [
      [500000, -50],
      [280000, 40000, -50],
    ]) {
      const negativo = segmentosDaColuna(valores, emPorcento).find((s) => s.ponta === 'baixo')!;
      // Lado de cima no zero (80% a partir do topo) mais metade do vão, e o mínimo de 2 px vai para baixo dele.
      expect(estiloDoSegmento(negativo)).toEqual({ top: 'calc(80% + 1px)', height: 'max(2px, calc(0.01% - 1px))' });
    }
    // Na pilha, abaixo de outro negativo, prende embaixo do vão dele.
    const pilha = segmentosDaColuna([100, -20000, -50], emPorcento);
    expect(estiloDoSegmento(pilha.find((s) => s.ponta === 'baixo')!).top).toBe('calc(84% + 1px)');
  });

  it('R$ 0,01 ao lado de R$ 1 bilhão: a ponta de fora ainda tem 2 px', () => {
    const emPorcento = (v: number) => (v / 100_000_000_000) * 100;
    const [grande, minusculo] = segmentosDaColuna([100_000_000_000 - 1, 1], emPorcento);
    expect(grande!.ponta).toBeNull();
    expect(estiloDoSegmento(minusculo!).height).toMatch(/^max\(2px,/);
  });

  it('nenhum segmento sai do plano nem tem tamanho negativo', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -1000, max: 1000 }), { minLength: 1, maxLength: 8 }), (valores) => {
        // Domínio que cobre a soma dos positivos e a dos negativos, como o do gráfico.
        const baixo = Math.min(0, valores.filter((v) => v < 0).reduce((a, b) => a + b, 0));
        const alto = Math.max(1, valores.filter((v) => v > 0).reduce((a, b) => a + b, 0));
        const emPorcento = (v: number) => ((v - baixo) / (alto - baixo)) * 100;
        for (const s of segmentosDaColuna(valores, emPorcento)) {
          expect(s.de).toBeGreaterThanOrEqual(0);
          expect(s.ate).toBeLessThanOrEqual(100);
          expect(s.ate).toBeGreaterThan(s.de);
        }
      }),
    );
  });
});

describe('linha de resultado', () => {
  it('reais inteiros, com o "+" só quando pedido e o menos tipográfico', () => {
    expect(resultadoCurto(514000, 'sempre')).toBe('+5.140');
    expect(resultadoCurto(45_660, 'sempre')).toBe('+457');
    expect(resultadoCurto(-45_640, 'sempre')).toBe('−456');
    expect(resultadoCurto(1_744_000, 'negativo')).toBe('17.440');
    expect(resultadoCurto(-1_744_000, 'negativo')).toBe('−17.440');
  });

  it('o que arredonda para zero fica "0", sem sinal', () => {
    expect(resultadoCurto(49, 'sempre')).toBe('0');
    expect(resultadoCurto(-49, 'negativo')).toBe('0');
    expect(resultadoCurto(0, 'sempre')).toBe('0');
  });

  it('valores altos ficam curtos, sem perder a ordem de grandeza', () => {
    expect(resultadoCurto(9_870_000_000, 'negativo').replace(/\s/g, ' ')).toBe('98,7 mi');
    expect(resultadoCurto(-9_870_000_000, 'sempre').replace(/\s/g, ' ')).toBe('−98,7 mi');
  });

  it('com os valores ocultos, só o sinal', () => {
    expect(resultadoCurto(514000, 'sempre', true)).toBe('+••••');
    expect(resultadoCurto(-514000, 'sempre', true)).toBe('−••••');
    expect(resultadoCurto(514000, 'negativo', true)).toBe('••••');
    expect(resultadoCurto(20, 'sempre', true)).toBe('••••');
  });
});

describe('cores das faturas', () => {
  it('até três cartões de cores diferentes: a cor de cada um', () => {
    expect(coresDasFaturas(['jade', 'terracota'])).toEqual(['var(--cat-jade)', 'var(--cat-terracota)']);
  });

  it('cores repetidas ou mais de três cartões: neutros da rampa, do mais forte ao mais fraco', () => {
    const repetidas = coresDasFaturas(['jade', 'jade']);
    expect(repetidas).toEqual(['color-mix(in oklab, var(--ordinal-1) 100%, var(--ordinal-3))', 'color-mix(in oklab, var(--ordinal-1) 0%, var(--ordinal-3))']);
    const doze = coresDasFaturas(Array.from({ length: 12 }, (_, i) => `cor-${i}`));
    expect(doze.every((c) => c.startsWith('color-mix(in oklab, var(--ordinal-1)'))).toBe(true);
    expect(new Set(doze).size).toBe(12);
  });

  it('um cartão só: a cor dele', () => {
    expect(coresDasFaturas(['ardosia'])).toEqual(['var(--cat-ardosia)']);
  });
});
