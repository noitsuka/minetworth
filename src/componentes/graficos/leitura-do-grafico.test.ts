import { describe, expect, it } from 'vitest';
import { aCaminhoDaCaixa, fecharDeFora } from './leitura-do-grafico';

// WCAG 1.4.13: a caixa que o mouse abre fecha com Esc de qualquer foco e não troca de ponto nem some no caminho até ela.

describe('caminho do ponteiro até a caixa', () => {
  const plano = { top: 100, bottom: 280, left: 0, right: 600 };

  it('ao lado do cursor: o vão entre o ponto e a caixa conta, na altura dela; abaixo dela, o ponteiro volta a ler os pontos', () => {
    const direita = { top: 100, bottom: 220, left: 312, right: 472 };
    expect(aCaminhoDaCaixa({ x: 306, y: 150 }, plano, direita, 300)).toBe(true);
    expect(aCaminhoDaCaixa({ x: 400, y: 200 }, plano, direita, 300)).toBe(true);
    expect(aCaminhoDaCaixa({ x: 306, y: 250 }, plano, direita, 300)).toBe(false);
    expect(aCaminhoDaCaixa({ x: 294, y: 150 }, plano, direita, 300)).toBe(false);
    const esquerda = { top: 100, bottom: 220, left: 128, right: 288 };
    expect(aCaminhoDaCaixa({ x: 294, y: 150 }, plano, esquerda, 300)).toBe(true);
    expect(aCaminhoDaCaixa({ x: 306, y: 150 }, plano, esquerda, 300)).toBe(false);
  });

  it('acima do plano, no contêiner estreito: o vão de 8 px até a caixa conta, e o plano continua lendo os pontos', () => {
    const acima = { top: 0, bottom: 92, left: 0, right: 600 };
    expect(aCaminhoDaCaixa({ x: 40, y: 96 }, plano, acima, 300)).toBe(true);
    expect(aCaminhoDaCaixa({ x: 40, y: 50 }, plano, acima, 300)).toBe(true);
    expect(aCaminhoDaCaixa({ x: 40, y: 150 }, plano, acima, 300)).toBe(false);
    expect(aCaminhoDaCaixa({ x: 620, y: 96 }, plano, acima, 300)).toBe(false);
  });

  it('abaixo do eixo do tempo, sem lugar acima: os meses e o vão até a caixa contam', () => {
    const abaixo = { top: 316, bottom: 400, left: 0, right: 600 };
    expect(aCaminhoDaCaixa({ x: 40, y: 300 }, plano, abaixo, 300)).toBe(true);
    expect(aCaminhoDaCaixa({ x: 40, y: 270 }, plano, abaixo, 300)).toBe(false);
    expect(aCaminhoDaCaixa({ x: 40, y: 420 }, plano, abaixo, 300)).toBe(false);
  });
});

describe('fechar a caixa de fora do gráfico', () => {
  const evento = (tipo: string, campos: object) => Object.assign(new Event(tipo), campos);

  it('Esc fecha com o foco em qualquer lugar; outra tecla, não', () => {
    const pagina = new EventTarget();
    let fechou = 0;
    const parar = fecharDeFora(pagina, () => fechou++, () => false);
    pagina.dispatchEvent(evento('keydown', { key: 'Enter' }));
    expect(fechou).toBe(0);
    pagina.dispatchEvent(evento('keydown', { key: 'Escape' }));
    expect(fechou).toBe(1);
    parar();
    pagina.dispatchEvent(evento('keydown', { key: 'Escape' }));
    expect(fechou).toBe(1);
  });

  it('o mouse fecha ao sair do gráfico sem ir até a caixa; o toque e a caneta ficam com o toque fora', () => {
    const pagina = new EventTarget();
    let fechou = 0;
    let fica = true;
    fecharDeFora(pagina, () => fechou++, () => fica);
    pagina.dispatchEvent(evento('pointermove', { pointerType: 'mouse' }));
    expect(fechou).toBe(0);
    fica = false;
    pagina.dispatchEvent(evento('pointermove', { pointerType: 'touch' }));
    expect(fechou).toBe(0);
    pagina.dispatchEvent(evento('pointermove', { pointerType: 'mouse' }));
    expect(fechou).toBe(1);
  });
});
