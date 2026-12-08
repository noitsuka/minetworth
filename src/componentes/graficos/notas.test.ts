import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  caixaDaNota,
  caixaDoRotuloDeValor,
  contextoDaQueda,
  cruzaALinha,
  cruzam,
  LARGURAS_DO_PLANO,
  lugaresDasNotas,
  maiorQueda,
  medirNota,
  type Nota,
  retanguloDaCaixa,
} from './notas';

const nota = (n: Partial<Nota>): Nota => ({ x: 20, y: 30, lado: 'direita', verticais: ['abaixo'], largura: 100, altura: 32, ...n });

describe('caixas', () => {
  it('a nota fica a 6 px do ponto na horizontal e 8 px na vertical, do lado pedido', () => {
    expect(caixaDaNota(nota({}), 'abaixo')).toEqual({ x: 20, y: 30, esquerda: 6, direita: 106, topo: 8, base: 40 });
    expect(caixaDaNota(nota({ lado: 'esquerda' }), 'acima')).toEqual({ x: 20, y: 30, esquerda: -106, direita: -6, topo: -40, base: -8 });
    expect(caixaDaNota(nota({}), 'centro')).toMatchObject({ topo: -16, base: 16 });
  });

  it('em % do plano, os px dependem da largura e da altura', () => {
    // 100 px num plano de 200 por 200: metade da largura e metade da altura.
    expect(retanguloDaCaixa({ x: 10, y: 10, esquerda: 0, direita: 100, topo: 0, base: 100 }, 200, 200)).toEqual({ esquerda: 10, direita: 60, topo: 10, base: 60 });
    // Com `ate`, a base conta de outro ponto, como na cota do livre para gastar.
    expect(retanguloDaCaixa({ x: 0, y: 10, ate: 70, esquerda: 0, direita: 0, topo: 0, base: 0 }, 200, 200)).toMatchObject({ topo: 10, base: 70 });
  });

  it('retângulos que só se encostam não se cruzam', () => {
    const a = { esquerda: 0, direita: 10, topo: 0, base: 10 };
    expect(cruzam(a, { esquerda: 10, direita: 20, topo: 0, base: 10 })).toBe(false);
    expect(cruzam(a, { esquerda: 9, direita: 20, topo: 9, base: 20 })).toBe(true);
  });

  it('a medida erra para o lado de esconder: mais larga que o texto na Manrope', () => {
    expect(medirNota('−R$ 3.575,91', '10 de dez · 3 contas')).toEqual({ largura: Math.ceil(20 * 6.6), altura: 32 });
    expect(medirNota(undefined, 'livre para gastar')).toEqual({ largura: Math.ceil(17 * 6.6), altura: 15 });
    expect(medirNota('R$ 100.000.000,00', undefined).altura).toBe(17);
    // Contexto em duas linhas: a largura é a da linha mais longa, e cada linha soma 15 px.
    expect(medirNota('−R$ 1.565,63', 'fica negativo\nem 10 de dez')).toEqual({ largura: Math.ceil(12 * 7.8), altura: 17 + 2 * 15 });
  });
});

describe('cruzaALinha', () => {
  // Degrau: de 20% a 60% de altura no x 50.
  const linha = [{ pontos: [{ x: 0, y: 20 }, { x: 50, y: 60 }] }];

  it('o degrau passa por toda altura entre os dois níveis, embaixo do retângulo', () => {
    expect(cruzaALinha({ esquerda: 40, direita: 55, topo: 35, base: 45 }, linha)).toBe(true);
    // Só à esquerda do degrau, entre os níveis: nada passa.
    expect(cruzaALinha({ esquerda: 10, direita: 40, topo: 30, base: 50 }, linha)).toBe(false);
    // O último nível segue até o fim do plano.
    expect(cruzaALinha({ esquerda: 90, direita: 95, topo: 55, base: 65 }, linha)).toBe(true);
  });

  it('a linha que termina antes (o saldo até hoje) não passa depois do fim', () => {
    expect(cruzaALinha({ esquerda: 80, direita: 95, topo: 55, base: 65 }, [{ ...linha[0]!, fim: 70 }])).toBe(false);
  });
});

