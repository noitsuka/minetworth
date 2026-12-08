import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aplicarTema } from './tema';

// Sem navegador: o <html> é só o dataset, e cada quadro roda os requestAnimationFrame pedidos no anterior.
let raiz: { dataset: Record<string, string> };
let pedidos: FrameRequestCallback[];
const passarQuadro = () => pedidos.splice(0).forEach((f) => f(0));

beforeEach(() => {
  raiz = { dataset: {} };
  pedidos = [];
  vi.stubGlobal('document', { documentElement: raiz });
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => pedidos.push(f));
});

afterEach(() => {
  // Termina os congelamentos pendentes: a contagem é do módulo e passaria para o teste seguinte.
  for (let i = 0; i < 4; i++) passarQuadro();
  vi.unstubAllGlobals();
});

describe('aplicarTema', () => {
  it('troca o tema já no toque e desliga as transições por dois quadros', () => {
    aplicarTema('escuro');
    expect(raiz.dataset).toEqual({ tema: 'escuro', trocandoTema: '' });
    passarQuadro();
    expect(raiz.dataset.trocandoTema).toBe('');
    passarQuadro();
    expect(raiz.dataset).toEqual({ tema: 'escuro' });
  });

  it('"Igual ao sistema" tira o atributo, e o CSS volta a seguir o sistema', () => {
    raiz.dataset.tema = 'escuro';
    aplicarTema('sistema');
    expect(raiz.dataset.tema).toBeUndefined();
    passarQuadro();
    passarQuadro();
    expect(raiz.dataset).toEqual({});
  });

  it('dois toques seguidos: as transições só voltam dois quadros depois do último', () => {
    aplicarTema('escuro');
    passarQuadro();
    aplicarTema('claro');
    passarQuadro();
    // O primeiro toque já teria religado as transições aqui, no meio da segunda troca.
    expect(raiz.dataset).toEqual({ tema: 'claro', trocandoTema: '' });
    passarQuadro();
    expect(raiz.dataset).toEqual({ tema: 'claro' });
  });
});
