import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { adicionarDias, fimDoMes, montarData } from './datas';
import {
  LISTA_DE_FREQUENCIAS,
  custoAnual,
  custoMensal,
  descreverFrequencia,
  ocorrenciasEntre,
  periodoJaPago,
  proximaOcorrencia,
  type RegraDeRecorrencia,
} from './recorrencia';

describe('ocorrenciasEntre', () => {
  it('conta mensal no dia 31 volta ao 31 depois de fevereiro', () => {
    const aluguel: RegraDeRecorrencia = { inicio: '2026-01-31', frequencia: 'mensal' };
    expect(ocorrenciasEntre(aluguel, '2026-01-01', '2026-05-31')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  it('série do dia 31 que começa num mês de 30 dias volta ao 31 nos meses longos', () => {
    const salario: RegraDeRecorrencia = { inicio: '2027-04-30', frequencia: 'mensal', diaPreferido: 31 };
    expect(ocorrenciasEntre(salario, '2027-04-01', '2027-07-31')).toEqual(['2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31']);
    expect(proximaOcorrencia(salario, '2027-05-01')).toBe('2027-05-31');
    // Sem dia guardado, vale o dia do início, como antes.
    expect(ocorrenciasEntre({ inicio: '2027-04-30', frequencia: 'mensal' }, '2027-05-01', '2027-05-31')).toEqual(['2027-05-30']);
  });

  it('respeita 29 de fevereiro em ano bissexto e o fim da série', () => {
    const anuidade: RegraDeRecorrencia = { inicio: '2028-02-29', frequencia: 'anual', fim: '2031-01-01' };
    expect(ocorrenciasEntre(anuidade, '2026-01-01', '2040-01-01')).toEqual(['2028-02-29', '2029-02-28', '2030-02-28']);
  });

  it('começa a contar da data inicial, não do início do período', () => {
    const semanal: RegraDeRecorrencia = { inicio: '2026-12-03', frequencia: 'semanal' };
    expect(ocorrenciasEntre(semanal, '2026-12-10', '2026-12-31')).toEqual(['2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
    expect(ocorrenciasEntre(semanal, '2026-11-01', '2026-11-30')).toEqual([]);
  });

  it('trimestral atravessa a virada do ano', () => {
    const iptu: RegraDeRecorrencia = { inicio: '2026-11-10', frequencia: 'trimestral' };
    expect(ocorrenciasEntre(iptu, '2026-11-01', '2027-08-31')).toEqual(['2026-11-10', '2027-02-10', '2027-05-10', '2027-08-10']);
  });

  it('pedaços consecutivos do calendário somam a série inteira, sem repetir nem pular', () => {
    const regra = fc
      .record({
        inicio: fc.integer({ min: 0, max: 3000 }).map((d) => adicionarDias('2020-01-01', d)),
        frequencia: fc.constantFrom(...LISTA_DE_FREQUENCIAS),
        diaPreferido: fc.constantFrom(null, 31),
      })
      // O dia 31 só cabe num início no último dia do mês.
      .map((r) => (r.diaPreferido ? { ...r, inicio: fimDoMes(r.inicio) } : r));
    fc.assert(
      fc.property(regra, fc.integer({ min: 1, max: 400 }), (r, corte) => {
        const de = '2019-06-01';
        const meio = adicionarDias('2020-01-01', corte * 5);
        const ate = '2030-12-31';
        const inteiro = ocorrenciasEntre(r, de, ate);
        const partes = [...ocorrenciasEntre(r, de, meio), ...ocorrenciasEntre(r, adicionarDias(meio, 1), ate)];
        expect(partes).toEqual(inteiro);
        expect(new Set(inteiro).size).toBe(inteiro.length);
      }),
    );
  });
});

describe('proximaOcorrencia', () => {
  it('acha a próxima data, inclusive hoje', () => {
    const conta: RegraDeRecorrencia = { inicio: '2026-01-10', frequencia: 'mensal' };
    expect(proximaOcorrencia(conta, '2026-12-03')).toBe('2026-12-10');
    expect(proximaOcorrencia(conta, '2026-12-10')).toBe('2026-12-10');
    expect(proximaOcorrencia(conta, '2026-12-11')).toBe('2027-01-10');
    expect(proximaOcorrencia({ ...conta, fim: '2026-12-31' }, '2026-12-11')).toBeNull();
  });

  it('antes do início, a próxima é a primeira', () => {
    expect(proximaOcorrencia({ inicio: montarData(2027, 3, 5), frequencia: 'anual' }, '2026-12-03')).toBe('2027-03-05');
  });
});

describe('descreverFrequencia', () => {
  it('diz o dia das séries mensais ou maiores, com o último dia quando o mês pode ser curto', () => {
    expect(descreverFrequencia({ inicio: '2026-12-10', frequencia: 'mensal' })).toBe('todo dia 10');
    expect(descreverFrequencia({ inicio: '2027-04-30', frequencia: 'mensal', diaPreferido: 31 })).toBe('todo dia 31, ou o último dia do mês');
    expect(descreverFrequencia({ inicio: '2026-11-10', frequencia: 'trimestral' })).toBe('a cada 3 meses, no dia 10');
    expect(descreverFrequencia({ inicio: '2027-02-28', frequencia: 'anual', diaPreferido: 29 })).toBe('todo ano, no dia 29 ou no último dia do mês');
    expect(descreverFrequencia({ inicio: '2026-12-03', frequencia: 'quinzenal' })).toBe('a cada 15 dias');
  });
});

describe('custos equivalentes', () => {
  it('converte para ano e mês', () => {
    expect(custoAnual(5590, 'mensal')).toBe(67080);
    expect(custoMensal(5590, 'mensal')).toBe(5590);
    expect(custoMensal(120000, 'anual')).toBe(10000);
    expect(custoMensal(30000, 'trimestral')).toBe(10000);
    expect(custoAnual(10000, 'semanal')).toBe(521429);
    expect(custoMensal(10000, 'semanal')).toBe(43452);
  });
});

describe('periodoJaPago', () => {
  it('nas séries mensais ou maiores, o período é o mês', () => {
    expect(periodoJaPago('mensal', '2026-12-20', ['2026-12-03'])).toBe(true);
    expect(periodoJaPago('mensal', '2027-01-20', ['2026-12-03'])).toBe(false);
    expect(periodoJaPago('anual', '2026-12-01', ['2026-12-31'])).toBe(true);
  });

  it('nas semanais e quinzenais, a ocorrência paga cobre o intervalo que começa nela', () => {
    expect(periodoJaPago('semanal', '2026-12-03', ['2026-11-30'])).toBe(true);
    expect(periodoJaPago('semanal', '2026-12-07', ['2026-11-30'])).toBe(false);
    expect(periodoJaPago('semanal', '2026-12-03', ['2026-12-07'])).toBe(false);
    expect(periodoJaPago('quinzenal', '2026-12-14', ['2026-11-30'])).toBe(true);
  });
});
