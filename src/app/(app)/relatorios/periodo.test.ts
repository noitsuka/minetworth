import { describe, expect, it } from 'vitest';
import { hrefDosRelatorios, lerFiltros, periodoDaChave } from './periodo';

describe('período dos relatórios', () => {
  it('termina no mês atual e conta para trás, inclusive na virada do ano', () => {
    expect(periodoDaChave('3', '2027-01')).toEqual({ de: '2026-11', ate: '2027-01' });
    expect(periodoDaChave('12', '2026-12')).toEqual({ de: '2026-01', ate: '2026-12' });
    expect(periodoDaChave('ano', '2027-03')).toEqual({ de: '2027-01', ate: '2027-03' });
  });

  it('valor desconhecido na URL vira o padrão', () => {
    expect(lerFiltros({ periodo: '99', regime: 'outro', analises: 'sim' })).toEqual({ periodo: '6', regime: 'competencia', analises: false });
    expect(lerFiltros({ periodo: 'ano', regime: 'caixa', analises: '1' })).toEqual({ periodo: 'ano', regime: 'caixa', analises: true });
  });

  it('o link deixa os valores padrão fora da URL', () => {
    expect(hrefDosRelatorios('6', 'competencia')).toBe('/relatorios');
    expect(hrefDosRelatorios('12', 'caixa')).toBe('/relatorios?periodo=12&regime=caixa');
  });

  it('a volta ao regime padrão mantém "Mais análises" aberto: o link leva analises nos dois sentidos', () => {
    expect(hrefDosRelatorios('6', 'competencia', true)).toBe('/relatorios?analises=1');
    expect(hrefDosRelatorios('6', 'caixa', true)).toBe('/relatorios?regime=caixa&analises=1');
  });
});
