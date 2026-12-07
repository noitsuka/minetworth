import { describe, expect, it } from 'vitest';
import { detalheDoEvento, estaAtrasado, totaisDoDia } from './eventos';

const base = { interna: false, recorrenciaId: null, parcela: null, totalDeParcelas: null, compras: null };
const hoje = '2026-12-15';

describe('eventos do calendário', () => {
  it('descreve tipo e situação', () => {
    expect(detalheDoEvento({ ...base, data: '2026-12-20', tipo: 'despesa', valor: -30000, efetivado: false, parcela: 2, totalDeParcelas: 3 }, hoje)).toEqual({
      oQueE: 'Parcela 2/3',
      situacao: 'a pagar',
    });
    expect(detalheDoEvento({ ...base, data: '2026-12-05', tipo: 'receita', valor: 500000, efetivado: true, recorrenciaId: 's' }, hoje)).toEqual({
      oQueE: 'Conta fixa',
      situacao: 'recebido',
    });
    // Fatura sem nada em aberto está paga mesmo sem o pagamento registrado.
    expect(detalheDoEvento({ ...base, data: '2026-12-20', tipo: 'fatura', valor: 0, efetivado: false, compras: 1 }, hoje)).toEqual({ oQueE: '1 compra', situacao: 'paga' });
    expect(detalheDoEvento({ ...base, data: '2026-12-10', tipo: 'despesa', valor: -6100, efetivado: true }, hoje)).toEqual({ oQueE: '', situacao: 'pago' });
    expect(detalheDoEvento({ ...base, data: '2026-12-12', tipo: 'transferencia', valor: -10000, efetivado: true }, hoje)).toEqual({ oQueE: 'Transferência', situacao: '' });
    expect(detalheDoEvento({ ...base, data: '2026-12-12', tipo: 'transferencia', valor: -10000, efetivado: true, interna: true }, hoje)).toEqual({
      oQueE: 'Transferência entre contas',
      situacao: '',
    });
  });

  it('pendente com data passada está em atraso, e o detalhe não repete isso', () => {
    const aluguel = { ...base, data: '2026-12-08', tipo: 'despesa' as const, valor: -150000, efetivado: false, recorrenciaId: 's' };
    expect(estaAtrasado(aluguel, hoje)).toBe(true);
    expect(detalheDoEvento(aluguel, hoje)).toEqual({ oQueE: 'Conta fixa', situacao: '' });
    expect(estaAtrasado({ ...aluguel, data: hoje }, hoje)).toBe(false);
    expect(estaAtrasado({ ...aluguel, tipo: 'fatura', valor: 0 }, hoje)).toBe(false);
  });

  it('soma entradas e saídas do dia separadas', () => {
    const dia = [500000, -20000, -150000, 0].map((valor) => ({ valor, interna: false }));
    expect(totaisDoDia(dia)).toEqual({ entradas: 500000, saidas: -170000 });
    // Da corrente para a poupança: o dinheiro do dia a dia continua o mesmo.
    expect(totaisDoDia([...dia, { valor: -10000, interna: true }])).toEqual({ entradas: 500000, saidas: -170000 });
  });
});
