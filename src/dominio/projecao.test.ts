import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { adicionarDias } from './datas';
import { type Movimento, projetarSaldo, resumirPorMes } from './projecao';

function mov(id: string, data: string, valor: number, extra: Partial<Movimento> = {}): Movimento {
  return {
    id,
    data,
    valor,
    descricao: id,
    tipo: valor > 0 ? 'receita' : 'despesa',
    certeza: 'previsto',
    ...extra,
  };
}

describe('projetarSaldo', () => {
  it('reproduz o exemplo do salário, do 13º e das contas do mês', () => {
    const movimentos = [
      mov('Salário', '2026-12-05', 170000),
      mov('Décimo terceiro', '2026-12-18', 90000),
      mov('Valor a receber', '2026-12-20', 25000),
      mov('Fatura do cartão', '2026-12-10', -91500, { tipo: 'fatura' }),
      mov('Energia', '2026-12-12', -20000),
      mov('Internet', '2026-12-15', -10000),
      mov('Assinaturas', '2026-12-16', -15000),
      mov('Parcela da dívida', '2026-12-22', -22000),
    ];
    const projecao = projetarSaldo({ hoje: '2026-12-03', saldoAtual: 150000, movimentos }, '2026-12-31');

    expect(projecao.entradas).toBe(285000);
    expect(projecao.saidas).toBe(158500);
    expect(projecao.saldoFinal).toBe(276500);
    expect(projecao.primeiroDiaNegativo).toBeNull();
    expect(projecao.fimDoDia.find((d) => d.data === '2026-12-10')?.saldo).toBe(150000 + 170000 - 91500);
  });

  it('conta vencida entra hoje e aparece como atrasada', () => {
    const projecao = projetarSaldo(
      { hoje: '2026-12-03', saldoAtual: 10000, movimentos: [mov('Água', '2026-11-28', -8000)] },
      '2026-12-31',
    );
    expect(projecao.passos[0]).toMatchObject({ data: '2026-12-03', emAtraso: true, saldo: 2000 });
  });

  it('avisa o primeiro dia em que o saldo fica negativo e o menor saldo', () => {
    const projecao = projetarSaldo(
      {
        hoje: '2026-12-03',
        saldoAtual: 50000,
        movimentos: [mov('Aluguel', '2026-12-05', -120000), mov('Salário', '2026-12-07', 300000)],
      },
      '2026-12-31',
    );
    expect(projecao.primeiroDiaNegativo).toBe('2026-12-05');
    expect(projecao.menorSaldo).toEqual({ data: '2026-12-05', saldo: -70000 });
  });

  it('salário e boleto no mesmo dia não geram alerta', () => {
    const projecao = projetarSaldo(
      {
        hoje: '2026-12-03',
        saldoAtual: 0,
        movimentos: [mov('Boleto', '2026-12-05', -50000), mov('Salário', '2026-12-05', 300000)],
      },
      '2026-12-31',
    );
    expect(projecao.primeiroDiaNegativo).toBeNull();
    expect(projecao.passos.map((p) => p.id)).toEqual(['Salário', 'Boleto']);
  });

  it('ignora o que cai depois do fim do período', () => {
    const projecao = projetarSaldo(
      { hoje: '2026-12-03', saldoAtual: 0, movimentos: [mov('Janeiro', '2027-01-05', 1000)] },
      '2026-12-31',
    );
    expect(projecao.saldoFinal).toBe(0);
  });

  it('saldo final é o saldo inicial mais a soma dos movimentos do período', () => {
    const movimento = fc.record({
      dias: fc.integer({ min: -30, max: 400 }),
      valor: fc.integer({ min: -1_000_000, max: 1_000_000 }),
    });
    fc.assert(
      fc.property(fc.integer({ min: -1_000_000, max: 1_000_000 }), fc.array(movimento, { maxLength: 60 }), (saldo, lista) => {
        const hoje = '2026-12-03';
        const ate = '2027-06-30';
        const movimentos = lista.map((m, i) => mov(String(i), adicionarDias(hoje, m.dias), m.valor));
        const projecao = projetarSaldo({ hoje, saldoAtual: saldo, movimentos }, ate);
        const esperado = saldo + movimentos.filter((m) => m.data <= ate).reduce((s, m) => s + m.valor, 0);
        expect(projecao.saldoFinal).toBe(esperado);
        expect(projecao.entradas - projecao.saidas).toBe(esperado - saldo);
        expect(projecao.fimDoDia.every((d) => d.saldo >= projecao.menorSaldo.saldo)).toBe(true);
      }),
    );
  });
});

describe('resumirPorMes', () => {
  it('lista todos os meses do período, inclusive os vazios', () => {
    const projecao = projetarSaldo(
      {
        hoje: '2026-12-03',
        saldoAtual: 1000,
        movimentos: [mov('a', '2026-12-10', 500), mov('b', '2027-02-10', -300)],
      },
      '2027-03-31',
    );
    expect(resumirPorMes(projecao)).toEqual([
      { mes: '2026-12', entradas: 500, saidas: 0, saldoFinal: 1500 },
      { mes: '2027-01', entradas: 0, saidas: 0, saldoFinal: 1500 },
      { mes: '2027-02', entradas: 0, saidas: 300, saldoFinal: 1200 },
      { mes: '2027-03', entradas: 0, saidas: 0, saldoFinal: 1200 },
    ]);
  });
});
