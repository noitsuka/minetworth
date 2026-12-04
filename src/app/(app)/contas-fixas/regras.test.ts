import { describe, expect, it } from 'vitest';
import { custoAnual, custoMensal, type Frequencia } from '@/dominio/recorrencia';
import { resumirContasFixas, situacaoEfetiva, type Situacao, venceuNesteMes } from './regras';

const HOJE = '2026-12-03';

function serie(tipo: 'despesa' | 'receita', valor: number, frequencia: Frequencia = 'mensal', extra: { situacao?: Situacao; fim?: string } = {}) {
  return {
    tipo,
    frequencia,
    situacao: extra.situacao ?? 'ativa',
    fim: extra.fim ?? null,
    custoMensal: custoMensal(valor, frequencia),
    custoAnual: custoAnual(valor, frequencia),
  };
}

describe('situacaoEfetiva', () => {
  it('trata como encerrada a série ativa cuja data final já passou', () => {
    expect(situacaoEfetiva({ situacao: 'ativa', fim: '2026-12-02' }, HOJE)).toBe('encerrada');
    expect(situacaoEfetiva({ situacao: 'ativa', fim: HOJE }, HOJE)).toBe('ativa');
    expect(situacaoEfetiva({ situacao: 'pausada', fim: '2026-01-01' }, HOJE)).toBe('pausada');
  });
});

describe('resumirContasFixas', () => {
  it('soma só as despesas ativas e compara com as receitas fixas pelo valor anual', () => {
    const resumo = resumirContasFixas(
      [
        serie('despesa', 150_000),
        serie('despesa', 12_000, 'anual'),
        serie('despesa', 5_000, 'mensal', { situacao: 'pausada' }),
        serie('despesa', 9_000, 'mensal', { fim: '2026-11-30' }),
        serie('receita', 500_000),
        serie('receita', 80_000, 'mensal', { situacao: 'encerrada', fim: '2026-10-01' }),
      ],
      HOJE,
    );
    expect(resumo.despesaMensal).toBe(151_000);
    expect(resumo.despesaAnual).toBe(1_812_000);
    expect(resumo.receitaMensal).toBe(500_000);
    expect(resumo.proporcao).toBeCloseTo(1_812_000 / 6_000_000);
    expect(resumo.temAproximadas).toBe(false);
  });

  it('sem receita fixa ativa não há proporção; série semanal torna o resumo aproximado', () => {
    const resumo = resumirContasFixas([serie('despesa', 10_000, 'semanal')], HOJE);
    expect(resumo.proporcao).toBeNull();
    expect(resumo.temAproximadas).toBe(true);
    expect(resumo.despesaAnual).toBe(521_429);
  });
});

describe('venceuNesteMes', () => {
  it('só quando há vencimento entre o dia 1º e hoje', () => {
    expect(venceuNesteMes({ inicio: '2026-12-01', frequencia: 'mensal' }, HOJE)).toBe(true);
    expect(venceuNesteMes({ inicio: HOJE, frequencia: 'mensal' }, HOJE)).toBe(true);
    expect(venceuNesteMes({ inicio: '2026-12-10', frequencia: 'mensal' }, HOJE)).toBe(false);
    expect(venceuNesteMes({ inicio: '2026-10-02', frequencia: 'mensal' }, HOJE)).toBe(true);
    expect(venceuNesteMes({ inicio: '2026-10-05', frequencia: 'mensal' }, HOJE)).toBe(false);
    expect(venceuNesteMes({ inicio: '2026-10-02', frequencia: 'mensal', fim: '2026-11-30' }, HOJE)).toBe(false);
    expect(venceuNesteMes({ inicio: '', frequencia: 'mensal' }, HOJE)).toBe(false);
  });
});