describe('lugaresDasNotas', () => {
  const plana = [{ pontos: [{ x: 0, y: 20 }] }];

  it('um lugar por nota em cada faixa de largura', () => {
    const lugares = lugaresDasNotas([nota({ largura: 60 })], [], plana);
    expect(lugares).toEqual([LARGURAS_DO_PLANO.map(() => 'abaixo')]);
  });

  it('a nota larga demais para o plano estreito só aparece nos largos', () => {
    // 260 px a partir de 20% + 6 px: passa da borda em 236 e 300, cabe em 480 e 800.
    expect(lugaresDasNotas([nota({ largura: 260 })], [], plana)).toEqual([[null, null, 'abaixo', 'abaixo']]);
    expect(lugaresDasNotas([nota({ largura: 200 })], [], plana)).toEqual([[null, 'abaixo', 'abaixo', 'abaixo']]);
  });

  it('a segunda nota que cruzaria a primeira não aparece: não é empurrada para longe do ponto', () => {
    const [primeira, segunda] = lugaresDasNotas([nota({ x: 20 }), nota({ x: 22 })], [], plana);
    expect(primeira).toEqual(['abaixo', 'abaixo', 'abaixo', 'abaixo']);
    expect(segunda).toEqual([null, null, null, null]);
  });

  it('de um grupo, aparece em cada faixa só a primeira versão que tem lugar', () => {
    // A versão larga, à direita, só cabe nos planos largos; a estreita, à esquerda, fica com os outros e some onde a
    // larga aparece, mesmo sem cruzar com ela. Nota de outro grupo não é afetada.
    const versoes = [nota({ x: 30, largura: 300, grupo: 'g' }), nota({ x: 30, lado: 'esquerda', largura: 60, grupo: 'g' }), nota({ x: 85, y: 70, largura: 20 })];
    expect(lugaresDasNotas(versoes, [], plana)).toEqual([
      [null, null, 'abaixo', 'abaixo'],
      ['abaixo', 'abaixo', null, null],
      ['abaixo', 'abaixo', 'abaixo', 'abaixo'],
    ]);
  });

  it('tenta os lugares na ordem e fica com o primeiro que não cruza a linha', () => {
    // A linha passa logo abaixo do ponto: embaixo cruzaria, em cima está livre.
    const linhas = [{ pontos: [{ x: 0, y: 40 }] }];
    expect(lugaresDasNotas([nota({ y: 36, verticais: ['abaixo', 'acima'] })], [], linhas)[0]).toEqual(['acima', 'acima', 'acima', 'acima']);
    expect(lugaresDasNotas([nota({ y: 36, verticais: ['abaixo'] })], [], linhas)[0]).toEqual([null, null, null, null]);
  });

  it('não passa por cima dos rótulos do eixo de valores', () => {
    // "R$ 15 mil" no topo do plano, à esquerda: a nota em cima do ponto, rente à esquerda, cruzaria.
    const rotulo = caixaDoRotuloDeValor(30, 'R$ 15 mil');
    expect(lugaresDasNotas([nota({ x: 2, y: 34, verticais: ['acima'] })], [rotulo], [])[0]).toEqual([null, null, null, null]);
    expect(lugaresDasNotas([nota({ x: 60, y: 34, verticais: ['acima'] })], [rotulo], [])[0]![3]).toBe('acima');
  });

  it('nenhuma nota posta sai do plano, em nenhuma faixa nem altura', () => {
    fc.assert(
      fc.property(
        fc.record({ x: fc.integer({ min: 0, max: 100 }), y: fc.integer({ min: 0, max: 100 }), largura: fc.integer({ min: 20, max: 400 }), altura: fc.integer({ min: 15, max: 32 }) }),
        fc.constantFrom<Nota['lado']>('direita', 'esquerda'),
        (n, lado) => {
          const geometria = nota({ ...n, lado, verticais: ['abaixo', 'acima', 'centro'] });
          lugaresDasNotas([geometria], [], [])[0]!.forEach((lugar, f) => {
            if (!lugar) return;
            for (const altura of [180, 220]) {
              const r = retanguloDaCaixa(caixaDaNota(geometria, lugar), LARGURAS_DO_PLANO[f]!, altura);
              expect(r.esquerda).toBeGreaterThanOrEqual(0);
              expect(r.direita).toBeLessThanOrEqual(100);
              expect(r.topo).toBeGreaterThanOrEqual(0);
              expect(r.base).toBeLessThanOrEqual(100);
            }
          });
        },
      ),
    );
  });
});

