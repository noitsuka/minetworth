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
    // Janeiro encostaria no "hoje": a alternância começa em fevereiro.
    expect(rotulos('2026-12-03', '2027-11-30')).toEqual(['hoje', 'fev', 'abr', 'jun', 'ago', 'out']);
  });

  it('sempre começa em "hoje" e tira o primeiro rótulo que encostaria nele', () => {
    expect(rotulos('2026-12-29', '2027-02-28')).toEqual(['hoje', 'fev']);
    expect(rotulos('2026-12-07', '2026-12-31')).toEqual(['hoje', '15', '22', '31']);
    expect(rotulos('2026-12-31', '2026-12-31')).toEqual(['hoje']);
  });

  it('marca o rótulo a menos de 20% do "hoje", que sai no gráfico estreito', () => {
    // Seis meses a partir de 4/12: janeiro fica a 15% do começo, longe dos 12% mas perto demais em 260 px.
    const marcas = marcasDoTempo('2026-12-04', '2027-06-03');
    expect(marcas.find((m) => m.rotulo === 'jan')?.vizinhoDoHoje).toBe(true);
    expect(marcas.filter((m) => m.vizinhoDoHoje).map((m) => m.rotulo)).toEqual(['jan']);
  });
});
