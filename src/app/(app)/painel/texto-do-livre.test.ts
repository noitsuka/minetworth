import { describe, expect, it } from 'vitest';
import { explicacaoDoNegativo } from './texto-do-livre';

// Saldo de hoje positivo, uma receita que cobre as contas, mas chega depois delas.
const base = {
  hoje: '2026-12-07',
  ateOFim: '31 de dez',
  saldoEmContas: 50000,
  entra: 320000,
  saldoFinal: 120000,
  primeiroDiaNegativo: '2026-12-10',
  semConta: false,
};

describe('explicacaoDoNegativo', () => {
  it('o saldo não fica negativo: o que falta sai do guardado em metas', () => {
    expect(explicacaoDoNegativo({ ...base, primeiroDiaNegativo: null })).toBe(
      'O saldo não fica negativo, mas para pagar tudo é preciso usar parte do que está guardado em metas.',
    );
  });

  it('saldo de hoje já negativo não fala em prazo; sem nada cadastrado, não diz nada', () => {
    const negativo = { ...base, saldoEmContas: -15000, primeiroDiaNegativo: base.hoje };
    expect(explicacaoDoNegativo(negativo)).toBe('O saldo de hoje já está negativo.');
    expect(explicacaoDoNegativo({ ...negativo, semConta: true })).toBeNull();
  });

  it('nada a receber: as contas passam do saldo, sem falar em dinheiro que vai entrar', () => {
    expect(explicacaoDoNegativo({ ...base, entra: 0, saldoFinal: -30000 })).toBe(
      'As contas até 31 de dez passam do saldo de hoje, e ele fica negativo em 10 de dez.',
    );
  });

  it('o que entra não cobre as contas até o fim do mês', () => {
    expect(explicacaoDoNegativo({ ...base, saldoFinal: -30000 })).toBe(
      'Mesmo com o que ainda entra, as contas até 31 de dez passam do saldo, e ele fica negativo em 10 de dez.',
    );
  });

  it('o que entra cobre as contas, mas chega depois delas', () => {
    expect(explicacaoDoNegativo(base)).toBe('Contas vencem antes de o dinheiro entrar, e o saldo fica negativo em 10 de dez.');
  });

  it('conta de hoje ou em atraso que deixa o saldo negativo: "hoje", não a data', () => {
    expect(explicacaoDoNegativo({ ...base, entra: 0, primeiroDiaNegativo: base.hoje })).toBe(
      'As contas até 31 de dez passam do saldo de hoje, e ele fica negativo hoje.',
    );
  });
});
