import { describe, expect, it } from 'vitest';
import { zDia } from '@/servidor/validacao';
import { inicioDaContaFixa, inicioDaRenda, mudaOInicio, nomeDaConta, serieRepetida } from './regras';

const erroDoDia = (valor: unknown) => zDia.safeParse(valor).error?.issues[0]?.message;

describe('zDia', () => {
  it('vazio, só espaços ou ausente pede o dia', () => {
    expect(erroDoDia('')).toBe('Informe o dia.');
    expect(erroDoDia('  ')).toBe('Informe o dia.');
    expect(erroDoDia(undefined)).toBe('Informe o dia.');
  });

  it('aceita de 1 a 31 e recusa o resto', () => {
    expect(zDia.parse('5')).toBe(5);
    expect(zDia.parse('31')).toBe(31);
    expect(erroDoDia('0')).toBe('Use um dia de 1 a 31.');
    expect(erroDoDia('32')).toBe('Use um dia de 1 a 31.');
    expect(erroDoDia('2.5')).toBe('Use um dia de 1 a 31.');
  });
});

describe('nomeDaConta', () => {
  it('usa o nome digitado; sem ele, o nome do tipo', () => {
    expect(nomeDaConta('Nubank', 'carteira_digital')).toBe('Nubank');
    expect(nomeDaConta(null, 'corrente')).toBe('Conta corrente');
    expect(nomeDaConta(null, 'poupanca')).toBe('Poupança');
  });
});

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

  it('já paga antes do vencimento: o pagamento já está no saldo, então começa no mês seguinte', () => {
    expect(inicioDaContaFixa('2026-12-16', 22, true)).toBe('2027-01-22');
    expect(inicioDaContaFixa('2026-12-10', 10, true)).toBe('2027-01-10');
    // Com o dia já passado, a caixa não muda nada.
    expect(inicioDaContaFixa('2026-12-15', 5, true)).toBe('2027-01-05');
  });
});

describe('serieRepetida', () => {
  const aluguel = { tipo: 'despesa' as const, descricao: 'Aluguel', valor: 165_000, inicio: '2026-12-10', frequencia: 'mensal' as const, conta: { id: 'c1' } };
  const nova = { tipo: 'despesa' as const, descricao: 'Aluguel', valor: 165_000, diaPreferido: 10, contaId: 'c1' };

  it('mesma descrição, valor, dia e conta é repetida; sem dia preferido, vale o dia do início', () => {
    expect(serieRepetida([aluguel], nova)).toBe(aluguel);
  });

  it('compara o dia da série, não o dia do início: o salário do dia 31 reenviado depois da virada do mês', () => {
    // Começou num mês curto: o início diz 30, a série é do dia 31.
    const salario = { ...aluguel, tipo: 'receita' as const, descricao: 'Salário', inicio: '2027-04-30', diaPreferido: 31 };
    expect(serieRepetida([salario], { ...nova, tipo: 'receita', descricao: 'Salário', diaPreferido: 31 })).toBe(salario);
    expect(serieRepetida([salario], { ...nova, tipo: 'receita', descricao: 'Salário', diaPreferido: 30 })).toBeUndefined();
  });

  it('qualquer diferença cria outra série', () => {
    expect(serieRepetida([aluguel], { ...nova, valor: 170_000 })).toBeUndefined();
    expect(serieRepetida([aluguel], { ...nova, diaPreferido: 11 })).toBeUndefined();
    expect(serieRepetida([aluguel], { ...nova, descricao: 'Condomínio' })).toBeUndefined();
    expect(serieRepetida([aluguel], { ...nova, contaId: 'c2' })).toBeUndefined();
    expect(serieRepetida([aluguel], { ...nova, tipo: 'receita' })).toBeUndefined();
    expect(serieRepetida([], nova)).toBeUndefined();
  });
});

describe('mudaOInicio', () => {
  // Hoje é 15/12 e o salário cai no dia 5. O primeiro envio foi sem "Já recebi o deste mês".
  const semACaixa = { inicio: inicioDaRenda('2026-12-15', 5, false), ocorrenciasPagas: 0 };

  it('reenviar marcando a caixa passa a série para o mês seguinte: o salário de 05/12 já está no saldo', () => {
    expect(mudaOInicio(semACaixa, inicioDaRenda('2026-12-15', 5, true))).toBe(true);
  });

  it('reenviar desmarcando a caixa traz de volta o salário deste mês', () => {
    const comACaixa = { inicio: inicioDaRenda('2026-12-15', 5, true), ocorrenciasPagas: 0 };
    expect(mudaOInicio(comACaixa, inicioDaRenda('2026-12-15', 5, false))).toBe(true);
  });

  it('o mesmo envio de novo não mexe na série', () => {
    expect(mudaOInicio(semACaixa, inicioDaRenda('2026-12-15', 5, false))).toBe(false);
  });

  it('série com ocorrência paga já está em uso e fica como está', () => {
    expect(mudaOInicio({ ...semACaixa, ocorrenciasPagas: 1 }, inicioDaRenda('2026-12-15', 5, true))).toBe(false);
  });
});
