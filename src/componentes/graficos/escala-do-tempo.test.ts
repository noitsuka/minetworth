import { describe, expect, it } from 'vitest';
import { caminhoDaDiferenca, caminhoEmDegraus, escalaDoTempo, faixasDosMeses, marcasDoTempo } from './escala-do-tempo';

describe('escalaDoTempo', () => {
  it('vai do começo do primeiro dia ao fim do último, com todos os dias da mesma largura', () => {
    const x = escalaDoTempo('2026-12-03', '2026-12-31');
    expect(x('2026-12-03')).toBe(0);
    expect(x('2027-01-01')).toBe(100);
    const mes = escalaDoTempo('2026-12-01', '2026-12-31');
    expect(mes('2026-12-02') - mes('2026-12-01')).toBeCloseTo(mes('2026-12-31') - mes('2026-12-30'));
  });
});

describe('caminhoEmDegraus', () => {
  const x = escalaDoTempo('2026-12-01', '2026-12-10');
  const y = (saldo: number) => saldo / 100;

  it('só muda de nível no dia do movimento e segue até o fim do período', () => {
    const pontos = [
      { data: '2026-12-01', saldo: 5000 },
      { data: '2026-12-05', saldo: 2000 },
    ];
    expect(caminhoEmDegraus(pontos, x, y)).toBe('M0,50H40V20H100');
    expect(caminhoEmDegraus([], x, y)).toBe('');
  });

  it('um degrau por mudança: dias seguidos com o mesmo saldo não viram comandos', () => {
    const diario = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((data, i) => ({ data, saldo: i < 3 ? 5000 : 2000 }));
    expect(caminhoEmDegraus(diario, x, y)).toBe('M0,50H30V20H100');
  });

  it('para onde a linha termina, como o saldo até hoje no meio do dia de hoje', () => {
    expect(caminhoEmDegraus([{ data: '2026-12-01', saldo: 5000 }], x, y, 35)).toBe('M0,50H35');
  });
});

describe('caminhoDaDiferenca', () => {
  const x = escalaDoTempo('2026-12-01', '2026-12-10');
  const y = (saldo: number) => saldo / 100;

  it('vai pela primeira linha e volta pela segunda, degrau por degrau', () => {
    const projecao = [
      { data: '2026-12-01', saldo: 5000 },
      { data: '2026-12-05', saldo: 2000 },
    ];
    const cenario = [
      { data: '2026-12-01', saldo: 4000 },
      { data: '2026-12-03', saldo: 1000 },
    ];
    expect(caminhoDaDiferenca(projecao, cenario, x, y)).toBe('M0,50H40V20H100V10H20V40H0Z');
    expect(caminhoDaDiferenca([], cenario, x, y)).toBe('');
  });
});

