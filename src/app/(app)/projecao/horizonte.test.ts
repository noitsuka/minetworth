import { describe, expect, it } from 'vitest';
import { adicionarDias, adicionarMeses } from '@/dominio/datas';
import { fimDoHorizonte, lerHorizonte } from './horizonte';

describe('fimDoHorizonte', () => {
  it('termina no fim do último mês do período, contando o mês atual', () => {
    expect(fimDoHorizonte('2026-12-03', 1)).toBe('2026-12-31');
    expect(fimDoHorizonte('2026-12-03', 3)).toBe('2027-02-28');
    expect(fimDoHorizonte('2026-12-03', 12)).toBe('2027-11-30');
  });

  it('12 meses nunca passam dos 12 meses em que as contas fixas já foram geradas', () => {
    const fora: string[] = [];
    for (let hoje = '2027-01-01'; hoje <= '2028-12-31'; hoje = adicionarDias(hoje, 1)) {
      if (fimDoHorizonte(hoje, 12) > adicionarMeses(hoje, 12)) fora.push(hoje);
    }
    expect(fora).toEqual([]);
  });
});

describe('lerHorizonte', () => {
  it('aceita só os períodos oferecidos; o resto vira fim do mês', () => {
    expect(lerHorizonte('6').meses).toBe(6);
    expect(lerHorizonte(undefined).meses).toBe(1);
    expect(lerHorizonte('7').meses).toBe(1);
    expect(lerHorizonte(['3', '6']).meses).toBe(1);
  });
});
