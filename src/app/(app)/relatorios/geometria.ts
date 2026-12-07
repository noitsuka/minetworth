/**
 * Geometria das colunas: posições em % da altura do plano, vãos e cantos em px. A coluna
 * encolhe na largura sem esticar o raio nem o vão, e a altura acompanha a do plano.
 */
/** Teto da largura de cada barra; abaixo dele, o CSS afina a coluna em proporção ao mês. */
const BARRA = 32;
/** Espaço da cor da superfície entre marcas que se tocam. */
const VAO = 2;

export interface Segmento {
  /** Índice da série. */
  serie: number;
  /** Lados de baixo e de cima, em % da altura do plano a partir da base. */
  de: number;
  ate: number;
  /** px tirados de cada lado para o vão entre segmentos da pilha. */
  recuoDe: number;
  recuoAte: number;
  /** Lado arredondado, o de fora; no meio da pilha, nenhum. */
  ponta: 'cima' | 'baixo' | null;
}

/** Largura do grupo de barras de um mês, em px. */
export function larguraDaColuna(series: number, empilhado: boolean): number {
  return empilhado ? BARRA : series * BARRA + (series - 1) * VAO;
}

const arredondar = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Agrupado: uma barra por série, lado a lado. Empilhado: os positivos sobem do zero e os
 * negativos descem, com o vão entre os segmentos e só a ponta de fora arredondada.
 * Valor zero não desenha nada. `altura` dá a posição do valor em % a partir da base.
 */
export function segmentosDaColuna(valores: number[], empilhado: boolean, altura: (valor: number) => number): Segmento[] {
  const zero = altura(0);
  if (!empilhado) {
    return valores.flatMap<Segmento>((valor, serie) =>
      valor === 0
        ? []
        : [{ serie, de: arredondar(Math.min(zero, altura(valor))), ate: arredondar(Math.max(zero, altura(valor))), recuoDe: 0, recuoAte: 0, ponta: valor > 0 ? 'cima' : 'baixo' }],
    );
  }
  const segmentos: Segmento[] = [];
  for (const sentido of [1, -1]) {
    const series = valores.flatMap((valor, serie) => (Math.sign(valor) === sentido ? [serie] : []));
    let acumulado = 0;
    series.forEach((serie, k) => {
      const perto = altura(acumulado);
      acumulado += valores[serie]!;
      const longe = altura(acumulado);
      const externo = k === series.length - 1;
      const recuoPerto = k > 0 ? VAO / 2 : 0;
      const recuoLonge = externo ? 0 : VAO / 2;
      segmentos.push(
        sentido > 0
          ? { serie, de: arredondar(perto), ate: arredondar(longe), recuoDe: recuoPerto, recuoAte: recuoLonge, ponta: externo ? 'cima' : null }
          : { serie, de: arredondar(longe), ate: arredondar(perto), recuoDe: recuoLonge, recuoAte: recuoPerto, ponta: externo ? 'baixo' : null },
      );
    });
  }
  return segmentos;
}

/**
 * Posição do segmento em CSS. A ponta de fora guarda 2 px, para um valor pequeno ao lado de um
 * grande não sumir nem se fundir com a linha de base de 1 px; o segmento do meio menor que o vão
 * some, e o valor continua na leitura. A ponta de baixo fica presa pelo lado do zero, para os 2 px
 * crescerem para baixo: um negativo minúsculo não pode aparecer acima da base.
 */
export function estiloDoSegmento({ de, ate, recuoDe, recuoAte, ponta }: Segmento): { bottom?: string; top?: string; height: string } {
  const height = `max(${ponta ? 2 : 0}px, calc(${arredondar(ate - de)}% - ${recuoDe + recuoAte}px))`;
  return ponta === 'baixo' ? { top: `calc(${arredondar(100 - ate)}% + ${recuoAte}px)`, height } : { bottom: `calc(${de}% + ${recuoDe}px)`, height };
}

/**
 * Contorno de cima da área sob uma linha reta entre meses: os valores presos no zero, com o ponto em que
 * cada trecho cruza o zero (`i` fracionário). Abaixo do zero fica só a faixa negativa, sem a área por cima.
 */
export function contornoAcimaDoZero(valores: number[]): { i: number; valor: number }[] {
  return valores.flatMap((v, i) => {
    const a = valores[i - 1];
    const cruza = a !== undefined && a !== v && a < 0 !== v < 0;
    return [...(cruza ? [{ i: i - 1 + a / (a - v), valor: 0 }] : []), { i, valor: Math.max(v, 0) }];
  });
}

/**
 * Onde escrever o último valor da linha: do lado oposto ao do último trecho, para não
 * cobri-lo. Com o ponto a menos de 18% da borda (32 px num plano de 180), falta espaço ali e ele vai para a esquerda,
 * salvo se o trecho for quase plano: à esquerda, o rótulo ficaria em cima dele, e do mesmo
 * lado do trecho ele passa rente ao ponto, longe do rótulo.
 * `topo` dá a posição em % a partir do topo do plano.
 */
export function ladoDoRotuloFinal(valores: number[], topo: (valor: number) => number): 'acima' | 'abaixo' | 'esquerda' {
  const ultimo = valores.at(-1) ?? 0;
  const anterior = valores.at(-2) ?? ultimo;
  const y = topo(ultimo);
  const quasePlano = Math.abs(topo(anterior) - y) < 8;
  if (ultimo >= anterior && y < 18) return quasePlano ? 'abaixo' : 'esquerda';
  if (ultimo <= anterior && y > 82) return quasePlano ? 'acima' : 'esquerda';
  return ultimo < anterior ? 'abaixo' : 'acima';
}
