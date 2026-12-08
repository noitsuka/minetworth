import { describe, expect, it } from 'vitest';
import { projetarSaldo, type Movimento } from '@/dominio/projecao';
import { explicacaoDoNegativo, quandoASobraConta } from './texto-do-livre';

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

describe('quandoASobraConta', () => {
  const movimento = (data: string, valor: number): Movimento => ({ id: `${data}${valor}`, data, descricao: 'x', valor, tipo: valor > 0 ? 'receita' : 'despesa', certeza: 'previsto' });
  // R$ 1.000,00 em conta, aluguel atrasado de R$ 3.000,00, condomínio de R$ 500,00 hoje, salário de R$ 5.000,00 em 20/12 e internet em 26/12.
  const apertado = [movimento('2026-12-01', -300000), movimento('2026-12-08', -50000), movimento('2026-12-20', 500000), movimento('2026-12-26', -10000)];
  const quando = (hoje: string, movimentos: Movimento[]) => quandoASobraConta(projetarSaldo({ hoje, saldoAtual: 100000, movimentos }, '2026-12-31'));

  it('com o dia mais apertado hoje, a data em que o dinheiro entra, não "amanhã"', () => {
    expect(projetarSaldo({ hoje: '2026-12-08', saldoAtual: 100000, movimentos: apertado }, '2026-12-31').menorSaldo.data).toBe('2026-12-08');
    expect(quando('2026-12-08', apertado)).toBe('Só conta a partir de 20 de dez');
    // No dia seguinte, sem nada ter entrado, o dia mais apertado continua sendo hoje, e a data continua a mesma.
    expect(quando('2026-12-09', apertado)).toBe('Só conta a partir de 20 de dez');
  });

  it('com o dia mais apertado adiante, a primeira entrada depois dele; a do próprio dia já está no menor saldo', () => {
    const contas = [movimento('2026-12-10', 30000), movimento('2026-12-10', -120000), movimento('2026-12-20', 500000), movimento('2026-12-22', 20000)];
    expect(quando('2026-12-08', contas)).toBe('Só conta a partir de 20 de dez');
  });
});
