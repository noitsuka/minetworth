import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cicloEhValido,
  datasDaFatura,
  faturaDaCompra,
  faturaDoSaldoInicial,
  faturasDasParcelas,
  prazoDePagamento,
  situacaoDaFatura,
} from './cartao';
import { adicionarMeses, diasNoMes, montarData } from './datas';

const fechaDia3VenceDia10 = { diaFechamento: 3, diaVencimento: 10 };
const fechaDia25VenceDia5 = { diaFechamento: 25, diaVencimento: 5 };
const fechaDia31VenceDia8 = { diaFechamento: 31, diaVencimento: 8 };

describe('faturaDaCompra', () => {
  it('compra antes do fechamento entra na fatura que vence no mesmo mês', () => {
    expect(faturaDaCompra(fechaDia3VenceDia10, '2026-12-02')).toBe('2026-12-01');
  });

  it('compra no dia do fechamento já vai para a fatura seguinte', () => {
    expect(faturaDaCompra(fechaDia3VenceDia10, '2026-12-03')).toBe('2027-01-01');
    expect(faturaDaCompra(fechaDia25VenceDia5, '2026-12-25')).toBe('2027-02-01');
  });

  it('vencimento antes do dia do fechamento cai no mês seguinte ao fechamento', () => {
    expect(faturaDaCompra(fechaDia25VenceDia5, '2026-12-24')).toBe('2027-01-01');
    expect(datasDaFatura(fechaDia25VenceDia5, '2027-01-01')).toEqual({
      fechamento: '2026-12-25',
      vencimento: '2027-01-05',
    });
  });

  it('fechamento no dia 31 vira último dia nos meses curtos', () => {
    expect(datasDaFatura(fechaDia31VenceDia8, '2026-03-01').fechamento).toBe('2026-02-28');
    expect(datasDaFatura(fechaDia31VenceDia8, '2028-03-01').fechamento).toBe('2028-02-29');
    expect(faturaDaCompra(fechaDia31VenceDia8, '2026-02-27')).toBe('2026-03-01');
    expect(faturaDaCompra(fechaDia31VenceDia8, '2026-02-28')).toBe('2026-04-01');
    expect(faturaDaCompra(fechaDia31VenceDia8, '2026-04-30')).toBe('2026-06-01');
  });

  it('toda compra fica entre o fechamento anterior (inclusive) e o fechamento da sua fatura', () => {
    const ciclo = fc
      .record({ diaFechamento: fc.integer({ min: 1, max: 31 }), diaVencimento: fc.integer({ min: 1, max: 31 }) })
      .filter(cicloEhValido);
    const data = fc
      .record({ ano: fc.integer({ min: 2000, max: 2060 }), mes: fc.integer({ min: 1, max: 12 }), dia: fc.integer({ min: 1, max: 31 }) })
      .map(({ ano, mes, dia }) => montarData(ano, mes, Math.min(dia, diasNoMes(ano, mes))));

    fc.assert(
      fc.property(ciclo, data, (c, compra) => {
        const fatura = faturaDaCompra(c, compra);
        const { fechamento, vencimento } = datasDaFatura(c, fatura);
        const anterior = datasDaFatura(c, adicionarMeses(fatura, -1));
        expect(compra < fechamento).toBe(true);
        expect(compra >= anterior.fechamento).toBe(true);
        expect(vencimento > fechamento).toBe(true);
      }),
    );
  });
});

describe('cicloEhValido', () => {
  it('exige pelo menos 4 dias entre fechamento e vencimento', () => {
    expect(prazoDePagamento(fechaDia3VenceDia10)).toBe(7);
    expect(prazoDePagamento(fechaDia25VenceDia5)).toBe(10);
    expect(cicloEhValido({ diaFechamento: 28, diaVencimento: 31 })).toBe(false);
    expect(cicloEhValido({ diaFechamento: 27, diaVencimento: 31 })).toBe(true);
    expect(cicloEhValido({ diaFechamento: 31, diaVencimento: 1 })).toBe(false);
    expect(cicloEhValido({ diaFechamento: 0, diaVencimento: 10 })).toBe(false);
    expect(cicloEhValido({ diaFechamento: 5, diaVencimento: 32 })).toBe(false);
  });
});

