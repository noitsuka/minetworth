import { describe, expect, it } from 'vitest';
import type { Movimento } from './projecao';
import { type CartaoSimulado, type RecorrenciaSimulada, efeitoDeCancelar, faturasComCompra, simular } from './simulacao';

const hoje = '2026-12-03';
const ate = '2027-05-31';
const cartao: CartaoSimulado = { id: 'c1', nome: 'Cartão', ciclo: { diaFechamento: 3, diaVencimento: 10 } };

const base: Movimento[] = [
  { id: 'salario-dez', data: '2026-12-05', descricao: 'Salário', valor: 300000, tipo: 'receita', certeza: 'previsto' },
  { id: 'aluguel-dez', data: '2026-12-06', descricao: 'Aluguel', valor: -150000, tipo: 'despesa', certeza: 'previsto' },
  {
    id: 'fatura-c1-2027-01',
    data: '2027-01-10',
    descricao: 'Fatura',
    valor: -80000,
    tipo: 'fatura',
    certeza: 'confirmado',
    cartaoId: 'c1',
    fatura: '2027-01-01',
  },
];

describe('simular', () => {
  it('gasto de hoje reduz o saldo final sem mexer na base', () => {
    const resultado = simular(
      { hoje, saldoAtual: 100000, movimentos: base },
      [{ tipo: 'gasto', descricao: 'Celular', valor: 60000, data: hoje }],
      ate,
    );
    expect(resultado.diferenca).toBe(-60000);
    expect(resultado.base.saldoFinal).toBe(170000);
    expect(resultado.cenario.passos.find((p) => p.certeza === 'simulado')?.descricao).toBe('Celular');
    expect(base).toHaveLength(3);
  });

  it('salário atrasado deixa o saldo negativo até chegar', () => {
    const resultado = simular(
      { hoje, saldoAtual: 100000, movimentos: base },
      [{ tipo: 'adiar', movimentoId: 'salario-dez', novaData: '2026-12-12' }],
      ate,
    );
    expect(resultado.base.primeiroDiaNegativo).toBeNull();
    expect(resultado.cenario.primeiroDiaNegativo).toBe('2026-12-06');
    expect(resultado.diferenca).toBe(0);
  });

  it('compra parcelada cai nas faturas seguintes, uma parcela por mês', () => {
    const resultado = simular(
      { hoje, saldoAtual: 100000, movimentos: base },
      [{ tipo: 'compra-parcelada', descricao: 'Notebook', valor: 360000, parcelas: 6, data: hoje, cartao }],
      ate,
    );
    const parcelas = resultado.cenario.passos.filter((p) => p.certeza === 'simulado');
    expect(parcelas.map((p) => p.data)).toEqual([
      '2027-01-10',
      '2027-02-10',
      '2027-03-10',
      '2027-04-10',
      '2027-05-10',
    ]);
    expect(resultado.diferenca).toBe(-300000);
  });

  it('cancelar assinatura paga por conta remove as ocorrências futuras', () => {
    const streaming: RecorrenciaSimulada = {
      id: 'r1',
      descricao: 'Streaming',
      valor: 5590,
      tipo: 'despesa',
      inicio: '2026-01-15',
      frequencia: 'mensal',
    };
    const movimentos: Movimento[] = ['2026-12-15', '2027-01-15', '2027-02-15'].map((data) => ({
      id: `r1-${data}`,
      data,
      descricao: 'Streaming',
      valor: -5590,
      tipo: 'despesa',
      certeza: 'previsto',
      recorrenciaId: 'r1',
    }));
    const resultado = simular(
      { hoje, saldoAtual: 0, movimentos },
      [{ tipo: 'cancelar-recorrencia', recorrencia: streaming, aPartirDe: '2027-01-01' }],
      ate,
    );
    expect(resultado.diferenca).toBe(11180);
    expect(efeitoDeCancelar(streaming, '2027-01-01', 6)).toBe(6 * 5590);
  });

  it('cancelar assinatura no cartão devolve o valor na fatura de cada mês', () => {
    const streaming: RecorrenciaSimulada = {
      id: 'r2',
      descricao: 'Streaming',
      valor: 5590,
      tipo: 'despesa',
      inicio: '2026-01-20',
      frequencia: 'mensal',
      cartao,
    };
    const resultado = simular(
      { hoje, saldoAtual: 0, movimentos: base },
      [{ tipo: 'cancelar-recorrencia', recorrencia: streaming, aPartirDe: hoje }],
      '2027-03-31',
    );
    // Ocorrências de 20/12, 20/01, 20/02 e 20/03 caem nas faturas de janeiro, fevereiro, março e abril.
    expect(resultado.diferenca).toBe(3 * 5590);
  });
});

describe('faturasComCompra', () => {
  it('mostra o antes e o depois de cada fatura afetada', () => {
    expect(
      faturasComCompra([{ fatura: '2027-01-01', total: 80000 }], { valor: 10000, parcelas: 2, data: hoje, cartao }),
    ).toEqual([
      { fatura: '2027-01-01', vencimento: '2027-01-10', antes: 80000, depois: 85000 },
      { fatura: '2027-02-01', vencimento: '2027-02-10', antes: 0, depois: 5000 },
    ]);
  });
});
