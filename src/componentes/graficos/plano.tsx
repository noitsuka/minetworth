import type { CSSProperties } from 'react';
import { rotulosDoEixo } from './escala';
import type { PontoDaLeitura } from './leitura-do-grafico';
import type { Nota as GeometriaDaNota, Vertical } from './notas';
import estilos from './plano.module.css';

/**
 * Com os valores ocultos, a leitura recebe só o sinal de cada número: a tela mostra "R$ ••••" com o
 * sinal, e o valor não vai para o HTML nem para os dados da página.
 */
export function semValores(pontos: PontoDaLeitura[]): PontoDaLeitura[] {
  const soSinal = <T extends { valor: number }>(v: T): T => ({ ...v, valor: Math.sign(v.valor) });
  return pontos.map((p) => ({ ...p, series: p.series.map(soSinal), detalhes: p.detalhes?.map(soSinal) }));
}

/** parcial: o mês que não terminou, claro e com contorno, como as barras dele; ponto: o círculo do dia mais apertado. */
export type Amostra = 'linha' | 'tracejado' | 'bloco' | 'parcial' | 'ponto';

/**
 * Coluna dos valores à esquerda do plano, nas colunas. O rótulo mais longo fica invisível e no fluxo,
 * para dar a largura da coluna; os outros ficam por cima, na altura de cada marca.
 */
export function EixoDeValores({ marcas, y }: { marcas: number[]; y: (valor: number) => number }) {
  const rotulos = rotulosDoEixo(marcas);
  return (
    <div className={estilos.eixoDeValores} aria-hidden>
      <span className={estilos.medida}>{rotulos.reduce((a, b) => (b.length > a.length ? b : a))}</span>
      {marcas.map((m, i) => (
        <span key={m} style={{ '--y': `${y(m)}%` } as CSSProperties}>
          {rotulos[i]}
        </span>
      ))}
    </div>
  );
}

/** Valores das marcas dentro do plano das linhas, à esquerda e logo acima de cada linha da grade, com o halo da superfície. */
export function ValoresNoPlano({ marcas, y }: { marcas: number[]; y: (valor: number) => number }) {
  const rotulos = rotulosDoEixo(marcas);
  return (
    <div className={estilos.valoresNoPlano} aria-hidden>
      {marcas.map((m, i) => (
        <span key={m} style={{ '--y': `${y(m)}%` } as CSSProperties}>
          {rotulos[i]}
        </span>
      ))}
    </div>
  );
}

/**
 * Grade horizontal dentro de um <svg viewBox="0 0 100 100">: linhas finas em cada marca, o zero um
 * pouco mais forte e, com saldo negativo, o zero tracejado em alerta sobre a faixa abaixo dele.
 * `alerta={false}` nas colunas: abaixo do zero ali é despesa ou dívida, não dinheiro faltando.
 */
export function Grade({ marcas, y, alerta = true }: { marcas: number[]; y: (valor: number) => number; alerta?: boolean }) {
  const temNegativo = alerta && marcas[0]! < 0;
  return (
    <>
      {temNegativo && <rect x="0" y={y(0)} width="100" height={100 - y(0)} className={estilos.faixaNegativa} />}
      {marcas.map((m) => (
        <line
          key={m}
          x1="0"
          x2="100"
          y1={y(m)}
          y2={y(m)}
          className={m !== 0 ? estilos.grade : temNegativo ? estilos.zero : estilos.base}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </>
  );
}

export interface ItemDaLegenda {
  nome: string;
  amostra: Amostra;
  cor: string;
  /** Valor que resume a série, como o saldo final de cada linha do simulador. */
  valor?: string;
  /** Em que faixas de LARGURAS_DO_PLANO o item aparece, como as notas; sem isso, em todas. */
  faixas?: boolean[];
}

/** Legenda no formato da marca (traço para linha, bloco para coluna), desenhada com borda para sobreviver às cores forçadas. */
export function Legenda({ itens }: { itens: ItemDaLegenda[] }) {
  if (itens.length === 0) return null;
  return (
    <ul className={estilos.legenda} aria-label="Legenda do gráfico">
      {itens.map((item, i) => (
        <li
          key={`${i}-${item.nome}`}
          data-por-faixa={item.faixas ? true : undefined}
          style={item.faixas && (Object.fromEntries(item.faixas.map((v, f) => [`--e${f}`, v ? 'flex' : 'none'])) as CSSProperties)}
        >
          <Chave amostra={item.amostra} cor={item.cor} serie={i} />
          {item.nome}
          {item.valor && <strong className={estilos.valorDaLegenda}>{item.valor}</strong>}
        </li>
      ))}
    </ul>
  );
}

/** Amostra de uma série. `serie` dá a ordem, que separa os blocos em cores forçadas (cheio, vazado, hachurado, cheio…). */
export function Chave({ amostra, cor, serie }: { amostra: Amostra; cor: string; serie: number }) {
  return <span className={estilos.chave} data-amostra={amostra} data-serie={serie % 3} style={{ '--cor': cor } as CSSProperties} aria-hidden />;
}

/** Por lugar: o sentido do afastamento de 8 px a partir do ponto e o deslocamento da nota, em % da altura dela. */
const DESLOCAMENTO: Record<Vertical, [number, number]> = { abaixo: [1, 0], acima: [-1, -100], centro: [0, -50] };

/**
 * Nota escrita no plano, presa ao ponto: o valor em negrito e o contexto embaixo. `lugares` vem de
 * lugaresDasNotas, um por faixa de largura; sem lugar numa faixa, ela não aparece nessa faixa.
 */
export function Nota({ nota, valor, contexto, lugares }: { nota: GeometriaDaNota; valor?: string; contexto?: string; lugares: (Vertical | null)[] }) {
  if (lugares.every((l) => l === null)) return null;
  const porFaixa = Object.fromEntries(
    lugares.flatMap((l, f) => {
      const [sentido, deslocamento] = l ? DESLOCAMENTO[l] : [0, 0];
      return [
        [`--e${f}`, l ? 'grid' : 'none'],
        [`--s${f}`, String(sentido)],
        [`--d${f}`, `${deslocamento}%`],
      ];
    }),
  );
  return (
    <span className={estilos.nota} data-lado={nota.lado} style={{ '--x': `${nota.x}%`, '--y': `${nota.y}%`, ...porFaixa } as CSSProperties} aria-hidden>
      {valor && <strong>{valor}</strong>}
      {contexto && <span>{contexto}</span>}
    </span>
  );
}
