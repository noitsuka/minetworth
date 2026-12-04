import type { CSSProperties, ReactNode } from 'react';
import { marcasDoEixo, rotuloCompacto } from '@/componentes/graficos/escala';
import { Valor, textoDoValor } from '@/componentes/valor';
import { formatarMes } from '@/dominio/datas';
import { ALTURA_DO_PLANO, caminhoDaBarra, ladoDoRotuloFinal, larguraDaColuna, segmentosDaColuna } from './geometria';
import estilos from './graficos.module.css';

export interface SerieMensal {
  nome: string;
  /** Valor CSS, como var(--entrada). */
  cor: string;
  /** Um valor por mês, na ordem dos meses. */
  valores: number[];
}

const formatoDoEixo = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short' });
const mesNoEixo = (mes: string) => formatoDoEixo.format(new Date(`${mes}-01T00:00:00Z`)).replace('.', '');
const somar = (valores: number[]) => valores.reduce((total, v) => total + v, 0);

function EixoY({ marcas, y }: { marcas: number[]; y: (valor: number) => number }) {
  return (
    <div className={estilos.eixoY}>
      {marcas.map((m) => (
        <span key={m} style={{ '--y': `${y(m)}%` } as CSSProperties}>
          {rotuloCompacto(m)}
        </span>
      ))}
    </div>
  );
}

function EixoX({ meses }: { meses: string[] }) {
  return (
    <div className={estilos.eixoX} data-denso={meses.length > 6 || undefined}>
      {meses.map((mes) => (
        <span key={mes}>{mesNoEixo(mes)}</span>
      ))}
    </div>
  );
}

/**
 * Colunas por mês, agrupadas ou empilhadas. Cada mês é um SVG próprio, com a largura das
 * barras em pixels: no celular elas encolhem, no desktop não engordam. Os rótulos são HTML
 * e os totais do período servem de legenda. A tabela equivalente vem em `children`.
 */
