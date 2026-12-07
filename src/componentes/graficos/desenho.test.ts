import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GraficoDaProjecao, type SerieDoGrafico } from '@/app/(app)/projecao/grafico-da-projecao';
import { GraficoDeColunas, GraficoDeLinha } from '@/app/(app)/relatorios/graficos';
import { adicionarDias, adicionarMesesAoMes, diferencaEmDias, separarData } from '@/dominio/datas';
import { textoDoValor } from '../valor';
import { GraficoDeSaldo, lugarDoRotuloFinal, type PontoDoGrafico } from './grafico-de-saldo';
import { LeituraDoGrafico, type PontoDaLeitura } from './leitura-do-grafico';
import { ALTURAS_DO_PLANO, PLANO_ESTREITO, PLANO_LARGO } from './plano';

// Casos de desenho com dados sintéticos: nada de NaN, nada fora do plano, eixo coerente.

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

/** Toda posição escrita em % no HTML (--x, --y, bottom, left, width), para conferir que fica no plano. */
function porcentagens(html: string): number[] {
  return [...html.matchAll(/(?:--x|--y|bottom|left|width):\s*(?:calc\()?(-?[\d.]+)%/g)].map((m) => Number(m[1]));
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
  expect(marcas.some((m) => /^(R\$ )?0(,00)?$/.test(m.texto))).toBe(true);
  expect(marcas[0]!.y).toBeCloseTo(0);
  expect(marcas.at(-1)!.y).toBeCloseTo(100);
}

/** Trechos das linhas de saldo (M, H e V), lidos do próprio desenho: [x1, y1, x2, y2]. */
function trechos(html: string): [number, number, number, number][] {
  return [...html.matchAll(/<path d="([^"]+)" class="[^"]*_(?:realizado|previsto|cenario)_/g)].flatMap((m) => {
    let [px, py] = [0, 0];
    return [...m[1]!.matchAll(/([MHV])([\d.-]+)(?:,([\d.-]+))?/g)].flatMap(([, c, a, b]): [number, number, number, number][] => {
      const antes = [px, py];
      if (c === 'M') [px, py] = [Number(a), Number(b)];
      else if (c === 'H') px = Number(a);
      else py = Number(a);
      return c === 'M' ? [] : [[antes[0]!, antes[1]!, px, py]];
    });
  });
}

const diasDoMes = (n: number, saldo: (i: number) => number, realizadosAte = Math.floor(n / 3)): PontoDoGrafico[] =>
  Array.from({ length: n }, (_, i) => ({ data: adicionarDias('2026-12-01', i), saldo: saldo(i), realizado: i <= realizadosAte }));

