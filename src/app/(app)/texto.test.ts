import { describe, expect, it } from 'vitest';
import { capitalizar, plural } from './texto';

describe('capitalizar', () => {
  it('só a primeira letra muda; texto vazio continua vazio', () => {
    expect(capitalizar('dezembro de 2026')).toBe('Dezembro de 2026');
    expect(capitalizar('')).toBe('');
  });
});

describe('plural', () => {
  it('singular só com 1; milhar com ponto', () => {
    expect(plural(1, 'dívida', 'dívidas')).toBe('1 dívida');
    expect(plural(0, 'dívida', 'dívidas')).toBe('0 dívidas');
    expect(plural(1200, 'transação', 'transações')).toBe('1.200 transações');
  });
});