export function GraficoDeColunas({
  rotulo,
  meses,
  series,
  empilhado = false,
  oculto,
  extras,
  children,
}: {
  rotulo: string;
  meses: string[];
  series: SerieMensal[];
  empilhado?: boolean;
  oculto: boolean;
  /** Itens do resumo depois dos totais das séries, em pares dt/dd. */
  extras?: ReactNode;
  children: ReactNode;
}) {
  const doMes = (i: number) => series.map((s) => s.valores[i] ?? 0);
  const extremos = meses.flatMap((_, i) => {
    const v = doMes(i);
    return empilhado ? [somar(v.filter((n) => n < 0)), somar(v.filter((n) => n > 0))] : v;
  });
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...extremos), Math.max(...extremos));
  const proporcao = (valor: number) => (fim - valor) / (fim - inicio);
  const largura = larguraDaColuna(series.length, empilhado);

  return (
    <figure className={estilos.grafico}>
      <figcaption className="so-leitor">{rotulo}</figcaption>
      <dl className={estilos.resumo}>
        {series.map((s, i) => (
          // Dois cartões podem ter o mesmo nome.
          <div key={`${i}-${s.nome}`}>
            <dt>
              <span className={estilos.amostra} style={{ '--cor': s.cor } as CSSProperties} aria-hidden />
              {s.nome}
            </dt>
            <dd>
              <Valor centavos={somar(s.valores)} oculto={oculto} />
            </dd>
          </div>
        ))}
        {extras}
      </dl>
      <div className={estilos.area} style={{ '--meses': meses.length } as CSSProperties} aria-hidden>
        {!oculto && <EixoY marcas={marcas} y={(m) => proporcao(m) * 100} />}
        <div className={estilos.plano}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={estilos.grade}>
            {marcas.map((m) => (
              <line key={m} x1="0" x2="100" y1={proporcao(m) * 100} y2={proporcao(m) * 100} className={m === 0 ? estilos.base : estilos.linhaDaGrade} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <div className={estilos.colunas}>
            {meses.map((mes, i) => (
              <svg key={mes} viewBox={`0 0 ${largura} ${ALTURA_DO_PLANO}`} preserveAspectRatio="none" style={{ '--largura': `${largura}px` } as CSSProperties}>
                <title>{oculto ? formatarMes(mes) : `${formatarMes(mes)}: ${series.map((s, j) => `${s.nome} ${textoDoValor(doMes(i)[j]!)}`).join('; ')}`}</title>
                {segmentosDaColuna(doMes(i), empilhado, (v) => proporcao(v) * ALTURA_DO_PLANO).map((segmento) => (
                  <path key={segmento.serie} d={caminhoDaBarra(segmento)} style={{ fill: series[segmento.serie]!.cor }} />
                ))}
              </svg>
            ))}
          </div>
        </div>
        <EixoX meses={meses} />
      </div>
      <details className={estilos.detalhes}>
        <summary>Ver os valores em tabela</summary>
        {children}
      </details>
    </figure>
  );
}

/**
 * Uma série mensal em linha, com um ponto em cada fim de mês e o último valor escrito. O
 * zero entra no eixo; abaixo dele a faixa fica marcada, como no saldo do painel.
 */
export function GraficoDeLinha({ rotulo, meses, valores, oculto }: { rotulo: string; meses: string[]; valores: number[]; oculto: boolean }) {
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...valores), Math.max(...valores));
  const x = (i: number) => ((i + 0.5) / meses.length) * 100;
  const y = (valor: number) => ((fim - valor) / (fim - inicio)) * 100;
  const temNegativo = inicio < 0;
  const ultimo = valores.length - 1;
  const caminho = valores.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join('');
  const posicao = (i: number) => ({ '--x': `${x(i)}%`, '--y': `${y(valores[i]!)}%` }) as CSSProperties;

  return (
    <figure className={estilos.grafico}>
      <figcaption className="so-leitor">{rotulo}</figcaption>
      <div className={estilos.area} style={{ '--meses': meses.length } as CSSProperties} aria-hidden>
        {!oculto && <EixoY marcas={marcas} y={y} />}
        <div className={estilos.plano}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={estilos.grade}>
            {marcas.map((m) => (
              <line
                key={m}
                x1="0"
                x2="100"
                y1={y(m)}
                y2={y(m)}
                className={m !== 0 ? estilos.linhaDaGrade : temNegativo ? estilos.zero : estilos.base}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {temNegativo && <rect x="0" y={y(0)} width="100" height={100 - y(0)} className={estilos.faixaNegativa} />}
            <path d={caminho} className={estilos.linha} vectorEffect="non-scaling-stroke" />
          </svg>
          {meses.map((mes, i) => (
            <span key={mes} className={estilos.ponto} style={posicao(i)} title={oculto ? formatarMes(mes) : `${formatarMes(mes)}: ${textoDoValor(valores[i]!)}`} />
          ))}
          {!oculto && (
            <span className={estilos.rotuloFinal} style={posicao(ultimo)} data-lado={ladoDoRotuloFinal(valores, y)}>
              {textoDoValor(valores[ultimo]!)}
            </span>
          )}
        </div>
        <EixoX meses={meses} />
      </div>
    </figure>
  );
}

/** Barra de uma linha de tabela: base reta à esquerda e ponta arredondada, recortada quando é curta. */
export function BarraHorizontal({ proporcao, cor }: { proporcao: number; cor: string }) {
  return (
    <svg className={estilos.barraHorizontal} aria-hidden>
      <svg width={`${proporcao * 100}%`} height="100%">
        <rect width="100%" height="100%" rx="4" style={{ fill: cor }} />
        <rect width="4" height="100%" style={{ fill: cor }} />
      </svg>
    </svg>
  );
}

/** Tabela de valores por mês: a equivalente acessível dos gráficos. */
export function TabelaPorMes({
  titulo,
  colunas,
  linhas,
  oculto,
  mesAtual,
  notaDoMesAtual = 'até hoje',
}: {
  titulo: string;
  colunas: { nome: string; sinal?: 'sempre' }[];
  linhas: { mes: string; valores: number[] }[];
  oculto: boolean;
  mesAtual: string;
  /** null: o mês atual já vem completo, como a fatura com as cobranças previstas. */
  notaDoMesAtual?: string | null;
}) {
  return (
    // Rola na horizontal no celular; o foco pelo teclado deixa rolar sem mouse.
    <div className={estilos.rolagem} tabIndex={0} role="group" aria-label={titulo}>
      <table className={estilos.tabela}>
        <caption className="so-leitor">{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">Mês</th>
            {colunas.map((c, i) => (
              <th key={`${i}-${c.nome}`} scope="col">
                {c.nome}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map(({ mes, valores }) => (
            <tr key={mes}>
              {/* Rótulo curto: no celular, a coluna fixa do mês não pode tomar a largura dos valores. */}
              <th scope="row">
                {mesNoEixo(mes)} {mes.slice(0, 4)}
                {mes === mesAtual && notaDoMesAtual && `, ${notaDoMesAtual}`}
              </th>
              {colunas.map((c, i) => (
                <td key={`${i}-${c.nome}`}>
                  <Valor centavos={valores[i] ?? 0} sinal={c.sinal} oculto={oculto} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