describe('saldo do mês', () => {
  const casos: [string, PontoDoGrafico[]][] = [
    ['um dia', diasDoMes(1, () => 50000)],
    ['mês inteiro', diasDoMes(31, (i) => 880000 + (i > 4 ? 520000 : 0) - i * 3000)],
    ['valores altos', diasDoMes(31, (i) => 9_900_000_000 - i * 1_000_000)],
    ['centavos', diasDoMes(31, (i) => 1 + (i % 7) * 14)],
    ['negativo', diasDoMes(31, (i) => 200000 - i * 15000)],
    ['tudo zero', diasDoMes(31, () => 0)],
  ];
  it.each(casos)('%s', (_, pontos) => {
    const props = { pontos, hoje: pontos[Math.floor(pontos.length / 3)]!.data, rotulo: 'Saldo', legenda: true };
    const html = renderToStaticMarkup(createElement(GraficoDeSaldo, props));
    conferir(html, leituraDe(GraficoDeSaldo(props)));
    eixoCoerente(html);
  });

  it('centavos ganham duas casas no eixo', () => {
    const html = renderToStaticMarkup(createElement(GraficoDeSaldo, { pontos: diasDoMes(31, (i) => 1 + (i % 7) * 14), rotulo: 'Saldo' }));
    expect(eixo(html).map((m) => m.texto)).toContain('0,50');
  });

  it('o saldo do fim do mês fica rente ao último ponto e sai de cima do rótulo do dia mais apertado', () => {
    // Sem destaque: embaixo, porque a linha chega de cima no último quarto.
    expect(lugarDoRotuloFinal([35, 35, 38])).toEqual({ y: 38, abaixo: true });
    expect(lugarDoRotuloFinal([40, 38])).toEqual({ y: 38, abaixo: false });
    // Painel de 4/12/2026 a 390 px: R$ 9.341,57 no fim, R$ 9.700,00 antes e o dia mais apertado a R$ 8.810,28,
    // num eixo até R$ 15 mil. Embaixo do fim, cobriria o rótulo do destaque; vai para cima do trecho.
    const y = (reais: number) => ((15000 - reais) / 15000) * 100;
    expect(lugarDoRotuloFinal([y(9700), y(9700), y(9341.57)], [{ y: y(8810.28), acima: false }])).toEqual({ y: y(9700), abaixo: false });
    // Sem lugar perto do ponto que não cruze o destaque: o rótulo sai.
    expect(lugarDoRotuloFinal([10, 90, 50], [{ y: 52, acima: false }])).toBeNull();
    // Destaque em cima do ponto a 90% e fim do mês a 72%: a 320 px o rótulo do destaque tem duas linhas
    // e sobe até 64,4%, então a posição rente (58,7% a 68,7%) o cruzaria.
    expect(lugarDoRotuloFinal([72], [{ y: 90, acima: true }])).not.toEqual({ y: 72, abaixo: false });
  });

  describe('nenhum degrau atravessa o saldo do fim do mês, nem no plano mais estreito (186 px por 180)', () => {
    /** Retângulo do rótulo final em % do plano, ou null se ele não aparece. */
    function retanguloDoRotulo(html: string) {
      const r = html.match(/style="--x:\s*100%;--y:\s*([\d.]+)%"( data-abaixo="true")?>([^<]+)<\/span>/);
      if (!r) return null;
      const y = Number(r[1]);
      const [de, ate] = r[2] ? [y + 6 / 1.8, y + 28 / 1.8] : [y - 28 / 1.8, y - 6 / 1.8];
      return { x: 100 - ((r[3]!.length * 6.5 + 16) / 186) * 100, de, ate };
    }
    const salario = (dia: number) => diasDoMes(31, (i) => 500000 - i * 7000 + (i >= dia - 1 ? 680000 : 0), 6);
    const negativo = diasDoMes(31, (i) => 180000 - i * 14000 + (i > 20 ? 300000 : 0), 3);
    const casos: [string, PontoDoGrafico[], number?][] = [
      ['salário no dia 30, fim a 3% do topo', salario(30), 27],
      ['salário no dia 29', salario(29), 27],
      ['fica negativo, com o degrau do dia 22', negativo, 20],
      ['centavos em serra', diasDoMes(31, (i) => 1 + (i % 7) * 14)],
    ];
    it.each(casos)('%s', (_, pontos, apertado) => {
      const destaque = apertado === undefined ? null : { data: pontos[apertado]!.data, saldo: pontos[apertado]!.saldo, rotulo: 'Dia mais apertado' };
      const html = renderToStaticMarkup(createElement(GraficoDeSaldo, { pontos, hoje: pontos[6]!.data, rotulo: 'Saldo', destaque }));
      const rotulo = retanguloDoRotulo(html);
      if (!rotulo) return;
      for (const [x1, y1, x2, y2] of trechos(html)) {
        const cruza = Math.max(x1, x2) > rotulo.x && Math.max(y1, y2) > rotulo.de && Math.min(y1, y2) < rotulo.ate;
        expect(cruza, `trecho ${[x1, y1, x2, y2]} sob o rótulo ${JSON.stringify(rotulo)}`).toBe(false);
      }
    });

    it('com a linha descendo até o fim, o rótulo continua embaixo do último ponto', () => {
      const html = renderToStaticMarkup(createElement(GraficoDeSaldo, { pontos: diasDoMes(31, (i) => 900000 - i * 10000), rotulo: 'Saldo' }));
      expect(retanguloDoRotulo(html)).not.toBeNull();
      expect(html).toMatch(/data-abaixo="true">R\$/);
    });
  });

  it('o fim do mês com o mesmo valor do dia mais apertado não repete o rótulo', () => {
    const comFim = (fim: number) => {
      const pontos = diasDoMes(31, (i) => (i < 25 ? 900000 - i * 10000 : i === 30 ? fim : 650000));
      return renderToStaticMarkup(
        createElement(GraficoDeSaldo, { pontos, rotulo: 'Saldo', destaque: { data: pontos[25]!.data, saldo: 650000, rotulo: 'Dia mais apertado: R$ 6.500,00' } }),
      );
    };
    const rotuloFinal = /style="--x:\s*100%;--y:\s*[\d.]+%"(?: data-abaixo="true")?>R\$/;
    expect(comFim(650000)).not.toMatch(rotuloFinal);
    expect(comFim(660000)).toMatch(rotuloFinal);
  });

  it('o fim que repete o dia mais apertado só sai na largura em que o rótulo dele aparece', () => {
    const comDestaqueEm = (pontos: PontoDoGrafico[], dia: number) =>
      renderToStaticMarkup(
        createElement(GraficoDeSaldo, { pontos, rotulo: 'Saldo', destaque: { data: pontos[dia]!.data, saldo: pontos[dia]!.saldo, rotulo: 'Dia mais apertado: R$ 0,00' } }),
      );
    const lugares = (html: string) => html.match(/data-estreito="(\w+)" data-largo="(\w+)"/)!.slice(1);
    const rotuloFinal = (html: string) => html.match(/class="[^"]*_rotuloFinal_[^"]*"( data-so-no="(\w+)")? style/);
    // Patamar rente à base até o fim do mês: o rótulo do destaque não tem lugar em largura nenhuma, e o do fim fica nas duas.
    const patamar = comDestaqueEm(diasDoMes(31, (i) => (i < 14 ? 900000 - i * 55000 : 120000)), 14);
    expect(lugares(patamar)).toEqual(['nenhum', 'nenhum']);
    expect(rotuloFinal(patamar)).not.toBeNull();
    expect(rotuloFinal(patamar)![2]).toBeUndefined();
    // No fundo do plano o rótulo do destaque só cabe no gráfico largo: o do fim fica só no estreito.
    const fundo = comDestaqueEm(diasDoMes(31, (i) => (i < 5 ? 400000 : 0)), 20);
    expect(lugares(fundo)).toEqual(['nenhum', 'acima']);
    expect(rotuloFinal(fundo)?.[2]).toBe('estreito');
  });

  describe('o rótulo do dia mais apertado não cobre nenhuma linha, no celular (186 px) nem no gráfico largo (400 px)', () => {
    /** Lugar e retângulo do rótulo em % do plano de `largura` por `alturaDoPlano` px, como o CSS o desenha; null se não aparece. */
    function retanguloDoDestaque(html: string, variante: 'estreito' | 'largo', alturaDoPlano = 180) {
      const r = html.match(/style="--x:\s*([\d.]+)%;--y:\s*([\d.]+)%;--p:\s*([\d.]+)" data-estreito="(\w+)" data-largo="(\w+)">([^<]+)<\/span>/);
      expect(r, 'rótulo do destaque no HTML').not.toBeNull();
      const [x, y, lugar, texto] = [Number(r![1]), Number(r![2]), variante === 'estreito' ? r![4]! : r![5]!, r![6]!];
      if (lugar === 'nenhum') return { lugar, ret: null };
      const largura = variante === 'estreito' ? PLANO_ESTREITO : PLANO_LARGO;
      const fracao = Math.min(1, (texto.length * 7 + 16) / largura);
      const px = 100 / alturaDoPlano;
      const altura = (4 + 18 * Math.ceil((texto.length * 7) / (largura - 16))) * px;
      const [de, ate] = lugar === 'abaixo' ? [y + 9 * px, y + 9 * px + altura] : [y - 9 * px - altura, y - 9 * px];
      return { lugar, ret: { esquerda: x * (1 - fracao), direita: x * (1 - fracao) + fracao * 100, de, ate } };
    }
    function semCruzar(html: string) {
      for (const variante of ['estreito', 'largo'] as const) {
        const { ret } = retanguloDoDestaque(html, variante);
        if (!ret) continue;
        expect(ret.de).toBeGreaterThanOrEqual(0);
        expect(ret.ate).toBeLessThanOrEqual(100.001);
        for (const [x1, y1, x2, y2] of trechos(html)) {
          const cruza = Math.max(x1, x2) > ret.esquerda && Math.min(x1, x2) < ret.direita && Math.max(y1, y2) > ret.de && Math.min(y1, y2) < ret.ate;
          expect(cruza, `${variante}: trecho ${[x1, y1, x2, y2]} sob ${JSON.stringify(ret)}`).toBe(false);
        }
      }
    }
    const saldoCom = (pontos: PontoDoGrafico[], dia: number) =>
      renderToStaticMarkup(
        createElement(GraficoDeSaldo, {
          pontos,
          hoje: pontos[2]!.data,
          rotulo: 'Saldo',
          destaque: { data: pontos[dia]!.data, saldo: pontos[dia]!.saldo, rotulo: `Dia mais apertado: R$ ${(pontos[dia]!.saldo / 100).toFixed(2)}` },
        }),
      );
    const projecaoCom = (hoje: string, ate: string, pontos: { data: string; saldo: number }[], outra?: { data: string; saldo: number }[]) => {
      const menor = pontos.reduce((a, b) => (b.saldo < a.saldo ? b : a));
      return renderToStaticMarkup(
        createElement(GraficoDaProjecao, {
          hoje,
          ate,
          series: [{ nome: 'Projeção', pontos, estilo: 'previsto' }, ...(outra ? [{ nome: 'Com as hipóteses', pontos: outra, estilo: 'cenario' as const }] : [])],
          destaque: { ...menor, rotulo: `Dia mais apertado: R$ ${(menor.saldo / 100).toFixed(2)}` },
          oculto: false,
          descricao: 'Saldo previsto.',
        }),
      );
    };
    // Doze meses parecidos com os da conta exemplo: o mês desce até o salário, e cada salário sobe o patamar.
    const hoje = '2026-12-04';
    const dozeMeses = Array.from({ length: 120 }, (_, k) => ({ data: adicionarDias(hoje, k * 3), saldo: 1500000 - ((k * 3) % 30) * 20000 + Math.floor((k * 3) / 30) * 250000 }));
    const negativo = diasDoMes(31, (i) => 180000 - i * 14000 + (i > 20 ? 300000 : 0), 3);

    it('doze meses da projeção', () => semCruzar(projecaoCom(hoje, '2027-11-30', dozeMeses)));
    it('doze meses com a outra linha passando abaixo do mínimo da projeção', () =>
      semCruzar(projecaoCom(hoje, '2027-11-30', dozeMeses, dozeMeses.map((p, k) => ({ ...p, saldo: p.saldo - 300000 + (k % 7) * 90000 })))));
    it('saldo que fica negativo, com o degrau do dia 22', () => semCruzar(saldoCom(negativo, 20)));
    it('mínimo isolado no meio de um mês plano', () => semCruzar(saldoCom(diasDoMes(31, (i) => (i === 20 ? 100000 : 400000)), 20)));

    it('no mínimo isolado, o rótulo sai no celular, onde tomaria o plano inteiro, e fica embaixo no largo', () => {
      // Eixo de 0 a R$ 4.000: o menor saldo, R$ 1.000, fica a 75% da altura, e o resto do mês no topo.
      const html = saldoCom(diasDoMes(31, (i) => (i === 20 ? 100000 : 400000)), 20);
      expect(retanguloDoDestaque(html, 'estreito').lugar).toBe('nenhum');
      expect(retanguloDoDestaque(html, 'largo').lugar).toBe('abaixo');
    });

    it('no fundo do plano, com o trecho sob o rótulo plano, ele sobe para cima do ponto', () => {
      const pontos = diasDoMes(31, (i) => (i < 5 ? 400000 : 0));
      const html = saldoCom(pontos, 20);
      expect(retanguloDoDestaque(html, 'largo').lugar).toBe('acima');
      // No celular o rótulo tomaria o plano inteiro, e o começo do mês, lá no alto, passaria por ele.
      expect(retanguloDoDestaque(html, 'estreito').lugar).toBe('nenhum');
      // Na projeção o destaque é o primeiro mínimo: R$ 1,00 no resto do mês o deixa no dia 20.
      const projecao = projecaoCom(pontos[0]!.data, pontos[30]!.data, pontos.map(({ data, saldo }, i) => ({ data, saldo: i === 20 ? 0 : saldo || 100 })));
      expect(retanguloDoDestaque(projecao, 'largo').lugar).toBe('acima');
    });

    describe('nem o valor no fim das linhas do simulador, que só aparece no gráfico largo', () => {
      /** Pílulas do fim das linhas em % do plano largo mais estreito (400 px) de `alturaDoPlano` px: chave, vão, valor e respiro. */
      function rotulosFinais(html: string, alturaDoPlano = 180) {
        const px = 100 / alturaDoPlano;
        return [...html.matchAll(/_rotuloFinal_[^"]*" style="--y:\s*([\d.]+)%"( data-abaixo="true")?>.*?<\/span>([^<]+)<\/span>/g)].map((r) => {
          const y = Number(r[1]);
          const [de, ate] = r[2] ? [y + 6 * px, y + 28 * px] : [y - 28 * px, y - 6 * px];
          return { texto: r[3]!, esquerda: 100 - ((r[3]!.length * 7 + 40) / PLANO_LARGO) * 100, direita: 100, de, ate };
        });
      }
      /** O círculo de 10 px do dia mais apertado, no mesmo plano. */
      function pontoDoDestaque(html: string, alturaDoPlano: number) {
        const p = html.match(/_destaque_[^"]*" style="--x:\s*([\d.]+)%;--y:\s*([\d.]+)%"/);
        expect(p, 'ponto do destaque no HTML').not.toBeNull();
        const [x, y, raio] = [Number(p![1]), Number(p![2]), 5];
        return { esquerda: x - (raio / PLANO_LARGO) * 100, direita: x + (raio / PLANO_LARGO) * 100, de: y - (raio / alturaDoPlano) * 100, ate: y + (raio / alturaDoPlano) * 100 };
      }
      type Retangulo = { esquerda: number; direita: number; de: number; ate: number };
      const cruzam = (a: Retangulo, b: Retangulo) => a.esquerda < b.direita && b.esquerda < a.direita && a.de < b.ate && b.de < a.ate;
      const queSobe = (data: string) => 300000 + (31 - separarData(data).dia) * 20000 + separarData(data).mes * 1000;
      const queDesce = (data: string) => 1500000 - separarData(data).dia * 15000;
      /** O simulador marca o dia mais apertado do cenário: a projeção `base` com cada movimento do seu dia em diante. */
      const simulador = (ate: string, movimentos: [string, number][], base = queSobe) => {
        const hoje = '2026-12-07';
        const projecao = Array.from({ length: diferencaEmDias(hoje, ate) + 1 }, (_, i) => {
          const data = adicionarDias(hoje, i);
          return { data, saldo: base(data) };
        });
        const cenario = projecao.map((p) => ({ ...p, saldo: p.saldo + movimentos.reduce((soma, [dia, valor]) => soma + (p.data >= dia ? valor : 0), 0) }));
        const menor = cenario.reduce((a, b) => (b.saldo < a.saldo ? b : a));
        const html = renderToStaticMarkup(
          createElement(GraficoDaProjecao, {
            hoje,
            ate,
            series: [
              { nome: 'Projeção', pontos: projecao, estilo: 'previsto' },
              { nome: 'Com as hipóteses', pontos: cenario, estilo: 'cenario' },
            ],
            destaque: { ...menor, rotulo: `Dia mais apertado: ${textoDoValor(menor.saldo)}` },
            oculto: false,
            descricao: 'Saldo dia a dia.',
          }),
        );
        return { html, menor: textoDoValor(menor.saldo) };
      };
      const casos: [string, string, [string, number][], ((data: string) => number)?][] = [
        ...['2026-12-31', '2027-02-28'].flatMap((ate) =>
          [-800000, -500000, -300000, -150000, 500000, 1050000].flatMap((valor) =>
            Array.from({ length: 8 }, (_, k): [string, string, [string, number][]] => [`até ${ate}, movimento de ${valor} em ${adicionarDias(ate, -k)}`, ate, [[adicionarDias(ate, -k), valor]]]),
          ),
        ),
        // A 220 px: o rótulo do destaque embaixo do ponto e o do fim em cima do dele, a menos de 15 px a 180, se cruzavam.
        ['receita de R$ 8.000,00 em 22/12 num mês que desce', '2026-12-31', [['2026-12-22', 800000]], queDesce],
        // O fim do cenário, embaixo da linha, ficava sob o ponto do dia mais apertado, pintado depois e por cima do valor.
        ['gasto de R$ 9.000,00 em 29/12 e receita de R$ 2.500,00 no último dia', '2026-12-31', [['2026-12-29', -900000], ['2026-12-31', 250000]]],
      ];

      it.each(casos)('%s', (_, ate, movimentos, base) => {
        const { html, menor } = simulador(ate, movimentos, base);
        // O plano largo tem 180 px de altura e, a partir de 900 px de tela, 220.
        for (const altura of ALTURAS_DO_PLANO) {
          const { ret } = retanguloDoDestaque(html, 'largo', altura);
          const ponto = pontoDoDestaque(html, altura);
          const finais = rotulosFinais(html, altura);
          for (const [i, f] of finais.entries()) {
            expect(f.de, `${f.texto} dentro do plano`).toBeGreaterThanOrEqual(0);
            expect(f.ate, `${f.texto} dentro do plano`).toBeLessThanOrEqual(100.001);
            for (const outro of finais.slice(i + 1)) expect(cruzam(f, outro), `${altura} px: ${f.texto} sob ${outro.texto}`).toBe(false);
            expect(cruzam(f, ponto), `${altura} px: ${f.texto} sob o ponto ${JSON.stringify(ponto)}`).toBe(false);
            if (!ret) continue;
            // O valor do dia mais apertado já está escrito no rótulo dele.
            expect(f.texto, 'fim que repete o destaque').not.toBe(menor);
            expect(cruzam(f, { esquerda: ret.esquerda, direita: ret.direita, de: ret.de, ate: ret.ate }), `${altura} px: ${f.texto} sob ${JSON.stringify(ret)}`).toBe(false);
          }
        }
      });

      it('o gasto no último dia leva a linha do cenário ao dia mais apertado: o fim dela sai e o rótulo do destaque fica', () => {
        const { html, menor } = simulador('2026-12-31', [['2026-12-31', -150000]]);
        expect(retanguloDoDestaque(html, 'largo').lugar).not.toBe('nenhum');
        expect(rotulosFinais(html).map((f) => f.texto)).not.toContain(menor);
      });
    });
  });

  it('o rótulo do dia mais apertado leva o x do ponto em --p, que o prende ao plano em qualquer dia', () => {
    const pontos = diasDoMes(31, (i) => 900000 + Math.abs(i - 15) * 1000);
    const html = renderToStaticMarkup(
      createElement(GraficoDeSaldo, { pontos, hoje: pontos[2]!.data, rotulo: 'Saldo', destaque: { data: pontos[15]!.data, saldo: pontos[15]!.saldo, rotulo: 'Dia mais apertado: R$ 9.000,00' } }),
    );
    const rotulo = html.match(/style="--x:\s*([\d.]+)%;--y:\s*[\d.]+%;--p:\s*([\d.]+)"[^>]*>Dia mais apertado/);
    expect(rotulo).not.toBeNull();
    expect(Number(rotulo![2])).toBeCloseTo(Number(rotulo![1]));
    expect(Number(rotulo![2])).toBeCloseTo(50);
  });

  it('valores ocultos somem do desenho, da legenda e do resumo', () => {
    const pontos = diasDoMes(31, (i) => 200000 - i * 15000);
    const html = renderToStaticMarkup(
      createElement(GraficoDeSaldo, { pontos, hoje: pontos[5]!.data, oculto: true, rotulo: 'Saldo', destaque: { data: pontos[30]!.data, saldo: -250000, rotulo: 'Dia mais apertado' } }),
    );
    expect(html).not.toMatch(VALOR_NA_TELA);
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
    const colunas = { rotulo: 'Colunas', meses: ['2026-11', '2026-12'], series: [{ nome: 'Receitas', cor: 'var(--entrada)', valores: [520000, 0] }, { nome: 'Despesas', cor: 'var(--borda-controle)', valores: [-31460, 480000] }], oculto: true, children: null };
    soSinais(leituraDe(GraficoDeColunas(colunas)));
    // Sem ocultar, os valores continuam inteiros.
    expect(leituraDe(GraficoDeSaldo({ pontos, rotulo: 'Saldo' }))![0]!.series[0]!.valor).toBe(200000);
  });
});

describe('projeção', () => {
  const hoje = '2026-12-04';
  const serie = (ate: string, passo: number, saldo: (i: number) => number): SerieDoGrafico['pontos'] => {
    const pontos = [];
    for (let i = 0, d = hoje; d <= ate; i += passo, d = adicionarDias(hoje, i)) pontos.push({ data: d, saldo: saldo(i) });
    return pontos;
  };

  it('um dia só (hoje é o último do período)', () => {
    const props = { hoje: '2026-12-31', ate: '2026-12-31', series: [{ nome: 'Previsto', pontos: [{ data: '2026-12-31', saldo: 120000 }], estilo: 'previsto' as const }], oculto: false, descricao: 'Saldo previsto.' };
    const html = renderToStaticMarkup(createElement(GraficoDaProjecao, props));
    conferir(html, leituraDe(GraficoDaProjecao(props)));
    expect(leituraDe(GraficoDaProjecao(props))).toHaveLength(1);
  });

  it('doze meses, duas séries, com saldo negativo: um ponto de leitura por dia', () => {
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
    expect(leitura).toHaveLength(362);
    expect(leitura[0]!.nota!.map((n) => n.replace(/\s/g, ' '))).toEqual(['+R$ 5.200,00 Salário']);
    expect(leitura[0]!.detalhes).toEqual([{ nome: 'Diferença', valor: -50000, sinal: 'sempre' }]);
    // Os pontos de fim de mês saem em horizontes longos.
    expect(html).not.toMatch(/fimDoMes/);
  });

  it('valores ocultos somem também dos rótulos no fim das linhas', () => {
    const ate = '2027-02-28';
    const props = {
      hoje,
      ate,
      series: [
        { nome: 'Projeção', pontos: serie(ate, 10, () => 900000), estilo: 'previsto' as const },
        { nome: 'Com as hipóteses', pontos: serie(ate, 10, () => 100000), estilo: 'cenario' as const },
      ],
      oculto: true,
      descricao: 'Saldo dia a dia.',
    };
    expect(renderToStaticMarkup(createElement(GraficoDaProjecao, props))).not.toMatch(VALOR_NA_TELA);
  });

  it('o resumo para o leitor de tela chama o menor saldo de dia mais apertado, como o resto da tela', () => {
    const ate = '2027-02-28';
    const props = {
      hoje,
      ate,
      series: [
        { nome: 'Projeção', pontos: serie(ate, 10, (i) => 900000 - i * 1000), estilo: 'previsto' as const },
        { nome: 'Com as hipóteses', pontos: serie(ate, 10, (i) => 800000 - i * 1000), estilo: 'cenario' as const },
      ],
      oculto: false,
      descricao: 'Saldo dia a dia.',
    };
    const resumo = renderToStaticMarkup(createElement(GraficoDaProjecao, props)).match(/<figcaption[^>]*>([^<]*)<\/figcaption>/)![1]!;
    expect(resumo).not.toMatch(/menor saldo/i);
    expect(resumo.match(/dia mais apertado, R\$/g)).toHaveLength(2);
  });
});

describe('colunas dos relatórios', () => {
  const meses = (n: number) => Array.from({ length: n }, (_, i) => adicionarMesesAoMes('2026-01', i));
  const casos: [string, number, number[][], boolean][] = [
    ['doze meses agrupados', 12, [Array.from({ length: 12 }, (_, i) => 500000 + i * 10000), Array.from({ length: 12 }, (_, i) => 300000 - i * 1000)], false],
    ['um mês zerado no meio', 6, [[100, 200, 0, 400, 500, 600], [50, 50, 0, 50, 50, 50]], false],
    ['estorno maior que o gasto', 4, [[100000, 0, 50000, 20000], [-30000, -80000, 10000, 0]], true],
    ['oito cartões', 6, Array.from({ length: 8 }, (_, k) => Array.from({ length: 6 }, (_, i) => (i + k) * 1000)), true],
    ['meio real ao lado de cinquenta mil', 3, [[50, 5_000_000, 70], [5_000_000, 50, 0]], false],
    ['tudo zero', 3, [[0, 0, 0], [0, 0, 0]], false],
  ];
  it.each(casos)('%s', (_, n, valores, empilhado) => {
    const props = {
      rotulo: 'Colunas',
      meses: meses(n),
      series: valores.map((v, k) => ({ nome: `Série ${k}`, cor: 'var(--entrada)', valores: v })),
      empilhado,
      parcial: { mes: meses(n).at(-1)!, nota: 'até hoje' },
      oculto: false,
      children: null,
    };
    const html = renderToStaticMarkup(createElement(GraficoDeColunas, props));
    const leitura = leituraDe(GraficoDeColunas(props));
    conferir(html, leitura);
    eixoCoerente(html);
    expect(leitura).toHaveLength(n);
    expect(leitura!.at(-1)!.titulo).toMatch(/até hoje$/);
    // A altura de uma barra nunca é negativa: o mínimo é 0 ou 2 px.
    expect(html).not.toMatch(/height:max\(-/);
    // Mais de seis meses: a forma em linhas existe para o contêiner estreito.
    expect(html.includes('<ol')).toBe(n > 6);
  });

  it('em cores forçadas, três séries seguidas têm três padrões, na barra, na chave do resumo e na linha por mês', () => {
    const props = {
      rotulo: 'Colunas',
      meses: meses(8),
      series: Array.from({ length: 4 }, (_, k) => ({ nome: `Série ${k}`, cor: 'x', valores: Array.from({ length: 8 }, () => 1000) })),
      empilhado: true,
      oculto: false,
      children: null,
    };
    const html = renderToStaticMarkup(createElement(GraficoDeColunas, props));
    const padroes = (classe: RegExp) => [...html.matchAll(new RegExp(`${classe.source}[^>]*data-serie="(\\d)"`, 'g'))].map((m) => m[1]);
    // A pilha de um mês, a legenda e a pilha deitada do contêiner estreito, na ordem das séries; a quarta repete a primeira.
    expect(padroes(/class="[^"]*_barra_[^"]*"/).slice(0, 4)).toEqual(['0', '1', '2', '0']);
    expect(padroes(/data-amostra="bloco"/).slice(0, 4)).toEqual(['0', '1', '2', '0']);
    expect([...html.matchAll(/<span data-serie="(\d)" style="flex-grow/g)].map((m) => m[1]).slice(0, 4)).toEqual(['0', '1', '2', '0']);
  });

  it('abaixo do zero nas colunas é estorno: sem a faixa de alerta, que fica para o saldo e o patrimônio', () => {
    const props = { rotulo: 'Colunas', meses: meses(3), series: [{ nome: 'Despesas', cor: 'x', valores: [100000, -30000, 50000] }], oculto: false, children: null };
    expect(renderToStaticMarkup(createElement(GraficoDeColunas, props))).not.toMatch(/faixaNegativa/);
    const linha = { rotulo: 'Patrimônio', meses: meses(3), valores: [100000, -30000, 50000], oculto: false, children: null };
    expect(renderToStaticMarkup(createElement(GraficoDeLinha, linha))).toMatch(/faixaNegativa/);
  });

  describe('eixo dos meses', () => {
    const rotulos = (de: string, n: number, atual: string) => {
      const m = Array.from({ length: n }, (_, i) => adicionarMesesAoMes(de, i));
      const props = { rotulo: 'Colunas', meses: m, series: [{ nome: 'Despesas', cor: 'x', valores: m.map(() => 1) }], parcial: { mes: atual, nota: 'até hoje' }, oculto: false, children: null };
      const eixo = renderToStaticMarkup(createElement(GraficoDeColunas, props)).match(/eixoDosMeses[^>]*>(.*?)<\/div>/)![1]!;
      return [...eixo.matchAll(/<span>([^<]*)(?:<small>([^<]*)<\/small>)?<\/span>/g)].map((r) => [r[1]!.replace(/\s/g, ' '), r[2] ?? '']);
    };

    it('janeiro como mês atual: o ano vai junto do mês ("jan 27") e a segunda linha fica só com "até hoje"', () => {
      expect(rotulos('2026-08', 6, '2027-01')).toEqual([['ago 26', ''], ['set', ''], ['out', ''], ['nov', ''], ['dez', ''], ['jan 27', 'até hoje']]);
    });

    it('doze meses a partir de dezembro: o ano fica só no janeiro seguinte, para "dez 25" não encostar em "jan 26"', () => {
      const r = rotulos('2025-12', 12, '2026-11');
      expect(r.slice(0, 3)).toEqual([['dez', ''], ['jan 26', ''], ['fev', '']]);
      expect(r.at(-1)).toEqual(['nov', 'até hoje']);
    });
  });

  it('um mês só: os totais, sem plano', () => {
    const props = { rotulo: 'Colunas', meses: ['2026-12'], series: [{ nome: 'Receitas', cor: 'x', valores: [100] }], oculto: false, children: null };
    const html = renderToStaticMarkup(createElement(GraficoDeColunas, props));
    expect(html).toContain('O gráfico aparece a partir de dois meses com registros.');
    expect(html).not.toMatch(/aria-roledescription/);
  });

  it('patrimônio negativo e mês atual vazado', () => {
    const props = {
      rotulo: 'Patrimônio',
      meses: meses(5),
      valores: [-500000, -420000, -300000, -350000, -120000],
      composicao: [{ nome: 'Contas', valores: [1, 2, 3, 4, 5] }],
      parcial: { mes: meses(5).at(-1)!, nota: 'hoje' },
      oculto: false,
      children: null,
    };
    const html = renderToStaticMarkup(createElement(GraficoDeLinha, props));
    conferir(html, leituraDe(GraficoDeLinha(props)));
    eixoCoerente(html);
    expect(html).toContain('data-parcial="true"');
    expect(leituraDe(GraficoDeLinha(props))![0]!.detalhes).toEqual([{ nome: 'Contas', valor: 1 }]);
  });
});
