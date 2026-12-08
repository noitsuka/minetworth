'use client';

import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Valor, textoDoValor } from '../valor';
import estilos from './leitura-do-grafico.module.css';
import { type Amostra, Chave } from './plano';

export interface SerieNaLeitura {
  nome: string;
  valor: number;
  /** Posição do ponto no plano, de 0 a 100 a partir do topo. Sem ela, a série não ganha ponto no cursor. */
  y?: number;
  amostra: Amostra;
  cor: string;
  /** Posição na legenda, quando a leitura lista as séries em outra ordem (a pilha, de cima para baixo). */
  posicao?: number;
  /** 'sempre' escreve o "+" no positivo, quando a série costuma ser negativa e o sinal muda o sentido. */
  sinal?: 'sempre';
}

export interface DetalheNaLeitura {
  nome: string;
  valor: number;
  sinal?: 'sempre';
}

export interface PontoDaLeitura {
  /** Posição no plano, de 0 a 100. */
  x: number;
  titulo: string;
  series: SerieNaLeitura[];
  /** Abaixo das séries: diferença, total, composição. */
  detalhes?: DetalheNaLeitura[];
  /** Texto livre por último, como os movimentos do dia. */
  nota?: string[];
}

/** px entre a faixa do mês lido e o rótulo flutuante, que sem isso encostaria nela. */
const AR_DA_FAIXA = 8;

function texto(valor: number, oculto: boolean, sinal?: 'sempre') {
  if (!oculto) return textoDoValor(valor, 'BRL', sinal);
  return valor < 0 ? 'valor negativo oculto' : 'valor oculto';
}

function anuncio(p: PontoDaLeitura, oculto: boolean) {
  const valores = [...p.series.map((s) => `${s.nome}, ${texto(s.valor, oculto, s.sinal)}`), ...(p.detalhes ?? []).map((d) => `${d.nome}, ${texto(d.valor, oculto, d.sinal)}`)];
  return [`${p.titulo}: ${valores.join('; ')}`, ...(p.nota ?? [])].join('. ');
}

type Caixa = Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>;

/**
 * Se o ponteiro está na caixa ou no caminho até ela: o retângulo que vai do x do ponto lido, na altura
 * da caixa trazida para dentro do plano, até a caixa. Assim entra o vão ao lado do cursor, acima do
 * plano ou abaixo do eixo do tempo. Ali o ponteiro não troca o ponto nem fecha a caixa (WCAG 1.4.13).
 */
export function aCaminhoDaCaixa(ponteiro: { x: number; y: number }, plano: Caixa, caixa: Caixa, xDoPonto: number) {
  const y = Math.min(Math.max((caixa.top + caixa.bottom) / 2, plano.top), plano.bottom);
  return (
    ponteiro.x >= Math.min(caixa.left, xDoPonto) &&
    ponteiro.x <= Math.max(caixa.right, xDoPonto) &&
    ponteiro.y >= Math.min(caixa.top, y) &&
    ponteiro.y <= Math.max(caixa.bottom, y)
  );
}

/**
 * Enquanto a caixa está aberta: Esc a fecha com o foco em qualquer lugar, e o mouse, quando sai do
 * gráfico sem `ficar` (WCAG 1.4.13). Toque e caneta ficam de fora: fecham com um toque fora. Devolve a limpeza.
 */
export function fecharDeFora(pagina: EventTarget, fechar: () => void, ficar: (e: globalThis.PointerEvent) => boolean) {
  const tecla = (e: Event) => (e as globalThis.KeyboardEvent).key === 'Escape' && fechar();
  const ponteiro = (e: Event) => (e as globalThis.PointerEvent).pointerType === 'mouse' && !ficar(e as globalThis.PointerEvent) && fechar();
  pagina.addEventListener('keydown', tecla);
  pagina.addEventListener('pointermove', ponteiro);
  return () => {
    pagina.removeEventListener('keydown', tecla);
    pagina.removeEventListener('pointermove', ponteiro);
  };
}

/**
 * Leitura dos valores sobre o desenho que veio do servidor: cursor no ponto mais próximo do
 * ponteiro, rótulo flutuante com o valor primeiro, setas do teclado e arrasto no toque. O leitor
 * de tela ouve o ponto lido pela região educada; a tabela continua sendo a alternativa completa.
 */
