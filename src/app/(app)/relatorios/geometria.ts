/**
 * Geometria das colunas: posições em % da altura do plano, vãos e cantos em px. A coluna
 * encolhe na largura sem esticar o raio nem o vão, e a altura acompanha a do plano.
 */
/** Teto da largura da barra, o mesmo de --grafico-barra; abaixo dele, o CSS afina a coluna em proporção ao mês. */
export const BARRA = 24;
/** Espaço da cor da superfície entre marcas que se tocam (--grafico-vao). */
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

const arredondar = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Uma coluna por mês: os positivos sobem do zero e os negativos descem, na ordem das séries, com o vão
 * entre os segmentos e só a ponta de fora arredondada. Assim receitas ficam acima do zero e despesas
 * abaixo, e o que se tem fica acima do que se deve. Com os dois lados, o vão também separa os dois no
 * zero: no patrimônio, da mesma cor, a coluna seria um bloco só. Valor zero não desenha nada. `altura`
 * dá a posição do valor em % a partir da base.
 */
export function segmentosDaColuna(valores: number[], altura: (valor: number) => number): Segmento[] {
  const segmentos: Segmento[] = [];
  const doisLados = valores.some((v) => v > 0) && valores.some((v) => v < 0);
  for (const sentido of [1, -1]) {
    const series = valores.flatMap((valor, serie) => (Math.sign(valor) === sentido ? [serie] : []));
    let acumulado = 0;
    series.forEach((serie, k) => {
      const perto = altura(acumulado);
      acumulado += valores[serie]!;
      const longe = altura(acumulado);
      const externo = k === series.length - 1;
      const recuoPerto = k > 0 || doisLados ? VAO / 2 : 0;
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

const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/**
 * Valor da linha de resultado debaixo das colunas, em reais inteiros, como num extrato: "+5.140",
 * "−456", "98,7 mi". `sinal` 'sempre' põe o "+" (o que sobrou); senão, só o "−". O que arredonda para
 * zero fica "0", sem sinal. Com os valores ocultos, só o sinal: "+••••".
 */
export function resultadoCurto(centavos: number, sinal: 'sempre' | 'negativo', oculto = false): string {
  const reais = Math.round(centavos / 100);
  const prefixo = reais < 0 ? '−' : sinal === 'sempre' && reais > 0 ? '+' : '';
  if (oculto) return `${prefixo}••••`;
  const absoluto = Math.abs(reais);
  return `${prefixo}${absoluto >= 1_000_000 ? compacto.format(absoluto) : inteiro.format(absoluto)}`;
}

/**
 * Cor de cada cartão nas faturas: a do próprio cartão com até três de cores diferentes; senão, neutros
 * da rampa ordinal, do mais forte ao mais fraco, porque dez cores não se separam duas a duas.
 */
export function coresDasFaturas(cores: string[]): string[] {
  const neutros = cores.length > 3 || new Set(cores).size < cores.length;
  return cores.map((cor, i) =>
    neutros ? `color-mix(in oklab, var(--ordinal-1) ${Math.round(100 - (i * 100) / Math.max(cores.length - 1, 1))}%, var(--ordinal-3))` : `var(--cat-${cor})`,
  );
}
