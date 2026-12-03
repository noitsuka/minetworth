import { describe, expect, it } from 'vitest';
import { caminhoEmDegraus, escalaDoTempo, marcasDoTempo } from './escala-do-tempo';

describe('escalaDoTempo', () => {
  it('vai do começo de hoje ao fim do último dia', () => {
    const x = escalaDoTempo('2026-12-03', '2026-12-31');
    expect(x('2026-12-03')).toBe(0);
    expect(x('2027-01-01')).toBe(100);
  });
});

describe('caminhoEmDegraus', () => {
  it('só muda de nível no dia do movimento e segue até o fim do período', () => {
    const x = escalaDoTempo('2026-12-01', '2026-12-10');
    const y = (saldo: number) => saldo / 100;
    const pontos = [
      { data: '2026-12-01', saldo: 5000 },
      { data: '2026-12-05', saldo: 2000 },
    ];
    expect(caminhoEmDegraus(pontos, x, y)).toBe('M0,50H40V20H100');
    expect(caminhoEmDegraus([], x, y)).toBe('');
  });
});

describe('marcasDoTempo', () => {
  const rotulos = (hoje: string, ate: string) => marcasDoTempo(hoje, ate).map((m) => m.rotulo);

  it('dentro de um mês, mostra dias', () => {
    expect(rotulos('2026-12-03', '2026-12-31')).toEqual(['hoje', '8', '15', '22', '31']);
  });

  it('em vários meses, mostra o começo de cada mês; acima de seis, um sim e outro não', () => {
    expect(rotulos('2026-12-03', '2027-02-28')).toEqual(['hoje', 'jan', 'fev']);
    expect(rotulos('2026-12-03', '2027-11-30')).toEqual(['jan', 'mar', 'mai', 'jul', 'set', 'nov']);
  });

  it('tira o "hoje" quando o primeiro rótulo encostaria nele', () => {
    expect(rotulos('2026-12-29', '2027-02-28')).toEqual(['jan', 'fev']);
    expect(rotulos('2026-12-31', '2026-12-31')).toEqual(['hoje']);
  });
});