describe('maiorQueda', () => {
  it('a maior diferença para baixo entre dois pontos seguidos; empate, a primeira', () => {
    const pontos = [
      { data: '2026-12-07', saldo: 1_400_000 },
      { data: '2026-12-10', saldo: 1_042_409 },
      { data: '2026-12-15', saldo: 1_010_000 },
      { data: '2026-12-20', saldo: 652_409 },
    ];
    expect(maiorQueda(pontos)).toEqual({ data: '2026-12-10', saldo: 1_042_409, queda: -357_591 });
  });

  it('sem queda, ou com um ponto só, nada', () => {
    expect(maiorQueda([{ data: '2026-12-07', saldo: 100 }])).toBeNull();
    expect(maiorQueda([])).toBeNull();
    expect(
      maiorQueda([
        { data: '2026-12-07', saldo: 100 },
        { data: '2026-12-08', saldo: 300 },
      ]),
    ).toBeNull();
  });

  it('valores altos e negativos sem perder precisão', () => {
    const q = maiorQueda([
      { data: '2026-12-07', saldo: 9_870_000_000 },
      { data: '2026-12-08', saldo: -130_000_000 },
    ]);
    expect(q!.queda).toBe(-10_000_000_000);
  });
});

describe('contextoDaQueda', () => {
  it('várias saídas no dia viram a contagem; uma, o nome dela, cortado se for longo', () => {
    const saidas = (...descricoes: string[]) => descricoes.map((descricao) => ({ descricao }));
    expect(contextoDaQueda('10 de dez', saidas('Condomínio', 'Energia', 'Aluguel'))).toBe('10 de dez · 3 contas');
    expect(contextoDaQueda('10 de dez', saidas('Aluguel'))).toBe('10 de dez · Aluguel');
    expect(contextoDaQueda('10 de dez', saidas('Mensalidade da escola de inglês'))).toBe('10 de dez · Mensalidade da escola…');
    expect(contextoDaQueda('10 de dez', [])).toBe('10 de dez');
  });

  it('fatura e transferência são contadas à parte, como na folha do painel', () => {
    const fatura = { descricao: 'Fatura Cartão principal de dezembro', tipo: 'fatura' };
    const conta = { descricao: 'Aluguel', tipo: 'despesa' };
    const transferencia = { descricao: 'Para o CDB', tipo: 'transferencia' };
    expect(contextoDaQueda('10 de dez', [conta, fatura, conta])).toBe('10 de dez · 2 contas e 1 fatura');
    expect(contextoDaQueda('10 de dez', [fatura, { ...fatura, descricao: 'Fatura Cartão da loja' }])).toBe('10 de dez · 2 faturas');
    expect(contextoDaQueda('10 de dez', [conta, transferencia, fatura])).toBe('10 de dez · 1 conta, 1 transferência e 1 fatura');
    expect(contextoDaQueda('10 de dez', [fatura])).toBe('10 de dez · Fatura Cartão princip…');
  });
});
