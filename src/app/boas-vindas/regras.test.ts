import { describe, expect, it } from 'vitest';
import { inicioDaContaFixa, inicioDaRenda, serieRepetida } from './regras';

describe('inicioDaRenda', () => {
  it('sem a caixa marcada, começa neste mês, mesmo com o dia já passado (fica pendente)', () => {
    expect(inicioDaRenda('2026-12-03', 5, false)).toBe('2026-12-05');
    expect(inicioDaRenda('2026-12-15', 5, false)).toBe('2026-12-05');
  });

  it('com a caixa marcada, o salário deste mês já está no saldo e a série começa no mês seguinte', () => {
    expect(inicioDaRenda('2026-12-15', 5, true)).toBe('2027-01-05');
    // O dia ainda não chegou, mas o dinheiro já entrou (salário adiantado).
    expect(inicioDaRenda('2026-12-03', 5, true)).toBe('2027-01-05');
    expect(inicioDaRenda('2026-12-05', 5, true)).toBe('2027-01-05');
  });

  it('dia 31 vira o último dia do mês curto', () => {
    expect(inicioDaRenda('2027-01-31', 31, true)).toBe('2027-02-28');
  });
});

describe('inicioDaContaFixa', () => {
  it('dia ainda por vir neste mês: começa neste mês', () => {
    expect(inicioDaContaFixa('2026-12-03', 10)).toBe('2026-12-10');
  });

  it('vence hoje: começa hoje, ainda pendente', () => {
    expect(inicioDaContaFixa('2026-12-10', 10)).toBe('2026-12-10');
  });

  it('dia já passado: a conta deste mês já saiu do saldo informado, então começa no mês seguinte', () => {
    expect(inicioDaContaFixa('2026-12-15', 5)).toBe('2027-01-05');
    expect(inicioDaContaFixa('2027-01-31', 30)).toBe('2027-02-28');
  });
});

describe('serieRepetida', () => {
  const aluguel = { tipo: 'despesa' as const, descricao: 'Aluguel', valor: 165_000, inicio: '2026-12-10', frequencia: 'mensal' as const, conta: { id: 'c1' } };
  const nova = { tipo: 'despesa' as const, descricao: 'Aluguel', valor: 165_000, diaPreferido: 10, contaId: 'c1' };

  it('mesma descrição, valor, dia e conta é repetida; sem dia preferido, vale o dia do início', () => {
    expect(serieRepetida([aluguel], nova)).toBe(true);
  });

  it('compara o dia da série, não o dia do início: o salário do dia 31 reenviado depois da virada do mês', () => {
    // Começou num mês curto: o início diz 30, a série é do dia 31.
    const salario = { ...aluguel, tipo: 'receita' as const, descricao: 'Salário', inicio: '2027-04-30', diaPreferido: 31 };
    expect(serieRepetida([salario], { ...nova, tipo: 'receita', descricao: 'Salário', diaPreferido: 31 })).toBe(true);
    expect(serieRepetida([salario], { ...nova, tipo: 'receita', descricao: 'Salário', diaPreferido: 30 })).toBe(false);
  });

  it('qualquer diferença cria outra série', () => {
    expect(serieRepetida([aluguel], { ...nova, valor: 170_000 })).toBe(false);
    expect(serieRepetida([aluguel], { ...nova, diaPreferido: 11 })).toBe(false);
    expect(serieRepetida([aluguel], { ...nova, descricao: 'Condomínio' })).toBe(false);
    expect(serieRepetida([aluguel], { ...nova, contaId: 'c2' })).toBe(false);
    expect(serieRepetida([aluguel], { ...nova, tipo: 'receita' })).toBe(false);
    expect(serieRepetida([], nova)).toBe(false);
  });
});
