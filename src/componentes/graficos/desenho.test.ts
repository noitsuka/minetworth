import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GraficoDaProjecao, type SerieDoGrafico } from '@/app/(app)/projecao/grafico-da-projecao';
import { GraficoDeColunas, TabelaPorMes } from '@/app/(app)/relatorios/graficos';
import { adicionarDias, adicionarMesesAoMes, diferencaEmDias } from '@/dominio/datas';
import { GraficoDeSaldo, type PontoDoGrafico } from './grafico-de-saldo';
import { LeituraDoGrafico, type PontoDaLeitura } from './leitura-do-grafico';
import { ALTURAS_DO_PLANO, caixaDaNota, caixaDoPonto, caixaDoRotuloDeValor, cruzam, LARGURAS_DO_PLANO, medirNota, type Retangulo, retanguloDaCaixa, type Vertical } from './notas';

// Casos de desenho com dados sintéticos: nada de NaN, nada fora do plano, eixo coerente, notas que não se cruzam.

const VALOR_NA_TELA = /R\$\s?\d/;

/** Props da leitura dentro da árvore devolvida pelo componente do servidor (sem renderizar o cliente). */
function leituraDe(no: ReactNode): PontoDaLeitura[] | null {
  if (Array.isArray(no)) {
    for (const filho of no) {
      const achado = leituraDe(filho);
      if (achado) return achado;
    }
    return null;
  }
  if (!isValidElement(no)) return null;
  const elemento = no as ReactElement<{ children?: ReactNode; pontos?: PontoDaLeitura[] }>;
  if (elemento.type === LeituraDoGrafico) return elemento.props.pontos!;
  return leituraDe(elemento.props.children);
}