describe('faturasDasParcelas', () => {
  it('distribui as parcelas em faturas consecutivas, atravessando o ano', () => {
    expect(faturasDasParcelas(fechaDia3VenceDia10, '2026-11-20', 4)).toEqual([
      '2026-12-01',
      '2027-01-01',
      '2027-02-01',
      '2027-03-01',
    ]);
  });

  it('compra perto do fechamento desloca todas as parcelas', () => {
    expect(faturasDasParcelas(fechaDia25VenceDia5, '2026-12-25', 2)).toEqual(['2027-02-01', '2027-03-01']);
  });
});

describe('situacaoDaFatura', () => {
  // Fatura de dezembro: fecha em 3/12 e vence em 10/12.
  const situacao = (saldo: number, hoje: string, fatura = '2026-12-01') => situacaoDaFatura(fechaDia3VenceDia10, fatura, saldo, hoje);

  it('segue o ciclo aberta → fechada → vencida', () => {
    expect(situacao(50000, '2026-12-02')).toBe('aberta');
    expect(situacao(50000, '2026-12-03')).toBe('fechada');
    expect(situacao(50000, '2026-12-10')).toBe('fechada');
    expect(situacao(50000, '2026-12-11')).toBe('vencida');
  });

  it('pagamento parcial não quita a fatura', () => {
    expect(situacao(1, '2026-12-11')).toBe('vencida');
    expect(situacao(0, '2026-12-11')).toBe('paga');
    expect(situacao(-500, '2026-12-05')).toBe('paga');
  });

  it('fatura que ainda não recebe compras é futura, não aberta, mesmo com parcelas lançadas', () => {
    expect(situacao(50000, '2026-11-02')).toBe('futura');
    expect(situacao(50000, '2026-11-03')).toBe('aberta');
    expect(situacao(50000, '2026-12-02', '2027-01-01')).toBe('futura');
    expect(situacao(0, '2026-12-02', '2027-02-01')).toBe('futura');
    expect(situacao(50000, '2026-12-03', '2027-01-01')).toBe('aberta');
    expect(situacao(50000, '2026-12-03', '2027-02-01')).toBe('futura');
  });

  it('só uma fatura está aberta em cada dia', () => {
    const ciclo = fc
      .record({ diaFechamento: fc.integer({ min: 1, max: 31 }), diaVencimento: fc.integer({ min: 1, max: 31 }) })
      .filter(cicloEhValido);
    const hoje = fc
      .record({ ano: fc.integer({ min: 2000, max: 2060 }), mes: fc.integer({ min: 1, max: 12 }), dia: fc.integer({ min: 1, max: 31 }) })
      .map(({ ano, mes, dia }) => montarData(ano, mes, Math.min(dia, diasNoMes(ano, mes))));

    fc.assert(
      fc.property(ciclo, hoje, (c, dia) => {
        const atual = faturaDaCompra(c, dia);
        expect(situacaoDaFatura(c, atual, 1, dia)).toBe('aberta');
        expect(situacaoDaFatura(c, adicionarMeses(atual, 1), 1, dia)).toBe('futura');
        expect(situacaoDaFatura(c, adicionarMeses(atual, -1), 1, dia)).not.toMatch(/aberta|futura/);
      }),
    );
  });
});

describe('faturaDoSaldoInicial', () => {
  it('entre o fechamento e o vencimento, o valor informado vai para a fatura fechada', () => {
    expect(faturaDoSaldoInicial(fechaDia3VenceDia10, '2026-12-05')).toBe('2026-12-01');
    expect(faturaDoSaldoInicial(fechaDia3VenceDia10, '2026-12-10')).toBe('2026-12-01');
    expect(faturaDoSaldoInicial(fechaDia25VenceDia5, '2026-11-28')).toBe('2026-12-01');
    expect(faturaDoSaldoInicial(fechaDia25VenceDia5, '2026-12-03')).toBe('2026-12-01');
  });

  it('fora desse intervalo, vai para a fatura atual', () => {
    expect(faturaDoSaldoInicial(fechaDia3VenceDia10, '2026-12-02')).toBe('2026-12-01');
    expect(faturaDoSaldoInicial(fechaDia3VenceDia10, '2026-12-11')).toBe('2027-01-01');
    expect(faturaDoSaldoInicial(fechaDia25VenceDia5, '2026-12-06')).toBe('2027-01-01');
  });
});