export function LeituraDoGrafico({
  pontos,
  rotulo,
  forma,
  inicial,
  salto = 7,
  unidade = 'dia',
  larguraDaMarca = 0,
  oculto,
}: {
  pontos: PontoDaLeitura[];
  /** Nome do gráfico para o leitor de tela. */
  rotulo: string;
  /** linha: cursor e ponto em cada série; colunas: a faixa do mês fica clara e as outras esmaecem. */
  forma: 'linha' | 'colunas';
  /** Ponto que o teclado lê primeiro, como hoje. Sem ele, o último. */
  inicial?: number;
  /** Quantos pontos PageUp e PageDown pulam. */
  salto?: number;
  unidade?: 'dia' | 'mês';
  /** Largura do grupo de colunas de um mês, em px: o rótulo flutuante começa depois dela, sem cobrir a coluna lida. */
  larguraDaMarca?: number;
  oculto: boolean;
}) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const [falado, setFalado] = useState('');
  const peloTeclado = useRef(false);
  const peloToque = useRef(false);
  const raiz = useRef<HTMLDivElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const [lado, setLado] = useState<'direita' | 'esquerda'>('direita');
  /** Distância do topo do plano até a faixa, quando ela não cabe acima dele. */
  const [topoDaFaixa, setTopoDaFaixa] = useState<number | null>(null);

  // Só o teclado fala, 300 ms depois da última tecla: o ponteiro passaria por dezenas de pontos.
  useEffect(() => {
    if (ativo === null || !peloTeclado.current) return;
    const ponto = pontos[ativo];
    const espera = setTimeout(() => ponto && setFalado(anuncio(ponto, oculto)), 300);
    return () => clearTimeout(espera);
  }, [ativo, pontos, oculto]);

  // No toque, a leitura fica até um toque fora do gráfico.
  useEffect(() => {
    if (ativo === null || !peloToque.current) return;
    const fora = (e: globalThis.PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAtivo(null);
    };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [ativo]);

  const aCaminho = (e: { clientX: number; clientY: number }) => {
    const plano = raiz.current?.getBoundingClientRect();
    const desenho = caixa.current?.getBoundingClientRect();
    if (ativo === null || !plano || !desenho) return false;
    return aCaminhoDaCaixa({ x: e.clientX, y: e.clientY }, plano, desenho, plano.left + (pontos[ativo]!.x / 100) * plano.width);
  };
  // A caixa fica com o mouse no gráfico, nela ou a caminho dela, e com a leitura aberta pelo teclado.
  const ficar = useEffectEvent((e: globalThis.PointerEvent) => peloTeclado.current || !!raiz.current?.contains(e.target as Node) || aCaminho(e));
  useEffect(() => {
    if (ativo === null) return;
    return fecharDeFora(document, () => setAtivo(null), (e) => ficar(e));
  }, [ativo]);

  // Nas colunas, o mês lido vai para a área do gráfico (--mes-ativo): as barras dos outros meses esmaecem
  // no CSS do desenho, que vem do servidor. Um véu por cima delas esmaecia também a grade e a linha de base.
  useLayoutEffect(() => {
    const area = raiz.current?.parentElement;
    if (forma !== 'colunas' || ativo === null || !area) return;
    area.style.setProperty('--mes-ativo', String(ativo));
    return () => {
      area.style.removeProperty('--mes-ativo');
    };
  }, [ativo, forma]);

  // A caixa abre à direita do cursor e passa para a esquerda quando não cabe: a largura dela só se
  // sabe depois de desenhada. 12 px é o --espaco-3 entre o cursor e a caixa.
  useLayoutEffect(() => {
    const area = raiz.current;
    const desenho = caixa.current;
    if (ativo === null || !area || !desenho) return;
    const largura = area.clientWidth;
    const x = (pontos[ativo]!.x / 100) * largura;
    const afasta = forma === 'colunas' ? Math.min(larguraDaMarca / 2 + AR_DA_FAIXA, ((40 / pontos.length) * largura) / 100) : 0;
    const ocupa = afasta + 12 + desenho.offsetWidth;
    setLado(x + ocupa <= largura || (x - ocupa < 0 && largura - x >= x) ? 'direita' : 'esquerda');
    // Na faixa do contêiner estreito, acima do plano quando cabe na tela; senão, embaixo do eixo do
    // tempo (fim da grade do gráfico), acima da barra inferior fixa. Sem lugar nos dois, fica sobre o
    // próprio plano, inteira na tela: cobre parte do desenho, mas não some. 8 px é o --espaco-2.
    const altura = desenho.offsetHeight;
    const topo = area.getBoundingClientRect().top;
    const fimDaGrade = area.parentElement!.getBoundingClientRect().bottom;
    const barra = document.querySelector('nav[aria-label="Navegação principal"]')?.getBoundingClientRect();
    const limite = barra?.height ? barra.top : innerHeight;
    if (topo - altura - 8 >= 0) setTopoDaFaixa(null);
    else if (fimDaGrade + 8 + altura <= limite) setTopoDaFaixa(fimDaGrade + 8 - topo);
    else setTopoDaFaixa(Math.max(8, Math.min(topo, limite - 8 - altura)) - topo);
  }, [ativo, pontos, forma, larguraDaMarca]);

  if (pontos.length === 0) return null;

  const maisProximo = (e: PointerEvent<HTMLDivElement>) => {
    const caixa = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - caixa.left) / caixa.width) * 100;
    let melhor = 0;
    for (let i = 1; i < pontos.length; i++) if (Math.abs(pontos[i]!.x - x) < Math.abs(pontos[melhor]!.x - x)) melhor = i;
    return melhor;
  };

  const aoApontar = (e: PointerEvent<HTMLDivElement>) => {
    // Na caixa, ou com o mouse a caminho dela, o ponto lido fica.
    if (caixa.current?.contains(e.target as Node) || (e.pointerType === 'mouse' && aCaminho(e))) return;
    peloTeclado.current = false;
    peloToque.current = e.pointerType !== 'mouse';
    setAtivo(maisProximo(e));
  };

  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    const atual = ativo ?? inicial ?? pontos.length - 1;
    const ultimo = pontos.length - 1;
    const destino: Record<string, number> = {
      ArrowLeft: atual - 1,
      ArrowRight: atual + 1,
      PageUp: atual - salto,
      PageDown: atual + salto,
      Home: 0,
      End: ultimo,
    };
    if (e.key === 'Escape' && ativo !== null) {
      e.preventDefault();
      setAtivo(null);
      return;
    }
    if (!(e.key in destino)) return;
    e.preventDefault();
    peloTeclado.current = true;
    setAtivo(Math.min(Math.max(destino[e.key]!, 0), ultimo));
  };

  const ponto = ativo === null ? null : pontos[ativo]!;
  const meiaFaixa = 50 / pontos.length;

  return (
    <>
      <div
        ref={raiz}
        className={estilos.leitura}
        tabIndex={0}
        role="group"
        aria-roledescription="gráfico"
        aria-label={`${rotulo}. Use as setas para ler cada ${unidade}.`}
        onPointerDown={aoApontar}
        onPointerMove={(e) => (e.pointerType === 'mouse' || peloToque.current) && aoApontar(e)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && !aCaminho(e) && setAtivo(null)}
        onKeyDown={aoTeclar}
        onFocus={(e) => {
          if (!e.currentTarget.matches(':focus-visible')) return;
          peloTeclado.current = true;
          setAtivo(inicial ?? pontos.length - 1);
        }}
        onBlur={() => setAtivo(null)}
      >
        {ponto && (
          <div
            aria-hidden
            style={{ '--x': `${ponto.x}%`, '--afasta': forma === 'colunas' ? `min(${larguraDaMarca / 2 + AR_DA_FAIXA}px, ${meiaFaixa * 0.8}%)` : '0px' } as CSSProperties}
          >
            {forma === 'colunas' ? (
              <>
                {/* Atrás das barras do mês: a largura delas com respiro dos dois lados, sem passar do mês. */}
                <span
                  className={estilos.faixa}
                  style={{ width: `min(calc(${larguraDaMarca}px + 2 * var(--espaco-3)), calc(${meiaFaixa * 2}% - var(--espaco-2)))` }}
                />
              </>
            ) : (
              <span className={estilos.cursor} />
            )}
            {ponto.series.map(
              (s, i) =>
                s.y !== undefined && (
                  <span key={`${i}-${s.nome}`} className={estilos.marcador} style={{ '--y': `${s.y}%`, '--cor': s.cor } as CSSProperties} />
                ),
            )}
            <div
              ref={caixa}
              className={estilos.caixa}
              data-lado={lado}
              data-fora-de-cima={topoDaFaixa !== null || undefined}
              style={topoDaFaixa === null ? undefined : ({ '--topo-da-faixa': `${topoDaFaixa}px` } as CSSProperties)}
            >
              <p className={estilos.titulo}>{ponto.titulo}</p>
              <ul>
                {ponto.series.map((s, i) => (
                  <li key={`${i}-${s.nome}`}>
                    <Chave amostra={s.amostra} cor={s.cor} serie={s.posicao ?? i} />
                    <Valor centavos={s.valor} sinal={s.sinal} oculto={oculto} className={estilos.valor} />
                    <span className={estilos.nome}>{s.nome}</span>
                  </li>
                ))}
              </ul>
              {ponto.detalhes && ponto.detalhes.length > 0 && (
                <ul className={estilos.detalhes}>
                  {ponto.detalhes.map((d, i) => (
                    <li key={`${i}-${d.nome}`}>
                      <Valor centavos={d.valor} sinal={d.sinal} oculto={oculto} className={estilos.valor} />
                      <span className={estilos.nome}>{d.nome}</span>
                    </li>
                  ))}
                </ul>
              )}
              {ponto.nota && ponto.nota.length > 0 && (
                <ul className={estilos.nota}>
                  {ponto.nota.map((linha, i) => (
                    <li key={i}>{linha}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
      <p className="so-leitor" aria-live="polite">
        {falado}
      </p>
    </>
  );
}
