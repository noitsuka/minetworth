import { describe, expect, it } from 'vitest';
import { situacaoDoLancamento } from './situacao';

const hoje = '2026-12-07';
const base = { efetivado: false, data: '2026-12-10', valor: -5000, tipo: 'despesa', fatura: null };

describe('situacaoDoLancamento', () => {
  it('pago ou recebido não leva etiqueta', () => {
    expect(situacaoDoLancamento({ ...base, efetivado: true }, hoje)).toBeNull();
  });

  it('futuro: a pagar pela saída, a receber pela entrada', () => {
    expect(situacaoDoLancamento(base, hoje)?.rotulo).toBe('A pagar');
    expect(situacaoDoLancamento({ ...base, tipo: 'receita', valor: 320000 }, hoje)?.rotulo).toBe('A receber');
  });

  it('hoje ainda não está em atraso; ontem está', () => {
    expect(situacaoDoLancamento({ ...base, data: hoje }, hoje)?.rotulo).toBe('A pagar');
    expect(situacaoDoLancamento({ ...base, data: '2026-12-06' }, hoje)).toEqual({ rotulo: 'Em atraso', tom: 'alerta' });
  });

  it('compra no cartão não fica a pagar nem em atraso: quem vence é a fatura', () => {
    // "A pagar" na compra contradiria o filtro "A pagar e a receber", que deixa o cartão de fora.
    expect(situacaoDoLancamento({ ...base, fatura: '2027-01-01' }, hoje)).toEqual({ rotulo: 'Agendada', tom: 'previsto' });
    expect(situacaoDoLancamento({ ...base, data: '2026-12-01', fatura: '2027-01-01' }, hoje)?.rotulo).toBe('Agendada');
  });

  it('transferência futura é agendada; vencida sem ser feita, em atraso', () => {
    expect(situacaoDoLancamento({ ...base, tipo: 'transferencia' }, hoje)?.rotulo).toBe('Agendada');
    expect(situacaoDoLancamento({ ...base, tipo: 'transferencia', data: '2026-12-01' }, hoje)?.rotulo).toBe('Em atraso');
  });
});