describe('faixasDosMeses', () => {
  it('um mês por faixa, a primeira começando em hoje e a última no fim do plano, com a virada do ano', () => {
    const faixas = faixasDosMeses('2026-12-07', '2027-02-28');
    expect(faixas.map((f) => f.mes)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(faixas[0]!.inicio).toBe(0);
    expect(faixas.at(-1)!.fim).toBe(100);
    for (let i = 1; i < faixas.length; i++) expect(faixas[i]!.inicio).toBeCloseTo(faixas[i - 1]!.fim);
  });

  it('um dia só: uma faixa do plano inteiro', () => {
    expect(faixasDosMeses('2026-12-31', '2026-12-31')).toEqual([{ mes: '2026-12', inicio: 0, fim: 100 }]);
  });
});

describe('marcasDoTempo', () => {
  const rotulos = (de: string, ate: string, hoje?: string) => marcasDoTempo(de, ate, hoje).map((m) => m.rotulo);
  const somem = (de: string, ate: string, hoje?: string) => marcasDoTempo(de, ate, hoje).filter((m) => m.someNoEstreito).map((m) => m.rotulo);

  it('na projeção de um mês, "hoje" abre o eixo e seguem alguns dias', () => {
    expect(rotulos('2026-12-03', '2026-12-31', '2026-12-03')).toEqual(['hoje', '8', '15', '22', '31']);
    // O 8 fica a menos de 20% do "hoje": sai no gráfico estreito.
    expect(somem('2026-12-03', '2026-12-31', '2026-12-03')).toEqual(['8']);
  });

  it('no mês do painel, o primeiro dia abre o eixo e "hoje" fica no meio do dia de hoje', () => {
    const marcas = marcasDoTempo('2026-12-01', '2026-12-31', '2026-12-07');
    expect(marcas.map((m) => m.rotulo)).toEqual(['1 de dez', 'hoje', '15', '22', '31']);
    const hoje = marcas.find((m) => m.hoje)!;
    expect(hoje.x).toBeCloseTo((6.5 / 31) * 100);
    expect(marcas[0]).toMatchObject({ x: 0, lado: 'inicio' });
    expect(marcas.at(-1)).toMatchObject({ x: 100, lado: 'fim' });
  });

  it('num mês passado, sem "hoje", os dias de sempre', () => {
    expect(rotulos('2026-11-01', '2026-11-30')).toEqual(['1 de nov', '8', '15', '22', '30']);
  });

  it('sempre começa em "hoje" e tira o rótulo que encostaria nele', () => {
    expect(rotulos('2026-12-07', '2026-12-31', '2026-12-07')).toEqual(['hoje', '15', '22', '31']);
    expect(rotulos('2026-12-31', '2026-12-31', '2026-12-31')).toEqual(['hoje']);
    // Hoje no penúltimo dia: o último sai, e "hoje" fecha o eixo.
    const fim = marcasDoTempo('2026-12-01', '2026-12-31', '2026-12-30');
    expect(fim.map((m) => m.rotulo)).toEqual(['1 de dez', '8', '15', '22', 'hoje']);
    expect(fim.at(-1)!.lado).toBe('fim');
    expect(fim.at(-1)!.x).toBeCloseTo((30 / 31) * 100);
  });

  it('em vários meses, o nome no meio de cada faixa, com o ano em janeiro', () => {
    expect(rotulos('2026-12-03', '2027-02-28', '2026-12-03')).toEqual(['hoje', 'jan 27', 'fev']);
    const fev = marcasDoTempo('2026-12-03', '2027-02-28', '2026-12-03').find((m) => m.rotulo === 'fev')!;
    const faixa = faixasDosMeses('2026-12-03', '2027-02-28')[2]!;
    expect(fev.x).toBeCloseTo((faixa.inicio + faixa.fim) / 2);
  });

  it('em doze meses, um mês sim e outro não sai no gráfico estreito', () => {
    const marcas = marcasDoTempo('2026-12-07', '2027-11-30', '2026-12-07');
    expect(marcas.map((m) => m.rotulo)).toEqual(['hoje', 'jan 27', 'fev', 'mar 27', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov']);
    // Janeiro, a menos de 20% do "hoje", também sai, e o ano passa para março, o primeiro que fica.
    expect(marcas.filter((m) => m.someNoEstreito).map((m) => m.rotulo)).toEqual(['jan 27', 'fev', 'abr', 'jun', 'ago', 'out']);
    expect(marcas.filter((m) => !m.someNoEstreito).map((m) => m.rotulo)).toEqual(['hoje', 'mar 27', 'mai', 'jul', 'set', 'nov']);
  });

  it('janeiro que sai pela alternância também passa o ano ao seguinte', () => {
    const estreito = marcasDoTempo('2026-11-07', '2027-10-31', '2026-11-07').filter((m) => !m.someNoEstreito);
    // Dezembro sai por estar perto do "hoje"; janeiro, pela alternância.
    expect(estreito.map((m) => m.rotulo)).toEqual(['hoje', 'fev 27', 'abr', 'jun', 'ago', 'out']);
  });

  it('janeiro que sai por estar perto do "hoje" passa o ano ao primeiro mês que fica no estreito, sem repetir no largo', () => {
    // De 15 de dez, janeiro fica a menos de 10% do "hoje" e sai de vez; fevereiro sai no estreito.
    const marcas = marcasDoTempo('2026-12-15', '2027-11-30', '2026-12-15');
    expect(marcas.map((m) => m.rotulo)).toEqual(['hoje', 'fev', 'mar 27', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov']);
    expect(marcas.filter((m) => !m.someNoEstreito).map((m) => m.rotulo)).toEqual(['hoje', 'mar 27', 'mai', 'jul', 'set', 'nov']);
  });

  it('janeiro que sai por estar perto do "hoje" passa o ano a fevereiro quando ele fica', () => {
    const marcas = marcasDoTempo('2026-12-31', '2027-06-30', '2026-12-31');
    expect(marcas.map((m) => m.rotulo)).toEqual(['hoje', 'fev 27', 'mar', 'abr', 'mai', 'jun']);
  });
});