/** Toda posição escrita em % no HTML (--x, --y, a cota, bottom, left, width), para conferir que fica no plano. */
function porcentagens(html: string): number[] {
  return [...html.matchAll(/(?:--x|--y|--de|--ate|bottom|left|width):\s*(?:calc\()?(-?[\d.]+)%/g)].map((m) => Number(m[1]));
}

function conferir(html: string, pontos: PontoDaLeitura[] | null) {
  expect(html).not.toMatch(/NaN|Infinity/);
  for (const p of porcentagens(html)) {
    expect(p).toBeGreaterThanOrEqual(-0.001);
    expect(p).toBeLessThanOrEqual(100.001);
  }
  for (const p of pontos ?? []) {
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(100);
    for (const s of p.series) {
      expect(Number.isFinite(s.valor)).toBe(true);
      if (s.y !== undefined) {
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeLessThanOrEqual(100);
      }
    }
  }
}

/** Rótulos do eixo de valores, de cima para baixo, com a posição de cada um. */
function eixo(html: string): { y: number; texto: string }[] {
  return [...html.matchAll(/<span style="--y:\s*([\d.-]+)%">([^<]+)<\/span>/g)]
    .map((m) => ({ y: Number(m[1]), texto: m[2]!.replace(/\s/g, ' ') }))
    .sort((a, b) => a.y - b.y);
}

function eixoCoerente(html: string) {
  const marcas = eixo(html);
  expect(marcas.length).toBeGreaterThanOrEqual(2);
  expect(marcas[0]!.texto).toMatch(/^R\$/);
  expect(marcas.filter((m) => m.texto.startsWith('R$'))).toHaveLength(1);
  // O zero sempre no eixo, sem distorcer a escala.
  expect(marcas.some((m) => /^(R\$ )?0(,00)?$/.test(m.texto))).toBe(true);
  expect(marcas[0]!.y).toBeCloseTo(0);
  expect(marcas.at(-1)!.y).toBeCloseTo(100);
}

/** Trechos das linhas de saldo (M, H e V), lidos do próprio desenho, e a cota do livre para gastar: [x1, y1, x2, y2]. */
function trechos(html: string): [number, number, number, number][] {
  const linhas = [...html.matchAll(/<path d="([^"]+)" class="[^"]*_(?:realizado|previsto|cenario)_/g)].flatMap((m) => {
    let [px, py] = [0, 0];
    return [...m[1]!.matchAll(/([MHV])([\d.-]+)(?:,([\d.-]+))?/g)].flatMap(([, c, a, b]): [number, number, number, number][] => {
      const antes = [px, py];
      if (c === 'M') [px, py] = [Number(a), Number(b)];
      else if (c === 'H') px = Number(a);
      else py = Number(a);
      return c === 'M' ? [] : [[antes[0]!, antes[1]!, px, py]];
    });
  });
  const cota = html.match(/_cota_[^"]*"(?: data-alerta="true")? style="--x:([\d.]+)%;--de:([\d.]+)%;--ate:([\d.]+)%"/);
  // O zero tracejado, com saldo negativo: nota nenhuma é riscada por ele.
  const zero = [...html.matchAll(/<line x1="0" x2="100" y1="([\d.]+)" y2="[\d.]+" class="_zero_/g)].map((m): [number, number, number, number] => [0, Number(m[1]), 100, Number(m[1])]);
  return [...linhas, ...zero, ...(cota ? [[Number(cota[1]), Number(cota[2]), Number(cota[1]), Number(cota[3])] as [number, number, number, number]] : [])];
}

interface NotaNoHtml {
  lado: 'direita' | 'esquerda';
  x: number;
  y: number;
  lugares: (Vertical | null)[];
  valor?: string;
  contexto?: string;
}

/** Notas escritas no plano, com o lugar de cada uma por faixa de largura, lido das variáveis do estilo. */
function notasDe(html: string): NotaNoHtml[] {
  return [
    ...html.matchAll(/class="_nota_\w+" data-lado="(\w+)" style="([^"]+)" aria-hidden="true">(?:<strong>([^<]*)<\/strong>)?(?:<span>([^<]*)<\/span>)?<\/span>/g),
  ].map(([, lado, estilo, valor, contexto]) => {
    const v = (nome: string) => estilo!.match(new RegExp(`${nome}:\\s*([^;]+)`))?.[1]?.trim();
    return {
      lado: lado as NotaNoHtml['lado'],
      x: parseFloat(v('--x')!),
      y: parseFloat(v('--y')!),
      lugares: LARGURAS_DO_PLANO.map((_, f) => (v(`--e${f}`) === 'none' ? null : v(`--s${f}`) === '1' ? 'abaixo' : v(`--s${f}`) === '-1' ? 'acima' : 'centro')),
      valor: valor?.replace(/\s/g, ' '),
      // A quebra de linha fica: ela muda o tamanho da nota.
      contexto: contexto?.replace(/[^\S\n]/g, ' '),
    };
  });
}

/** O item da legenda com o círculo do dia mais apertado e as faixas de largura em que ele aparece; sem o item, null. */
function legendaDoApertado(html: string): { nome: string; faixas: boolean[] } | null {
  const m = html.match(/<li data-por-faixa="true" style="([^"]+)"><span [^>]*data-amostra="ponto"[^>]*><\/span>([^<]+)<\/li>/);
  return m && { nome: m[2]!.replace(/\s/g, ' '), faixas: LARGURAS_DO_PLANO.map((_, f) => m[1]!.includes(`--e${f}:flex`)) };
}

/** Retângulo da nota em % do plano de `largura` por `altura` px, como o CSS a desenha. */
function retanguloDaNota(n: NotaNoHtml, vertical: Vertical, largura: number, altura: number): Retangulo {
  return retanguloDaCaixa(caixaDaNota({ x: n.x, y: n.y, lado: n.lado, verticais: [], ...medirNota(n.valor, n.contexto) }, vertical), largura, altura);
}

/** Em cada faixa de largura e altura do plano, cada nota visível fica no plano e não cruza linha, cota nem outra nota. */
function notasSemCruzar(html: string) {
  const notas = notasDe(html);
  LARGURAS_DO_PLANO.forEach((largura, f) => {
    for (const altura of ALTURAS_DO_PLANO) {
      const visiveis = notas.flatMap((n) => (n.lugares[f] ? [{ n, r: retanguloDaNota(n, n.lugares[f]!, largura, altura) }] : []));
      for (const [i, { n, r }] of visiveis.entries()) {
        const onde = `${largura}x${altura}: ${n.valor ?? ''} ${n.contexto ?? ''}`;
        expect(r.esquerda, onde).toBeGreaterThanOrEqual(-0.001);
        expect(r.direita, onde).toBeLessThanOrEqual(100.001);
        expect(r.topo, onde).toBeGreaterThanOrEqual(-0.001);
        expect(r.base, onde).toBeLessThanOrEqual(100.001);
        for (const [x1, y1, x2, y2] of trechos(html)) {
          const cruza = Math.max(x1, x2) > r.esquerda && Math.min(x1, x2) < r.direita && Math.max(y1, y2) > r.topo && Math.min(y1, y2) < r.base;
          expect(cruza, `${onde} sobre o trecho ${[x1, y1, x2, y2]}`).toBe(false);
        }
        for (const outra of visiveis.slice(i + 1)) expect(cruzam(r, outra.r), `${onde} sobre ${outra.n.contexto}`).toBe(false);
      }
    }
  });
  return notas;
}

const diasDoMes = (n: number, saldo: (i: number) => number, realizadosAte = Math.floor(n / 3)): PontoDoGrafico[] =>
  Array.from({ length: n }, (_, i) => ({ data: adicionarDias('2026-12-01', i), saldo: saldo(i), realizado: i <= realizadosAte }));

/** Como o painel manda o mês atual: até hoje, e de hoje em diante o previsto, com hoje duas vezes. */
const doPainel = (n: number, saldo: (i: number) => number, hoje: number): PontoDoGrafico[] => {
  const dias = diasDoMes(n, saldo, n);
  return [...dias.slice(0, hoje + 1), ...dias.slice(hoje).map((p) => ({ ...p, realizado: false }))];
};

/**
 * Dezembro parecido com o da conta de exemplo: R$ 8.810,28 no dia 1, salário no dia 5, hoje dia 7, três
 * contas (R$ 3.575,91) no dia 10 e o dia mais apertado no dia 28, a R$ 9.341,57.
 */
const saldoDeDezembro = (i: number) => (i < 4 ? 881028 : i < 9 ? 1401028 : i < 14 ? 1043437 : i < 19 ? 1010000 : i < 27 ? 970000 : 934157);
const dezembro = doPainel(31, saldoDeDezembro, 6);
const contasDoDia10 = [
  { data: '2026-12-10', descricao: 'Aluguel', valor: -200000 },
  { data: '2026-12-10', descricao: 'Condomínio', valor: -100000 },
  { data: '2026-12-10', descricao: 'Fatura do Cartão principal', valor: -57591 },
];
const apertado = { data: '2026-12-28', saldo: 934157, rotulo: 'Dia mais apertado' };
const saldo = (props: Partial<Parameters<typeof GraficoDeSaldo>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(GraficoDeSaldo, {
      pontos: dezembro,
      hoje: '2026-12-07',
      rotulo: 'Saldo',
      legenda: true,
      destaque: apertado,
      reservado: 270000,
      livreParaGastar: 934157 - 270000,
      movimentos: contasDoDia10,
      ...props,
    }),
  );

describe('saldo do mês', () => {
  const casos: [string, PontoDoGrafico[]][] = [
    ['um dia', diasDoMes(1, () => 50000)],
    ['mês inteiro', diasDoMes(31, (i) => 880000 + (i > 4 ? 520000 : 0) - i * 3000)],
    ['valores altos', diasDoMes(31, (i) => 9_870_000_000 - i * 1_000_000)],
    ['centavos', diasDoMes(31, (i) => 12 + (i % 7) * 50)],
    ['negativo', diasDoMes(31, (i) => 200000 - i * 15000)],
    ['tudo zero', diasDoMes(31, () => 0)],
    ['muitos movimentos', diasDoMes(31, (i) => 500000 + ((i * 7919) % 13) * 20000 - i * 9000)],
  ];
  it.each(casos)('%s', (_, pontos) => {
    const props = { pontos, hoje: pontos[Math.floor(pontos.length / 3)]!.data, rotulo: 'Saldo', legenda: true };
    const html = renderToStaticMarkup(createElement(GraficoDeSaldo, props));
    conferir(html, leituraDe(GraficoDeSaldo(props)));
    eixoCoerente(html);
    notasSemCruzar(html);
    // Três intervalos na grade das linhas, e nenhuma área pintada sob elas.
    expect(eixo(html).length).toBeLessThanOrEqual(5);
    expect([...html.matchAll(/<path[^>]*class="([^"]*)"/g)].map((m) => m[1]).every((c) => /_(realizado|previsto)_/.test(c!))).toBe(true);
  });

  it('valores pequenos: marcas em reais e, com passo abaixo de R$ 1, duas casas', () => {
    const marcas = (saldo: (i: number) => number) => eixo(renderToStaticMarkup(createElement(GraficoDeSaldo, { pontos: diasDoMes(31, saldo), rotulo: 'Saldo' }))).map((m) => m.texto);
    expect(marcas((i) => 12 + (i % 7) * 50)).toEqual(['R$ 4', '2', '0']);
    expect(marcas((i) => 1 + (i % 7) * 14)).toEqual(['R$ 1,00', '0,50', '0,00']);
  });

  it('o previsto de hoje desce no meio do dia de hoje; sem ele, o degrau fica no dia do primeiro previsto', () => {
    const caminhoPrevisto = (pontos: PontoDoGrafico[]) => renderToStaticMarkup(createElement(GraficoDeSaldo, { pontos, hoje: '2026-12-07', rotulo: 'Saldo' })).match(/<path d="([^"]+)" class="_previsto_/)![1]!;
    // Hoje com uma conta em atraso: o previsto do fim do dia já é menor que o saldo de agora.
    const comAtraso = doPainel(31, (i) => (i < 6 ? 900000 : 800000), 6).map((p, i, l) => (p.data === '2026-12-07' && !p.realizado && l[i - 1]?.data === p.data ? { ...p, saldo: 700000 } : p));
    const meioDeHoje = ((6.5 / 31) * 100).toFixed(2);
    expect(caminhoPrevisto(comAtraso).startsWith(`M${meioDeHoje},20H${meioDeHoje}V30`)).toBe(true);
    // Sem o ponto previsto de hoje, a ligação vai até o fim de hoje e o degrau fica no dia 8.
    const semHoje = diasDoMes(31, (i) => (i < 7 ? 900000 : 400000), 6);
    expect(caminhoPrevisto(semHoje)).toMatch(new RegExp(`^M${((7 / 31) * 100).toFixed(2)},`));
  });

  it('o caminho tem um degrau por mudança de saldo, não um por dia', () => {
    const html = renderToStaticMarkup(createElement(GraficoDeSaldo, { pontos: dezembro, rotulo: 'Saldo' }));
    const comandos = [...html.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]!.match(/V/g)?.length ?? 0);
    // Até hoje: o salário. Previsto: 10, 15, 20 e 28 de dezembro.
    expect(comandos).toEqual([1, 4]);
  });

  describe('a régua do livre para gastar', () => {
    it('faixa do reservado sobre o zero, cota do topo dela até o dia mais apertado e a nota com o número do cartão', () => {
      const html = saldo();
      expect(html).toMatch(/_faixaDoReservado_/);
      const [, de, ate] = html.match(/_cota_\w+" style="--x:[\d.]+%;--de:([\d.]+)%;--ate:([\d.]+)%"/)!.map(Number);
      // Eixo de 0 a R$ 15 mil: o dia mais apertado a R$ 9.341,57 e o topo do reservado a R$ 2.700,00.
      expect(de).toBeCloseTo(((1_500_000 - 934157) / 1_500_000) * 100);
      expect(ate).toBeCloseTo(((1_500_000 - 270000) / 1_500_000) * 100);
      const notas = notasSemCruzar(html);
      expect(notas.find((n) => n.contexto === 'livre para gastar')).toMatchObject({ valor: 'R$ 6.641,57', lugares: ['centro', 'centro', 'centro', 'centro'] });
      expect(notas.find((n) => n.contexto?.startsWith('Guardado em metas'))?.contexto).toBe('Guardado em metas · R$ 2.700,00');
      expect(html).toMatch(/Guardado em metas, R\$\s2\.700,00; livre para gastar, R\$\s6\.641,57\./);
    });

    it('a maior queda depois de hoje vira nota, com as contas do dia', () => {
      const queda = notasSemCruzar(saldo()).find((n) => n.valor?.startsWith('−'));
      expect(queda).toMatchObject({ valor: '−R$ 3.575,91', contexto: '10 de dez · 3 contas' });
      // No plano estreito, a nota da cota vem primeiro e ocupa o lugar de baixo: a queda sobe para cima da linha.
      expect(queda!.lugares).toEqual(['acima', 'acima', 'abaixo', 'abaixo']);
      // A nota é aria-hidden: o leitor de tela ouve a queda no resumo.
      expect(saldo().match(/<figcaption[^>]*>([^<]*)<\/figcaption>/)![1]!.replace(/\s/g, ' ')).toContain('Maior queda prevista, −R$ 3.575,91 em 10 de dez, 3 contas.');
    });

    it('no máximo duas notas, além do nome da faixa', () => {
      expect(notasDe(saldo()).filter((n) => !n.contexto?.startsWith('Guardado')).length).toBeLessThanOrEqual(2);
    });

    it('livre negativo: a cota em alerta e a nota diz quanto falta para as metas', () => {
      // R$ 10.000,00 até o dia 20, R$ 4.000,00 dali em diante, e R$ 8.000,00 reservados.
      const pontos = diasDoMes(31, (i) => (i < 20 ? 1_000_000 : 400000), 6);
      const html = saldo({ pontos, destaque: { data: pontos[20]!.data, saldo: 400000, rotulo: 'Dia mais apertado' }, reservado: 800000, livreParaGastar: -400000 });
      expect(html).toMatch(/_cota_\w+" data-alerta="true"/);
      const nota = notasSemCruzar(html).find((n) => n.contexto === 'faltam para as metas');
      expect(nota?.valor).toBe('R$ 4.000,00');
      expect(nota!.lugares.some((l) => l !== null)).toBe(true);
    });

    it('faltando para as metas na conta de exemplo, a nota fica embaixo do dia mais apertado, onde a linha não passa', () => {
      // O reservado passa do dia mais apertado, e a linha antes dele passa pelo meio da cota.
      const html = saldo({ reservado: 1_200_000, livreParaGastar: 934157 - 1_200_000 });
      expect(html).toMatch(/_cota_\w+" data-alerta="true"/);
      const nota = notasSemCruzar(html).find((n) => n.contexto === 'faltam para as metas');
      expect(nota).toMatchObject({ valor: 'R$ 2.658,43', lugares: ['abaixo', 'abaixo', 'abaixo', 'abaixo'] });
      expect(nota!.y).toBeCloseTo(((1_500_000 - 934157) / 1_500_000) * 100);
    });

    it('sem a régua (o painel sem reservado e livre), o dia mais apertado ganha nota só com o dia, antes da queda', () => {
      const html = saldo({ reservado: undefined, livreParaGastar: null });
      expect(html).not.toMatch(/_cota_|_faixaDoReservado_/);
      const notas = notasSemCruzar(html);
      // O saldo do dia mais apertado sai da folha do painel; no plano, só o dia. O resumo do leitor de tela leva o rótulo inteiro.
      expect(notas.map((n) => [n.valor, n.contexto])).toEqual([
        [undefined, 'dia mais\napertado\n28 de dez'],
        ['−R$ 3.575,91', '10 de dez · 3 contas'],
      ]);
      expect(html.match(/<figcaption[^>]*>([^<]*)<\/figcaption>/)![1]!.replace(/\s/g, ' ')).toContain('Dia mais apertado, 28 de dez.');
      // Embaixo do ponto, à esquerda dele, em todas as larguras.
      expect(notas[0]).toMatchObject({ lado: 'esquerda', lugares: ['abaixo', 'abaixo', 'abaixo', 'abaixo'] });
      // Com os valores ocultos, a nota diz só o que o ponto é.
      expect(notasDe(saldo({ reservado: undefined, livreParaGastar: null, oculto: true }))[0]).toMatchObject({ valor: undefined, contexto: 'dia mais\napertado\n28 de dez' });
    });

    it('no celular, com hoje mais adiante no mês, a nota do dia mais apertado continua no plano', () => {
      // Numa linha só ("dia mais apertado · 28 de dez", 192 px), a nota cruzava a linha de hoje ou saía do plano
      // de 236 e de 300 px já com hoje no dia 8; em duas ("dia mais apertado" em cima, 113 px), a partir do dia 13.
      // Hoje no dia 8, como na conta de exemplo, e no dia 19, a nove dias do dia mais apertado.
      for (const dia of [8, 19]) {
        const html = saldo({ pontos: doPainel(31, saldoDeDezembro, dia - 1), hoje: adicionarDias('2026-12-01', dia - 1), reservado: undefined, livreParaGastar: null });
        const nota = notasSemCruzar(html).find((n) => n.contexto?.startsWith('dia mais'));
        expect(nota, `hoje no dia ${dia}`).toMatchObject({ contexto: 'dia mais\napertado\n28 de dez', lado: 'esquerda', lugares: ['abaixo', 'abaixo', 'abaixo', 'abaixo'] });
      }
    });

    it('a nota do dia mais apertado vai para o lado com mais espaço: depois do ponto, quando a linha de hoje está perto dele', () => {
      // Hoje no dia 15 e o dia mais apertado no 21, a 66% do plano: entre a linha de hoje e o ponto sobram uns
      // 45 px no plano de 236, e a nota pede 66. Depois do ponto sobram 80.
      const pontos = doPainel(31, (i) => (i < 14 ? 1_400_000 : i < 17 ? 1_000_000 : i < 20 ? 900_000 : i < 23 ? 600_000 : 1_200_000), 14);
      const html = saldo({ pontos, hoje: '2026-12-15', destaque: { data: '2026-12-21', saldo: 600_000, rotulo: 'Dia mais apertado' }, reservado: undefined, livreParaGastar: null });
      const nota = notasSemCruzar(html).find((n) => n.contexto?.startsWith('dia mais'));
      expect(nota).toMatchObject({ contexto: 'dia mais\napertado\n21 de dez', lado: 'direita' });
      expect(nota!.lugares).not.toContain(null);
    });

    describe('a nota do dia mais apertado tem lugar sempre que couber de algum lado', () => {
      const semRegua = { reservado: undefined, livreParaGastar: null, movimentos: [] };
      /** As versões da nota do dia mais apertado (lado, texto, presa ao ponto ou à quina do degrau do dia): uma visível por faixa, no máximo. */
      const notasDoApertado = (html: string, dia: string) => {
        const [, x, y] = html.match(/_destaque_[^"]*" style="--x:([\d.]+)%;--y:([\d.]+)%"/)!.map(Number);
        return { x: x!, y: y!, notas: notasSemCruzar(html).filter((n) => n.y === y && n.valor === undefined && n.contexto?.endsWith(dia)) };
      };

      const xDeHojeNo = (html: string) => Number(html.match(/<line x1="([\d.]+)"[^>]*class="_hoje_/)![1]);
      /** A linha de hoje não passa pela nota nem entre ela e o ponto, onde a nota pareceria ser de hoje. */
      const longeDeHoje = (xDeHoje: number, r: Retangulo, x: number) => !(xDeHoje > Math.min(r.esquerda, x) && xDeHoje < Math.max(r.direita, x));

      /**
       * Se a menor versão da nota, só a data, cabe em algum lugar ao lado do ponto ou da quina do degrau do dia (meio dia
       * antes ou depois dele, num mês de 31 dias), nas duas alturas da faixa: no plano e fora das linhas lidas do desenho,
       * dos rótulos do eixo e do próprio ponto, sem a linha de hoje na nota nem entre ela e o ponto.
       */
      const cabe = (html: string, x: number, y: number, dia: string, largura: number) => {
        const linhas = trechos(html);
        const xDeHoje = xDeHojeNo(html);
        const obstaculos = [...eixo(html).map((m) => caixaDoRotuloDeValor(m.y, m.texto)), caixaDoPonto(x, y)];
        return [0, 50 / 31].some((quina) =>
          (['esquerda', 'direita'] as const).some((lado) =>
            (['abaixo', 'acima'] as const).some((vertical) =>
              ALTURAS_DO_PLANO.every((altura) => {
                const n = { x: lado === 'esquerda' ? x - quina : x + quina, y, lado, verticais: [], ...medirNota(undefined, dia) };
                const r = retanguloDaCaixa(caixaDaNota(n, vertical), largura, altura);
                return (
                  r.esquerda >= 0 &&
                  r.direita <= 100 &&
                  r.topo >= 0 &&
                  r.base <= 100 &&
                  longeDeHoje(xDeHoje, r, x) &&
                  !linhas.some(([x1, y1, x2, y2]) => Math.max(x1, x2) > r.esquerda && Math.min(x1, x2) < r.direita && Math.max(y1, y2) > r.topo && Math.min(y1, y2) < r.base) &&
                  !obstaculos.some((o) => cruzam(retanguloDaCaixa(o, largura, altura), r))
                );
              }),
            ),
          ),
        );
      };

      /**
       * As faixas em que a nota do dia mais apertado some tendo espaço; a que aparece fica longe da linha de hoje. Em
       * cada faixa, o círculo tem nome numa nota ou, sem lugar para ela, na legenda, nunca nos dois.
       */
      const conferirApertado = (html: string, dia: string) => {
        const { x, y, notas } = notasDoApertado(html, dia);
        const legenda = legendaDoApertado(html);
        if (legenda) expect(legenda.nome).toBe(`Dia mais apertado, ${dia}`);
        return LARGURAS_DO_PLANO.flatMap((largura, f) => {
          const visiveis = notas.filter((n) => n.lugares[f]);
          expect(visiveis.length, `${largura} px`).toBeLessThanOrEqual(1);
          expect(legenda?.faixas[f] ?? false, `${dia} em ${largura} px: na legenda só sem nota no plano`).toBe(visiveis.length === 0);
          for (const n of visiveis)
            for (const altura of ALTURAS_DO_PLANO) expect(longeDeHoje(xDeHojeNo(html), retanguloDaNota(n, n.lugares[f]!, largura, altura), x), `${dia} em ${largura} px`).toBe(true);
          return visiveis.length === 0 && cabe(html, x, y, dia, largura) ? [largura] : [];
        });
      };

      it('em todo dia do mês como hoje e como dia mais apertado, nas quatro larguras', () => {
        const falhas: string[] = [];
        for (const minimo of [934_157, 10_000])
          for (const antes of ['uma conta', 'em degraus'] as const)
            for (const depois of ['sobe', 'fica'] as const)
              for (let hoje = 1; hoje <= 31; hoje++)
                for (let apertado = hoje; apertado <= 31; apertado++) {
                  // Antes de hoje, o salário no dia 5; de hoje ao dia mais apertado, uma conta só nele ou uma por dia até ele.
                  const passo = (1_400_000 - minimo) / (apertado - hoje + 1);
                  const saldoDoDia = (i: number) => {
                    const dia = i + 1;
                    if (dia < hoje) return dia < 5 ? 900_000 : 1_400_000;
                    if (dia < apertado) return antes === 'uma conta' ? 1_400_000 : Math.round(minimo + (apertado - dia) * passo);
                    return dia > apertado && depois === 'sobe' ? minimo + 600_000 : minimo;
                  };
                  const data = adicionarDias('2026-12-01', apertado - 1);
                  const html = saldo({
                    ...semRegua,
                    pontos: doPainel(31, saldoDoDia, hoje - 1),
                    hoje: adicionarDias('2026-12-01', hoje - 1),
                    destaque: { data, saldo: minimo, rotulo: 'Dia mais apertado' },
                  });
                  const some = conferirApertado(html, `${apertado} de dez`);
                  if (some.length > 0) falhas.push(`${minimo} ${antes} ${depois}, hoje ${hoje}, apertado ${apertado}: some em ${some.join(', ')} px`);
                }
        expect(falhas).toEqual([]);
      }, 60_000);

      it('com hoje como dia mais apertado no fim do mês, a nota fica antes do ponto, em todas as larguras', () => {
        // Achado da reverificação: a regra do lado media zero antes do ponto quando ele é hoje, e a nota ia para depois
        // dele, onde não cabe; do dia 29 em diante ela sumia até no desktop. A linha de hoje passa no próprio ponto.
        for (const dia of [24, 26, 28, 29, 30, 31]) {
          const hoje = adicionarDias('2026-12-01', dia - 1);
          const html = saldo({ ...semRegua, pontos: doPainel(31, saldoDeDezembro, dia - 1), hoje, destaque: { data: hoje, saldo: 934157, rotulo: 'Dia mais apertado' } });
          const { notas } = notasDoApertado(html, `${dia} de dez`);
          expect(notas, `hoje no dia ${dia}`).toMatchObject([{ lado: 'esquerda', contexto: `dia mais\napertado\n${dia} de dez`, lugares: ['abaixo', 'abaixo', 'abaixo', 'abaixo'] }]);
        }
      });

      it('perto do zero, no fundo do plano, a nota sobe e encurta em vez de sumir, e a da maior queda dá a vez', () => {
        // R$ 2.500,00 hoje (dia 8), contas nos dias 12, 15, 20 e 27, e R$ 100,00 no fim: sem espaço embaixo do ponto. No
        // celular, a nota de três linhas em cima do ponto cruzaria a linha dos dias 20 a 26, e depois dele não cabe.
        const movimentos: [number, number][] = [[12, -40000], [15, -30000], [20, -100000], [27, -70000]];
        const saldoDoDia = (i: number) => 250000 + movimentos.filter(([d]) => d <= i + 1).reduce((s, [, v]) => s + v, 0);
        const props = { ...semRegua, pontos: doPainel(31, saldoDoDia, 7), hoje: '2026-12-08' };
        const html = saldo({ ...props, destaque: { data: '2026-12-27', saldo: 10000, rotulo: 'Dia mais apertado' } });
        expect(conferirApertado(html, '27 de dez')).toEqual([]);
        const { notas } = notasDoApertado(html, '27 de dez');
        expect(LARGURAS_DO_PLANO.map((_, f) => notas.find((n) => n.lugares[f]) ?? null).map((n) => n && [n.lado, n.contexto])).toEqual([
          ['esquerda', 'dia mais apertado\n27 de dez'],
          ['esquerda', 'dia mais apertado\n27 de dez'],
          ['direita', 'dia mais\napertado\n27 de dez'],
          ['direita', 'dia mais\napertado\n27 de dez'],
        ]);
        // A nota da queda do dia 20 vem depois: no plano de 300 px, o lugar embaixo do ponto dela fica com a do dia mais
        // apertado, e ela sobe.
        const queda = (h: string) => notasDe(h).find((n) => n.valor === '−R$ 1.000,00')!.lugares;
        expect(queda(saldo({ ...props, destaque: null }))).toEqual([null, 'abaixo', 'abaixo', 'abaixo']);
        expect(queda(html)).toEqual([null, 'acima', 'abaixo', 'abaixo']);
      });

      it('sem lugar no plano, o dia mais apertado ganha nome na legenda, só nas faixas em que a nota não cabe', () => {
        // R$ 3.000,00 no dia 1, contas nos dias 10 e 12 que levam a R$ 150,00 e o salário no dia 15: o ponto fica no
        // fundo do plano, entre a descida até ele e a subida do salário, com a linha de hoje perto. Nem a data cabe.
        const movimentos: [number, number][] = [[10, -150000], [12, -135000], [15, 500000]];
        const saldoDoDia = (i: number) => 300000 + movimentos.filter(([d]) => d <= i + 1).reduce((s, [, v]) => s + v, 0);
        const destaque = { data: '2026-12-12', saldo: 15000, rotulo: 'Dia mais apertado' };
        const comHojeNo = (dia: number) => saldo({ ...semRegua, pontos: doPainel(31, saldoDoDia, dia - 1), hoje: adicionarDias('2026-12-01', dia - 1), destaque });
        for (const [dia, faixas] of [
          // Hoje no dia 9: em nenhuma largura.
          [9, [true, true, true, true]],
          // Hoje no dia 8: só o plano de 800 px tem lugar, para a data.
          [8, [true, true, true, false]],
        ] as const) {
          const html = comHojeNo(dia);
          expect(conferirApertado(html, '12 de dez'), `hoje no dia ${dia}`).toEqual([]);
          expect(legendaDoApertado(html), `hoje no dia ${dia}`).toEqual({ nome: 'Dia mais apertado, 12 de dez', faixas });
        }
        // Com lugar no plano em todas as larguras, como na conta de exemplo, a legenda fica só com as duas séries.
        expect(legendaDoApertado(saldo({ ...semRegua }))).toBeNull();
      });
    });

    it('a linha de hoje conta como obstáculo: o nome da faixa que a cruzaria não aparece', () => {
      const faixa = notasDe(saldo()).find((n) => n.contexto?.startsWith('Guardado'))!;
      // No plano de 236 px, o nome com o valor vai da borda direita até antes da linha de hoje (dia 7, a 21%).
      expect(faixa.lugares[0]).toBeNull();
      expect(faixa.lugares.slice(1).every((l) => l === 'acima')).toBe(true);
    });

    it('sem reservado: sem faixa, e a cota sai do zero', () => {
      const html = saldo({ reservado: 0, livreParaGastar: 934157 });
      expect(html).not.toMatch(/_faixaDoReservado_/);
      expect(html).toMatch(/_cota_\w+" style="--x:[\d.]+%;--de:[\d.]+%;--ate:100%"/);
    });

    it('cota curta: só a linha, e o número fica no cartão', () => {
      // R$ 9.000,00 reservados: a cota vai de R$ 9.000,00 a R$ 9.341,57, uns 4 px.
      const html = saldo({ reservado: 900000, livreParaGastar: 34157 });
      expect(html).toMatch(/_cota_/);
      expect(notasDe(html).find((n) => n.contexto === 'livre para gastar')).toBeUndefined();
    });

    it('mês passado: só o saldo até hoje, sem régua e sem notas de previsão', () => {
      const novembro = Array.from({ length: 30 }, (_, i) => ({ data: adicionarDias('2026-11-01', i), saldo: 900000 - i * 1000, realizado: true }));
      const html = saldo({ pontos: novembro, hoje: undefined, destaque: null, livreParaGastar: null });
      expect(html).not.toMatch(/_cota_|_faixaDoReservado_|_nota_/);
      // Mês fechado: o saldo não é "até hoje", nem na leitura nem na tabela, e a tabela fica sem a situação.
      expect(html).not.toMatch(/até hoje|Situação/i);
      const nomes = leituraDe(GraficoDeSaldo({ pontos: novembro, rotulo: 'Saldo' }))!.flatMap((p) => p.series.map((s) => s.nome));
      expect(new Set(nomes)).toEqual(new Set(['Saldo']));
    });

    it('a maior queda no dia mais apertado não vira uma segunda nota', () => {
      const pontos = diasDoMes(31, (i) => (i < 20 ? 1_000_000 : 400000), 6);
      const html = saldo({ pontos, destaque: { data: pontos[20]!.data, saldo: 400000, rotulo: 'Dia mais apertado' }, reservado: 0, livreParaGastar: 400000 });
      expect(notasDe(html).filter((n) => n.valor?.startsWith('−'))).toHaveLength(0);
    });

    it('um dia só no mês: o ponto, sem degrau e sem nota de queda', () => {
      const html = saldo({ pontos: [{ data: '2026-12-31', saldo: 50000, realizado: true }], hoje: '2026-12-31', destaque: null, livreParaGastar: null });
      expect(html).toMatch(/_pontoUnico_/);
      expect(html).not.toMatch(/<path|_nota_/);
    });
  });

  it('no mês atual, o saldo que já aconteceu se chama "Até hoje" na leitura e na tabela', () => {
    expect(saldo()).toMatch(/até hoje/);
    expect(leituraDe(GraficoDeSaldo({ pontos: dezembro, hoje: '2026-12-07', rotulo: 'Saldo' }))![0]!.series[0]!.nome).toBe('Até hoje');
  });

  it('"hoje" vai no eixo do tempo, em negrito, e o primeiro dia abre o eixo', () => {
    const eixoDoTempo = saldo().match(/_eixoDoTempo_[^>]*>(.*?)<\/div>/)![1]!;
    expect(eixoDoTempo).toMatch(/data-hoje="true">hoje</);
    expect(eixoDoTempo).toMatch(/data-inicio="true"[^>]*>1 de dez</);
  });

  it('valores ocultos somem do desenho, das notas e do resumo; o que cada nota é continua', () => {
    const html = saldo({ oculto: true });
    expect(html).not.toMatch(VALOR_NA_TELA);
    const contextos = notasDe(html).map((n) => n.contexto);
    expect(contextos).toContain('livre para gastar');
    expect(contextos).toContain('Guardado em metas');
    expect(notasDe(html).every((n) => n.valor === undefined)).toBe(true);
    // O resumo para o leitor de tela diz o que as notas dizem, sem os números.
    const resumo = html.match(/<figcaption[^>]*>([^<]*)<\/figcaption>/)![1]!.replace(/\s/g, ' ');
    expect(resumo).toBe('Saldo. Dia mais apertado, 28 de dez. Maior queda prevista em 10 de dez, 3 contas.');
  });

  it('com os valores ocultos, a leitura dos três gráficos recebe só o sinal de cada número', () => {
    const soSinais = (leitura: PontoDaLeitura[] | null) => {
      expect(leitura).not.toBeNull();
      const numeros = leitura!.flatMap((p) => [...p.series, ...(p.detalhes ?? [])].map((s) => s.valor));
      expect(numeros.length).toBeGreaterThan(0);
      expect(numeros.every((v) => v === -1 || v === 0 || v === 1)).toBe(true);
      expect(numeros).toContain(-1);
    };
    const pontos = diasDoMes(31, (i) => 200000 - i * 15000);
    soSinais(leituraDe(GraficoDeSaldo({ pontos, oculto: true, rotulo: 'Saldo' })));
    const series: SerieDoGrafico[] = [
      { nome: 'Projeção', pontos: pontos.map(({ data, saldo }) => ({ data, saldo })), estilo: 'previsto' },
      { nome: 'Com as hipóteses', pontos: pontos.map(({ data, saldo }) => ({ data, saldo: saldo - 50000 })), estilo: 'cenario' },
    ];
    soSinais(leituraDe(GraficoDaProjecao({ hoje: pontos[0]!.data, ate: pontos[30]!.data, series, oculto: true, descricao: 'Saldo previsto.' })));
    const colunas = {
      rotulo: 'Colunas',
      meses: ['2026-11', '2026-12'],
      series: [
        { nome: 'Receitas', cor: 'var(--entrada)', valores: [520000, 0] },
        { nome: 'Despesas', cor: 'var(--saida)', valores: [-474425, -31460] },
      ],
      resultado: { nome: 'Sobrou', sinal: 'sempre' as const },
      oculto: true,
      children: null,
    };
    soSinais(leituraDe(GraficoDeColunas(colunas)));
    // Sem ocultar, os valores continuam inteiros.
    expect(leituraDe(GraficoDeSaldo({ pontos, rotulo: 'Saldo' }))![0]!.series[0]!.valor).toBe(200000);
  });
});

describe('projeção', () => {
  const hoje = '2026-12-07';
  const serie = (ate: string, passo: number, saldo: (i: number) => number): SerieDoGrafico['pontos'] => {
    const pontos = [];
    for (let i = 0, d = hoje; d <= ate; i += passo, d = adicionarDias(hoje, i)) pontos.push({ data: d, saldo: saldo(i) });
    return pontos;
  };
  const fimDoMes = dezembro.slice(6).filter((p, i, l) => i === 0 || p.saldo !== l[i - 1]!.saldo).map(({ data, saldo }) => ({ data, saldo }));

  it('um dia só (hoje é o último do período)', () => {
    const props = { hoje: '2026-12-31', ate: '2026-12-31', series: [{ nome: 'Previsto', pontos: [{ data: '2026-12-31', saldo: 120000 }], estilo: 'previsto' as const }], oculto: false, descricao: 'Saldo previsto.' };
    const html = renderToStaticMarkup(createElement(GraficoDaProjecao, props));
    conferir(html, leituraDe(GraficoDaProjecao(props)));
    expect(leituraDe(GraficoDaProjecao(props))).toHaveLength(1);
  });

  it('fim do mês: o dia mais apertado e a maior queda como notas, sem faixas de mês', () => {
    const html = renderToStaticMarkup(
      createElement(GraficoDaProjecao, {
        hoje,
        ate: '2026-12-31',
        series: [{ nome: 'Previsto', pontos: fimDoMes, estilo: 'previsto' }],
        destaque: { data: '2026-12-28', saldo: 934157 },
        movimentos: contasDoDia10,
        oculto: false,
        descricao: 'Saldo previsto.',
      }),
    );
    const notas = notasSemCruzar(html);
    expect(notas.map((n) => [n.valor, n.contexto])).toEqual([
      ['R$ 9.341,57', 'dia mais apertado · 28 de dez'],
      ['−R$ 3.575,91', '10 de dez · 3 contas'],
    ]);
    expect(html).not.toMatch(/_zebra_/);
    eixoCoerente(html);
  });

  it('doze meses, duas séries, com saldo negativo: um ponto de leitura por dia e faixas alternadas por mês', () => {
    const ate = '2027-11-30';
    const props = {
      hoje,
      ate,
      series: [
        { nome: 'Projeção', pontos: serie(ate, 5, (i) => 300000 - i * 1000), estilo: 'previsto' as const },
        { nome: 'Com as hipóteses', pontos: serie(ate, 3, (i) => 250000 - i * 1500), estilo: 'cenario' as const },
      ],
      movimentos: [{ data: hoje, descricao: 'Salário', valor: 520000 }],
      oculto: false,
      descricao: 'Saldo dia a dia.',
    };
    const html = renderToStaticMarkup(createElement(GraficoDaProjecao, props));
    const leitura = leituraDe(GraficoDaProjecao(props))!;
    conferir(html, leitura);
    eixoCoerente(html);
    notasSemCruzar(html);
    expect(leitura).toHaveLength(diferencaEmDias(hoje, ate) + 1);
    expect(leitura[0]!.nota!.map((n) => n.replace(/\s/g, ' '))).toEqual(['+R$ 5.200,00 Salário']);
    expect(leitura[0]!.detalhes).toEqual([{ nome: 'Diferença', valor: -50000, sinal: 'sempre' }]);
    // Doze meses, de dezembro a novembro: seis faixas, nos meses pares a partir de janeiro, e nenhum ponto de fim de mês.
    expect(html.match(/_zebra_/g)).toHaveLength(6);
    expect(html).not.toMatch(/fimDoMes/);
  });

  describe('simulador', () => {
    /** A projeção `base` e o cenário com cada movimento do seu dia em diante, com o dia mais apertado do cenário. */
    const simulador = (ate: string, movimentos: [string, number][], base = (i: number) => 1_400_000 - (i % 30) * 15000, oculto = false) => {
      const projecao = Array.from({ length: diferencaEmDias(hoje, ate) + 1 }, (_, i) => ({ data: adicionarDias(hoje, i), saldo: base(i) }));
      const cenario = projecao.map((p) => ({ ...p, saldo: p.saldo + movimentos.reduce((soma, [dia, valor]) => soma + (p.data >= dia ? valor : 0), 0) }));
      const menor = cenario.reduce((a, b) => (b.saldo < a.saldo ? b : a));
      const props = {
        hoje,
        ate,
        series: [
          { nome: 'Projeção', pontos: projecao, estilo: 'previsto' as const },
          { nome: 'Com as hipóteses', pontos: cenario, estilo: 'cenario' as const },
        ],
        destaque: menor,
        oculto,
        descricao: 'Saldo dia a dia.',
      };
      return { html: renderToStaticMarkup(createElement(GraficoDaProjecao, props)), leitura: leituraDe(GraficoDaProjecao(props))! };
    };

    it('o cenário em tinta, a projeção tracejada, a diferença pintada e os saldos finais na legenda', () => {
      const { html } = simulador('2027-02-28', [['2026-12-10', -1_200_000]]);
      expect(html).toMatch(/_cenario_\w+" data-principal="true"/);
      expect(html).toMatch(/_previsto_\w+" data-tracejado="true"/);
      expect(html).toMatch(/<path d="[^"]+Z" class="_diferenca_/);
      const legenda = [...html.matchAll(/<\/span>([^<]+)<strong class="_valorDaLegenda_\w+">([^<]+)<\/strong>/g)].map((m) => [m[1], m[2]!.replace(/\s/g, ' ')]);
      expect(legenda).toEqual([
        ['Projeção', 'R$ 10.550,00 em 28 de fev de 2027'],
        ['Com as hipóteses', '−R$ 1.450,00 em 28 de fev de 2027'],
      ]);
      expect(html).not.toMatch(/rotuloFinal/);
    });

    it('quando fica negativo, a nota diz o dia e o saldo do fim dele', () => {
      const { html } = simulador('2027-02-28', [['2026-12-10', -1_500_000]]);
      const negativo = notasSemCruzar(html).find((n) => n.contexto?.startsWith('fica negativo'));
      expect(negativo).toMatchObject({ contexto: 'fica negativo\nem 10 de dez', valor: '−R$ 1.450,00' });
      expect(negativo!.lugares.some((l) => l !== null)).toBe(true);
    });

    it('conta de exemplo em três meses, com um gasto de R$ 12.000,00 hoje: a nota de quando fica negativo aparece no gráfico do desktop', () => {
      // Salário no dia 5, três contas no dia 10 e o resto até o dia 28, como na conta de exemplo.
      const doDia: Record<string, number> = { '05': 520000, '10': -357591, '15': -33437, '20': -40000, '28': -35843 };
      const saldos = [1401028];
      for (let i = 1; i < diferencaEmDias(hoje, '2027-02-28') + 1; i++) saldos.push(saldos[i - 1]! + (doDia[adicionarDias(hoje, i).slice(8)] ?? 0));
      const { html } = simulador('2027-02-28', [[hoje, -1_200_000]], (i) => saldos[i]!);
      const notas = notasSemCruzar(html);
      const negativo = notas.find((n) => n.contexto?.startsWith('fica negativo'));
      expect(negativo).toMatchObject({ valor: '−R$ 1.565,63', contexto: 'fica negativo\nem 10 de dez' });
      // Acima do zero, no dia em que a linha o cruza, sem tocar o tracejado, a partir de 480 px. Abaixo disso, entre o ponto (dia 10, rente à borda) e a subida de janeiro
      // sobram uns 85 px, e embaixo estão o ponto do dia mais apertado e o rótulo "−10 mil": não cabe, e o Aviso diz o mesmo.
      expect(negativo!.lugares).toEqual([null, null, 'acima', 'acima']);
      // No celular fica o dia mais apertado, embaixo do ponto dele.
      expect(notas.find((n) => n.contexto?.startsWith('dia mais apertado'))!.lugares).toEqual([null, 'abaixo', 'abaixo', 'abaixo']);
    });

    // Gastos e receitas de vários tamanhos nos últimos dias, no mês e em três meses: nenhuma nota cruza linha ou outra nota.
    const casos = ['2026-12-31', '2027-02-28'].flatMap((ate) =>
      [-800000, -300000, 500000, 1050000].flatMap((valor) => Array.from({ length: 6 }, (_, k): [string, string, number] => [ate, adicionarDias(ate, -k * 3), valor])),
    );
    it.each(casos)('até %s, movimento em %s de %i', (ate, dia, valor) => {
      const { html } = simulador(ate, [[dia, valor]]);
      notasSemCruzar(html);
      expect(notasDe(html).length).toBeLessThanOrEqual(2);
    });

    it('parcelas: a diferença cresce uma parcela por mês e para depois da última', () => {
      // Dez parcelas de R$ 300,00 no dia 10, de dezembro a setembro.
      const parcelas = Array.from({ length: 10 }, (_, k): [string, number] => [`${adicionarMesesAoMes('2026-12', k)}-10`, -30000]);
      const { leitura } = simulador('2027-11-30', parcelas, () => 1_000_000);
      const diferenca = (data: string) => leitura[diferencaEmDias(hoje, data)]!.detalhes![0]!.valor;
      expect(diferenca('2026-12-09')).toBe(0);
      expect(diferenca('2026-12-10')).toBe(-30000);
      expect(diferenca('2027-01-10')).toBe(-60000);
      expect(diferenca('2027-09-10')).toBe(-300000);
      expect(diferenca('2027-11-30')).toBe(-300000);
    });

    it('valores ocultos somem das notas e da legenda; o que cada nota é continua', () => {
      const { html } = simulador('2027-02-28', [['2026-12-10', -1_500_000]], undefined, true);
      expect(html).not.toMatch(VALOR_NA_TELA);
      expect(html).not.toMatch(/_valorDaLegenda_/);
      expect(notasDe(html).map((n) => n.contexto)).toContain('fica negativo\nem 10 de dez');
      const resumo = html.match(/<figcaption[^>]*>([^<]*)<\/figcaption>/)![1]!;
      expect(resumo).toMatch(/ Projeção: dia mais apertado em \d+ de \w+\. /);
      expect(resumo).toContain(' Com as hipóteses: fica negativo em 10 de dez.');
    });

    it('o resumo para o leitor de tela chama o menor saldo de dia mais apertado, como o resto da tela', () => {
      const resumo = simulador('2027-02-28', [['2026-12-10', -300000]]).html.match(/<figcaption[^>]*>([^<]*)<\/figcaption>/)![1]!;
      expect(resumo).not.toMatch(/menor saldo/i);
      expect(resumo.match(/dia mais apertado, R\$/g)).toHaveLength(2);
    });
  });
});

describe('colunas dos relatórios', () => {
  const meses = (n: number) => Array.from({ length: n }, (_, i) => adicionarMesesAoMes('2026-01', i));
  const colunas = (props: Partial<Parameters<typeof GraficoDeColunas>[0]> & { meses: string[]; series: Parameters<typeof GraficoDeColunas>[0]['series'] }) => {
    const completas = { rotulo: 'Colunas', resultado: { nome: 'Total' }, oculto: false, children: null, ...props };
    return { html: renderToStaticMarkup(createElement(GraficoDeColunas, completas)), leitura: leituraDe(GraficoDeColunas(completas)) };
  };

  const casos: [string, number, number[][]][] = [
    ['doze meses espelhados', 12, [Array.from({ length: 12 }, (_, i) => 500000 + i * 10000), Array.from({ length: 12 }, (_, i) => -(300000 - i * 1000))]],
    ['meses sem registro no meio', 6, [[100, 200, 0, 0, 500, 600], [50, 50, 0, 0, 50, 50]]],
    ['estorno maior que o gasto', 4, [[100000, 0, 50000, 20000], [-30000, -80000, 10000, 0]]],
    ['oito cartões', 6, Array.from({ length: 8 }, (_, k) => Array.from({ length: 6 }, (_, i) => (i + k) * 1000))],
    ['meio real ao lado de cinquenta mil', 3, [[50, 5_000_000, 70], [5_000_000, 50, 0]]],
    ['valores altos', 3, [[9_870_000_000, 1, 500_000_000], [-100, -9_000_000_000, 0]]],
    ['tudo zero', 3, [[0, 0, 0], [0, 0, 0]]],
  ];
  it.each(casos)('%s', (_, n, valores) => {
    const { html, leitura } = colunas({
      meses: meses(n),
      series: valores.map((v, k) => ({ nome: `Série ${k}`, cor: 'var(--entrada)', valores: v })),
      parcial: { mes: meses(n).at(-1)!, nota: 'até hoje' },
    });
    conferir(html, leitura);
    eixoCoerente(html);
    expect(leitura).toHaveLength(n);
    expect(leitura!.at(-1)!.titulo).toMatch(/até hoje$/);
    // A altura de uma barra nunca é negativa: o mínimo é 0 ou 2 px.
    expect(html).not.toMatch(/height:max\(-/);
    // Uma linha de resultado por mês, e a lista por mês para o contêiner estreito com mais de seis.
    expect(html.match(/_resultado_\w+" aria-hidden="true">(.*?)<\/div>/)![1]!.match(/<span>/g)).toHaveLength(n);
    expect(html.includes('<ol')).toBe(n > 6);
  });

  it('receitas acima do zero e despesas abaixo, na mesma coluna e na mesma escala', () => {
    const { html } = colunas({
      meses: ['2026-11', '2026-12'],
      series: [
        { nome: 'Receitas', cor: 'var(--entrada)', valores: [520000, 400000] },
        { nome: 'Despesas', cor: 'var(--saida)', valores: [-260000, -31460] },
      ],
      resultado: { nome: 'Sobrou', sinal: 'sempre' },
    });
    const barras = [...html.matchAll(/_barra_\w+" data-ponta="(cima|baixo)"(?: data-negativo="true")? data-serie="(\d)" style="[^"]*height:max\(2px, calc\(([\d.]+)%/g)].map((m) => ({ ponta: m[1], serie: m[2], altura: Number(m[3]) }));
    expect(barras.map((b) => [b.ponta, b.serie])).toEqual([
      ['cima', '0'],
      ['baixo', '1'],
      ['cima', '0'],
      ['baixo', '1'],
    ]);
    // Sem distorcer: R$ 5.200,00 de receita tem o dobro da altura de R$ 2.600,00 de despesa.
    expect(barras[0]!.altura / barras[1]!.altura).toBeCloseTo(2);
    expect(html.match(/_resultado_\w+" aria-hidden="true">(.*?)<\/div>/)![1]!.replace(/\s/g, ' ')).toBe('<span>+2.600</span><span>+3.685</span>');
  });

  it('mês em que os estornos passam dos gastos: a despesa sobe sobre a receita, com sinal de mais, e o topo da coluna é o que sobrou', () => {
    // Dezembro: R$ 4.000,00 de receita e despesa líquida de −R$ 800,00 (R$ 200,00 gastos, R$ 1.000,00 estornados).
    const { html, leitura } = colunas({
      meses: ['2026-11', '2026-12'],
      series: [
        { nome: 'Receitas', cor: 'var(--entrada)', valores: [520000, 400000] },
        { nome: 'Despesas', cor: 'var(--saida)', valores: [-260000, 80000], sinal: 'sempre' },
      ],
      resultado: { nome: 'Sobrou', sinal: 'sempre' },
    });
    const dezembro = html.match(/style="--mes:1">(.*?)<\/div>/)![1]!;
    const barras = [...dezembro.matchAll(/<span class="_barra_\w+"( data-ponta="\w+")?( data-negativo="true")? data-serie="(\d)" style="bottom:calc\(([\d.]+)%[^"]*calc\(([\d.]+)%/g)].map((m) => ({
      negativo: !!m[2],
      serie: m[3],
      base: Number(m[4]),
      altura: Number(m[5]),
    }));
    // As duas acima do zero (a receita começa nele, a 40% da base), sem marca de negativo, a despesa sobre a receita.
    expect(barras.map((b) => [b.serie, b.negativo])).toEqual([
      ['0', false],
      ['1', false],
    ]);
    expect(barras[1]!.base).toBeCloseTo(barras[0]!.base + barras[0]!.altura);
    // O topo da coluna fica no que sobrou: R$ 4.800,00 contra R$ 4.000,00 da receita, como na linha de resultado.
    expect((barras[0]!.altura + barras[1]!.altura) / barras[0]!.altura).toBeCloseTo(480000 / 400000);
    expect(html.match(/_resultado_\w+" aria-hidden="true">(.*?)<\/div>/)![1]!.replace(/\s/g, ' ')).toBe('<span>+2.600</span><span>+4.800</span>');
    // Na leitura e no resumo, o positivo da despesa leva o "+": não se lê como R$ 800,00 gastos.
    expect(leitura![1]!.series.find((s) => s.nome === 'Despesas')).toMatchObject({ valor: 80000, sinal: 'sempre' });
    expect(html.replace(/\s/g, ' ')).toMatch(/Despesas<\/dt><dd><span class="[^"]*">−R\$ 1\.800,00<\/span>/);
    // Na tabela da página, a coluna de despesas também escreve o "+" do mês de estornos.
    const tabela = renderToStaticMarkup(
      createElement(TabelaPorMes, { titulo: 'Fluxo', colunas: [{ nome: 'Despesas', sinal: 'sempre' }], linhas: [{ mes: '2026-12', valores: [80000] }], oculto: false, mesAtual: '2027-01' }),
    );
    expect(tabela.replace(/\s/g, ' ')).toContain('+R$ 800,00');
  });

  it('com os valores ocultos, a linha de resultado e o resumo mostram só o sinal', () => {
    const { html } = colunas({
      meses: ['2026-11', '2026-12'],
      series: [{ nome: 'Receitas', cor: 'x', valores: [520000, -400000] }],
      resultado: { nome: 'Sobrou', sinal: 'sempre' },
      oculto: true,
    });
    expect(html).not.toMatch(VALOR_NA_TELA);
    expect(html).toContain('<span>+••••</span><span>−••••</span>');
  });

  it('só o mês que não terminou fica claro com contorno, com o item na legenda', () => {
    const { html } = colunas({ meses: meses(3), series: [{ nome: 'Despesas', cor: 'x', valores: [1, 2, 3] }], parcial: { mes: meses(3)[2]!, nota: 'até hoje' } });
    expect(html.match(/_barra_\w+" data-parcial="true"/g)).toHaveLength(1);
    expect(html).toMatch(/style="--mes:2"><span class="_barra_\w+" data-parcial="true"/);
    expect(html).toMatch(/data-amostra="parcial"[^>]*><\/span>Mar, até hoje/);
    expect(html).toMatch(/mar<small>até hoje<\/small>/);
  });

  it('fatura aberta é do cartão: só o segmento dele fica claro, com o nome dele na legenda e na leitura', () => {
    const { html, leitura } = colunas({
      meses: meses(3),
      series: [
        { nome: 'Cartão principal', cor: 'var(--cat-azul)', valores: [100, 200, 144591] },
        { nome: 'Cartão da loja', cor: 'var(--cat-roxo)', valores: [50, 60, 36390] },
      ],
      parcial: { mes: meses(3)[2]!, nota: 'fatura aberta', series: [1] },
    });
    expect([...html.matchAll(/_barra_\w+"( data-parcial="true")?[^>]*data-serie="(\d)"/g)].map((m) => [m[2], !!m[1]])).toEqual([
      ['0', false],
      ['1', false],
      ['0', false],
      ['1', false],
      ['0', false],
      ['1', true],
    ]);
    expect(html).toMatch(/data-amostra="parcial"[^>]*style="--cor:var\(--cat-roxo\)"[^>]*><\/span>Cartão da loja, fatura aberta/);
    // O mês não é todo parcial: nada no eixo nem no título.
    expect(html).not.toMatch(/<small>/);
    expect(leitura!.at(-1)!.titulo).toBe('março de 2026');
    expect(leitura!.at(-1)!.series.map((s) => s.nome)).toEqual(['Cartão da loja, fatura aberta', 'Cartão principal']);
    // Na tabela, só a célula do cartão aberto.
    const tabela = renderToStaticMarkup(
      createElement(TabelaPorMes, {
        titulo: 'Faturas',
        colunas: [{ nome: 'Cartão principal' }, { nome: 'Cartão da loja' }],
        linhas: [{ mes: '2026-03', valores: [144591, 36390], notas: [undefined, 'aberta'] }],
        oculto: false,
        mesAtual: '2026-03',
        notaDoMesAtual: null,
      }),
    );
    expect([...tabela.matchAll(/<td>(.*?)<\/td>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, '').replace(/\s/g, ' '))).toEqual(['R$ 1.445,91', 'R$ 363,90 (aberta)']);
  });

  it('na leitura, a ordem do desenho no mês: receitas, em cima, antes das despesas', () => {
    const { leitura } = colunas({
      meses: ['2026-11', '2026-12'],
      series: [
        { nome: 'Receitas', cor: 'var(--entrada)', valores: [520000, 0] },
        { nome: 'Despesas', cor: 'var(--saida)', valores: [-474425, -31460] },
      ],
    });
    expect(leitura!.map((p) => p.series.map((s) => s.nome))).toEqual([
      ['Receitas', 'Despesas'],
      ['Receitas', 'Despesas'],
    ]);
  });

  it('patrimônio: o que se tem e o que se deve em colunas, o líquido em linha, e o mês atual como posição de hoje', () => {
    const { html, leitura } = colunas({
      meses: meses(4),
      series: [
        { nome: 'Contas e investimentos', legenda: 'Acima do zero, o que se tem; abaixo, o que se deve', cor: 'var(--contexto)', valores: [1_000_000, 900000, 800000, 700000] },
        { nome: 'Cartões e dívidas', legenda: 'Acima do zero, o que se tem; abaixo, o que se deve', cor: 'var(--contexto)', valores: [-200000, -1_000_000, -300000, -100000] },
      ],
      resultado: { nome: 'Líquido' },
      linha: { nome: 'Patrimônio líquido' },
      parcial: { mes: meses(4)[3]!, nota: 'hoje' },
    });
    conferir(html, leitura);
    // A soma de um mês negativa: o zero vira limite, com a faixa de alerta.
    expect(html).toMatch(/_faixaNegativa_/);
    // O mês atual não é soma incompleta: sem o estilo parcial nas colunas, com o ponto vazado na linha.
    expect(html).not.toMatch(/_barra_\w+" data-parcial/);
    expect(html.match(/_ponto_\w+" data-parcial="true"/g)).toHaveLength(1);
    // Mesma cor e mesma legenda nas duas séries: um quadrado só, com os dois lados, e a linha.
    expect([...html.matchAll(/<li><span class="_chave_\w+" data-amostra="(\w+)"[^>]*><\/span>([^<]+)<\/li>/g)].map((m) => [m[1], m[2]])).toEqual([
      ['bloco', 'Acima do zero, o que se tem; abaixo, o que se deve'],
      ['linha', 'Patrimônio líquido'],
    ]);
    expect(leitura![0]!.series.map((s) => s.nome)).toEqual(['Contas e investimentos', 'Cartões e dívidas']);
    expect(html.match(/_resultado_\w+" aria-hidden="true">(.*?)<\/div>/)![1]!.replace(/\s/g, ' ')).toBe('<span>8.000</span><span>−1.000</span><span>5.000</span><span>6.000</span>');
    // Halo da superfície embaixo da linha, que cruza as colunas.
    expect(html).toMatch(/class="_halo_\w+"[^>]*><\/path><path[^>]*class="_linha_/);
  });

  it('abaixo do zero nas colunas é despesa ou estorno: sem a faixa de alerta', () => {
    const { html } = colunas({ meses: meses(3), series: [{ nome: 'Despesas', cor: 'x', valores: [100000, -30000, 50000] }] });
    expect(html).not.toMatch(/faixaNegativa/);
  });

  it('em cores forçadas, três séries seguidas têm três padrões, na barra, na chave do resumo e na linha por mês', () => {
    const { html } = colunas({ meses: meses(8), series: Array.from({ length: 4 }, (_, k) => ({ nome: `Série ${k}`, cor: 'x', valores: Array.from({ length: 8 }, () => 1000) })) });
    const padroes = (classe: RegExp) => [...html.matchAll(new RegExp(`${classe.source}[^>]*data-serie="(\\d)"`, 'g'))].map((m) => m[1]);
    // A pilha de um mês, a legenda e a pilha deitada do contêiner estreito, na ordem das séries; a quarta repete a primeira.
    expect(padroes(/class="[^"]*_barra_[^"]*"/).slice(0, 4)).toEqual(['0', '1', '2', '0']);
    expect(padroes(/data-amostra="bloco"/).slice(0, 4)).toEqual(['0', '1', '2', '0']);
    expect([...html.matchAll(/<span data-serie="(\d)" style="flex-grow/g)].map((m) => m[1]).slice(0, 4)).toEqual(['0', '1', '2', '0']);
  });

  describe('densidade', () => {
    const rotulos = (de: string, n: number, atual: string) => {
      const m = Array.from({ length: n }, (_, i) => adicionarMesesAoMes(de, i));
      const { html } = colunas({ meses: m, series: [{ nome: 'Despesas', cor: 'x', valores: m.map(() => 1) }], parcial: { mes: atual, nota: 'até hoje' } });
      const eixoDosMeses = html.match(/eixoDosMeses[^>]*>(.*?)<\/div>/)![1]!;
      return {
        html,
        meses: [...eixoDosMeses.matchAll(/<span( data-alterna="true")?>([^<]*)(?:<small>([^<]*)<\/small>)?<\/span>/g)].map((r) => [r[2]!.replace(/\s/g, ' '), r[3] ?? '', !!r[1]] as const),
      };
    };

    it('janeiro como mês atual: o ano vai junto do mês ("jan 27") e a segunda linha fica só com "até hoje"', () => {
      expect(rotulos('2026-08', 6, '2027-01').meses.map(([m, n]) => [m, n])).toEqual([['ago 26', ''], ['set', ''], ['out', ''], ['nov', ''], ['dez', ''], ['jan 27', 'até hoje']]);
    });

    it('doze meses: um mês sim e outro não sai no gráfico estreito, sempre com o atual, e a linha de resultado só a partir de 640 px', () => {
      const { html, meses: r } = rotulos('2025-12', 12, '2026-11');
      expect(r.slice(0, 3).map(([m]) => m)).toEqual(['dez', 'jan 26', 'fev']);
      expect(r.at(-1)).toEqual(['nov', 'até hoje', false]);
      expect(r.filter(([, , alterna]) => alterna)).toHaveLength(6);
      expect(html).toMatch(/data-resultado="640"/);
    });

    it('quatro meses: legenda ao lado quando couber e linha de resultado a partir de 260 px, fora do gráfico de 236 px da tela de 320', () => {
      const { html } = rotulos('2026-09', 4, '2026-12');
      expect(html).toMatch(/_corpo_\w+" style="--meses:4" data-lateral="4"/);
      expect(html).toMatch(/data-resultado="260"/);
    });

    it('três meses: linha de resultado sempre, com uns 58 px por mês já na tela de 320', () => {
      expect(rotulos('2026-10', 3, '2026-12').html).toMatch(/data-resultado="sempre"/);
    });
  });

  it('um mês só: os totais, sem plano', () => {
    const { html } = colunas({ meses: ['2026-12'], series: [{ nome: 'Receitas', cor: 'x', valores: [100] }] });
    expect(html).toContain('O gráfico aparece a partir de dois meses com registros.');
    expect(html).not.toMatch(/aria-roledescription/);
  });
});
