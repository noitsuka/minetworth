/**
 * Geometria das colunas em unidades do viewBox de cada mês. A altura acompanha a do plano
 * (180 a 220 px), então uma unidade fica perto de um pixel; a largura só encolhe quando o
 * mês tem menos espaço do que as barras pedem.
 */
export const ALTURA_DO_PLANO = 200;
const BARRA = 20;
/** Espaço da cor da superfície entre marcas que se tocam. */
const VAO = 2;
const RAIO = 4;

export interface Segmento {
  /** Índice da série. */
  serie: number;
  x: number;
  /** y do lado do zero. */
  base: number;
  /** y do lado do valor. */
  ponta: number;
  arredondado: boolean;
}

export function larguraDaColuna(series: number, empilhado: boolean): number {
  return empilhado ? BARRA : series * BARRA + (series - 1) * VAO;
}

const arredondar = (n: number) => Math.round(n * 100) / 100;

/** Barra com a ponta do valor arredondada e a base reta. Cresce para cima quando a ponta fica acima da base. */
export function caminhoDaBarra({ x, base, ponta, arredondado }: Segmento): string {
  const sentido = ponta < base ? 1 : -1;
  const r = arredondado ? Math.min(RAIO, BARRA / 2, Math.abs(base - ponta)) : 0;
  const [b, p, curva] = [base, ponta, ponta + sentido * r].map(arredondar);
  return `M${x},${b}V${curva}Q${x},${p} ${x + r},${p}H${x + BARRA - r}Q${x + BARRA},${p} ${x + BARRA},${curva}V${b}Z`;
}

/**
 * Agrupado: uma barra por série, lado a lado. Empilhado: os positivos sobem do zero e os
 * negativos descem, com o vão entre os segmentos e só a ponta de fora arredondada.
 * Valor zero não desenha nada.
 */
export function segmentosDaColuna(valores: number[], empilhado: boolean, y: (valor: number) => number): Segmento[] {
  if (!empilhado) {
    return valores.flatMap((valor, serie) =>
      valor === 0 ? [] : [{ serie, x: serie * (BARRA + VAO), base: y(0), ponta: y(valor), arredondado: true }],
    );
  }
  const segmentos: Segmento[] = [];
  for (const sentido of [1, -1]) {
    const series = valores.flatMap((valor, serie) => (Math.sign(valor) === sentido ? [serie] : []));
    let acumulado = 0;
    series.forEach((serie, k) => {
      const inicio = acumulado;
      acumulado += valores[serie]!;
      const externo = k === series.length - 1;
      const base = y(inicio) - (k > 0 ? (sentido * VAO) / 2 : 0);
      const ponta = y(acumulado) + (externo ? 0 : (sentido * VAO) / 2);
      // Segmento menor que o vão some do desenho; o valor continua na tabela.
      if (sentido * (base - ponta) > 0) segmentos.push({ serie, x: 0, base, ponta, arredondado: externo });
    });
  }
  return segmentos;
}
