import { describe, expect, it } from 'vitest';
import { detalheDoEvento, estaAtrasado, totaisDoDia } from './eventos';

const base = { recorrenciaId: null, parcela: null, totalDeParcelas: null, compras: null };
const hoje = '2026-12-15';

describe('eventos do calendário', () => {
  it('descreve tipo e situação', () => {
    expect(detalheDoEvento({ ...base, data: '2026-12-20', tipo: 'despesa', valor: -30000, efetivado: false, parcela: 2, totalDeParcelas: 3 }, hoje)).toBe(
      'Parcela 2/3 · a pagar',
    );
    expect(detalheDoEvento({ ...base, data: '2026-12-05', tipo: 'receita', valor: 500000, efetivado: true, recorrenciaId: 's' }, hoje)).toBe('Recorrente · recebido');
    expect(detalheDoEvento({ ...base, data: '2026-12-20', tipo: 'fatura', valor: 0, efetivado: false, compras: 1 }, hoje)).toBe('1 compra · paga');
    expect(detalheDoEvento({ ...base, data: '2026-12-12', tipo: 'transferencia', valor: -10000, efetivado: true }, hoje)).toBe('Transferência');
  });

  it('pendente com data passada está em atraso, e o detalhe não repete isso', () => {
    const aluguel = { ...base, data: '2026-12-08', tipo: 'despesa' as const, valor: -150000, efetivado: false, recorrenciaId: 's' };
    expect(estaAtrasado(aluguel, hoje)).toBe(true);
    expect(detalheDoEvento(aluguel, hoje)).toBe('Recorrente');
    expect(estaAtrasado({ ...aluguel, data: hoje }, hoje)).toBe(false);
    expect(estaAtrasado({ ...aluguel, tipo: 'fatura', valor: 0 }, hoje)).toBe(false);
  });

  it('soma entradas e saídas do dia separadas', () => {
    expect(totaisDoDia([{ valor: 500000 }, { valor: -20000 }, { valor: -150000 }, { valor: 0 }])).toEqual({ entradas: 500000, saidas: -170000 });
  });
});
