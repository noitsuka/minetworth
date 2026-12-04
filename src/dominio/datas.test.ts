import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  adicionarDias,
  adicionarMeses,
  diaDaSemana,
  diferencaEmDias,
  ehDataValida,
  fimDoMes,
  formatarData,
  formatarDataCurta,
  formatarMes,
  hojeNoFuso,
  mesesEntre,
  montarData,
} from './datas';

const dataArbitraria = fc
  .record({ ano: fc.integer({ min: 1990, max: 2100 }), mes: fc.integer({ min: 1, max: 12 }), dia: fc.integer({ min: 1, max: 31 }) })
  .map(({ ano, mes, dia }) => montarData(ano, mes, Math.min(dia, new Date(Date.UTC(ano, mes, 0)).getUTCDate())));

describe('validação', () => {
  it('rejeita dias que não existem', () => {
    expect(ehDataValida('2026-02-29')).toBe(false);
    expect(ehDataValida('2028-02-29')).toBe(true);
    expect(ehDataValida('2026-04-31')).toBe(false);
    expect(ehDataValida('2026-13-01')).toBe(false);
    expect(ehDataValida('26-01-01')).toBe(false);
    expect(ehDataValida('2026-1-01')).toBe(false);
  });
});

describe('adicionarMeses', () => {
  it('usa o último dia quando o mês de destino é mais curto', () => {
    expect(adicionarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(adicionarMeses('2028-01-31', 1)).toBe('2028-02-29');
    expect(adicionarMeses('2026-03-31', 1)).toBe('2026-04-30');
  });

  it('atravessa a virada do ano nos dois sentidos', () => {
    expect(adicionarMeses('2026-12-15', 1)).toBe('2027-01-15');
    expect(adicionarMeses('2027-01-15', -1)).toBe('2026-12-15');
    expect(adicionarMeses('2026-11-30', 15)).toBe('2028-02-29');
  });

  it('respeita o dia preferido de uma série', () => {
    expect(adicionarMeses('2026-02-28', 1, 31)).toBe('2026-03-31');
    expect(adicionarMeses('2026-02-28', 2, 30)).toBe('2026-04-30');
  });

  it('nunca produz data inválida', () => {
    fc.assert(
      fc.property(dataArbitraria, fc.integer({ min: -240, max: 240 }), (data, meses) =>
        ehDataValida(adicionarMeses(data, meses)),
      ),
    );
  });

  it('avança exatamente o número de meses pedido', () => {
    fc.assert(
      fc.property(dataArbitraria, fc.integer({ min: -240, max: 240 }), (data, meses) => {
        expect(mesesEntre(data, adicionarMeses(data, meses))).toBe(meses);
      }),
    );
  });
});

describe('dias', () => {
  it('soma dias atravessando fevereiro de ano bissexto', () => {
    expect(adicionarDias('2028-02-28', 1)).toBe('2028-02-29');
    expect(adicionarDias('2028-02-28', 2)).toBe('2028-03-01');
    expect(adicionarDias('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('soma e diferença são inversas', () => {
    fc.assert(
      fc.property(dataArbitraria, fc.integer({ min: -5000, max: 5000 }), (data, dias) => {
        expect(diferencaEmDias(data, adicionarDias(data, dias))).toBe(dias);
      }),
    );
  });

  it('sabe o dia da semana', () => {
    expect(diaDaSemana('2026-12-03')).toBe(4);
    expect(diaDaSemana('2027-01-03')).toBe(0);
  });

  it('calcula o fim do mês', () => {
    expect(fimDoMes('2026-02-10')).toBe('2026-02-28');
    expect(fimDoMes('2024-02-10')).toBe('2024-02-29');
    expect(fimDoMes('2026-12-01')).toBe('2026-12-31');
  });
});

describe('hojeNoFuso', () => {
  it('usa o calendário do usuário, não o do servidor', () => {
    const instante = new Date('2026-12-04T01:30:00Z');
    expect(hojeNoFuso('America/Sao_Paulo', instante)).toBe('2026-12-03');
    expect(hojeNoFuso('UTC', instante)).toBe('2026-12-04');
    expect(hojeNoFuso('America/Rio_Branco', new Date('2027-01-01T04:59:00Z'))).toBe('2026-12-31');
  });
});

describe('formatação', () => {
  it('escreve datas e meses em português sem deslocar o dia', () => {
    expect(formatarData('2026-12-03')).toBe('03/12/2026');
    expect(formatarData('2026-01-01', 'extensa')).toBe('1 de janeiro de 2026');
    expect(formatarMes('2026-12')).toBe('dezembro de 2026');
    expect(formatarMes('2026-03', 'nomeDoMes')).toBe('março');
  });
});

describe('formatarDataCurta', () => {
  it('omite o ano só quando é o de hoje', () => {
    expect(formatarDataCurta('2026-12-03', '2026-06-01')).toBe('3 de dez');
    expect(formatarDataCurta('2027-01-20', '2026-12-03')).toBe('20 de jan de 2027');
    expect(formatarDataCurta('2025-12-31', '2026-01-01')).toBe('31 de dez de 2025');
  });
});
