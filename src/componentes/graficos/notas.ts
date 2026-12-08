/**
 * Geometria das notas escritas no plano das linhas: o valor em negrito e uma linha de contexto, presos
 * a um ponto. O plano é desenhado em % e as notas têm tamanho em px; o servidor não sabe a largura da
 * tela, então cada nota é posta uma vez para cada faixa de largura do gráfico, e o CSS escolhe pela
 * largura (container queries em plano.module.css). A nota que não cabe ou cruza outra coisa não
 * aparece: nunca é empurrada para longe do ponto, e o valor continua na leitura, no resumo e na tabela.
 */

/**
 * Começo de cada faixa de largura do plano, em px: 236 (o gráfico na tela de 320), 300 (na de 390),
 * 480 e 800 (desktop). A nota é posta no começo da faixa, a largura mais apertada em que ela vale.
 */
export const LARGURAS_DO_PLANO = [236, 300, 480, 800] as const;

/** Alturas do plano em px (plano.module.css): 180 e, a partir de 900 px de tela, 220, em qualquer largura. */
export const ALTURAS_DO_PLANO = [180, 220] as const;

/** Altura em px convertida em % do plano, por padrão do mais baixo. */
export const emPorcento = (px: number, altura = 180) => (px / altura) * 100;

/** Em % do plano, y a partir do topo. */
export type Retangulo = { esquerda: number; direita: number; topo: number; base: number };

export const cruzam = (a: Retangulo, b: Retangulo) => a.esquerda < b.direita && b.esquerda < a.direita && a.topo < b.base && b.topo < a.base;

/**
 * Retângulo preso a pontos do plano: x e y em % (y a partir do topo), os lados em px a partir deles.
 * `ate`, quando há, é o y em % de onde a base conta, como numa cota que vai de um valor a outro.
 */
export interface Caixa {
  x: number;
  y: number;
  ate?: number;
  esquerda: number;
  direita: number;
  topo: number;
  base: number;
}

export function retanguloDaCaixa(c: Caixa, largura: number, altura: number): Retangulo {
  return {
    esquerda: c.x + (c.esquerda / largura) * 100,
    direita: c.x + (c.direita / largura) * 100,
    topo: c.y + emPorcento(c.topo, altura),
    base: (c.ate ?? c.y) + emPorcento(c.base, altura),
  };
}

/** Linha em degraus, x e y em %: cada ponto vale até o x do seguinte, e o último até `fim`. */
export interface Degraus {
  pontos: { x: number; y: number }[];
  fim?: number;
}

/** Os degraus são contínuos: no trecho sob o retângulo, a linha passa por toda altura entre a menor e a maior. */
export function cruzaALinha(r: Retangulo, linhas: Degraus[]): boolean {
  return linhas.some(({ pontos, fim = 100 }) => {
    const alturas = pontos.filter((p, i) => p.x < r.direita && (pontos[i + 1]?.x ?? fim) > r.esquerda).map((p) => p.y);
    return alturas.length > 0 && Math.min(...alturas) < r.base && Math.max(...alturas) > r.topo;
  });
}

export type Vertical = 'abaixo' | 'acima' | 'centro';

/** Nota presa ao ponto (x, y em %), de `largura` por `altura` px, à direita ou à esquerda dele. */
export interface Nota {
  x: number;
  y: number;
  lado: 'direita' | 'esquerda';
  /** Lugares a tentar, em ordem. Todos ficam rente ao ponto. */
  verticais: Vertical[];
  largura: number;
  altura: number;
  /** Versões da mesma nota (outro lado, outro texto) têm o mesmo grupo, em ordem de preferência: em cada faixa aparece só a primeira que tem lugar. */
  grupo?: string;
}

/** px entre o ponto e a nota, na horizontal e na vertical (o mesmo do CSS de .nota). */
const AFASTAMENTO_X = 6;
const AFASTAMENTO_Y = 8;

export function caixaDaNota(n: Nota, vertical: Vertical): Caixa {
  const [esquerda, direita] = n.lado === 'direita' ? [AFASTAMENTO_X, AFASTAMENTO_X + n.largura] : [-AFASTAMENTO_X - n.largura, -AFASTAMENTO_X];
  const [topo, base] =
    vertical === 'abaixo' ? [AFASTAMENTO_Y, AFASTAMENTO_Y + n.altura] : vertical === 'acima' ? [-AFASTAMENTO_Y - n.altura, -AFASTAMENTO_Y] : [-n.altura / 2, n.altura / 2];
  return { x: n.x, y: n.y, esquerda, direita, topo, base };
}

/**
 * Tamanho em px de uma nota: a primeira linha em negrito no tamanho pequeno (13 px), as outras no tamanho
 * de legenda (12 px), com altura de linha 1,25; o contexto pode ter mais de uma linha ("\n"). As larguras
 * por caractere passam um pouco das da Manrope, para a estimativa errar para o lado de esconder.
 */
export function medirNota(valor: string | undefined, contexto: string | undefined): { largura: number; altura: number } {
  const linhasDoContexto = contexto?.split('\n') ?? [];
  const larguras = [valor === undefined ? 0 : valor.length * 7.8, ...linhasDoContexto.map((l) => l.length * 6.6)];
  return { largura: Math.ceil(Math.max(...larguras)), altura: (valor === undefined ? 0 : 17) + linhasDoContexto.length * 15 };
}

/**
 * Rótulo de valor dentro do plano, à esquerda, 4 px acima da linha da sua marca: 12 px de altura e
 * 6,8 px por caractere. As notas não passam por cima dele.
 */
export function caixaDoRotuloDeValor(y: number, texto: string): Caixa {
  return { x: 0, y, esquerda: 0, direita: texto.length * 6.8 + 2, topo: -17, base: -3 };
}

/** Ponto marcado no plano, de `diametro` px, com o anel da superfície. */
export function caixaDoPonto(x: number, y: number, diametro = 10): Caixa {
  const raio = diametro / 2 + 1;
  return { x, y, esquerda: -raio, direita: raio, topo: -raio, base: raio };
}

/**
 * Onde cada nota aparece em cada faixa de LARGURAS_DO_PLANO: o primeiro lugar dela que fica dentro do
 * plano, fora das linhas, dos `obstaculos` e das notas anteriores, nas duas alturas do plano; sem
 * lugar, null. A ordem das notas é a prioridade; de um grupo, fica só a primeira versão com lugar. Devolve,
 * para cada nota, um lugar por faixa.
 */
export function lugaresDasNotas(notas: Nota[], obstaculos: Caixa[], linhas: Degraus[]): (Vertical | null)[][] {
  const porFaixa = LARGURAS_DO_PLANO.map((largura) => {
    const ocupados = [...obstaculos];
    const gruposPostos = new Set<string>();
    return notas.map((n) => {
      if (n.grupo && gruposPostos.has(n.grupo)) return null;
      const vertical =
        n.verticais.find((v) =>
          ALTURAS_DO_PLANO.every((altura) => {
            const r = retanguloDaCaixa(caixaDaNota(n, v), largura, altura);
            return (
              r.esquerda >= 0 &&
              r.direita <= 100 &&
              r.topo >= 0 &&
              r.base <= 100 &&
              !cruzaALinha(r, linhas) &&
              !ocupados.some((o) => cruzam(retanguloDaCaixa(o, largura, altura), r))
            );
          }),
        ) ?? null;
      if (vertical) {
        ocupados.push(caixaDaNota(n, vertical));
        if (n.grupo) gruposPostos.add(n.grupo);
      }
      return vertical;
    });
  });
  return notas.map((_, i) => porFaixa.map((lugares) => lugares[i]!));
}

/** Maior queda entre dois pontos seguidos de uma linha de saldo, para virar nota; empate, a primeira. */
export function maiorQueda<T extends { data: string; saldo: number }>(pontos: T[]): (T & { queda: number }) | null {
  let maior: (T & { queda: number }) | null = null;
  for (let i = 1; i < pontos.length; i++) {
    const queda = pontos[i]!.saldo - pontos[i - 1]!.saldo;
    if (queda < 0 && (!maior || queda < maior.queda)) maior = { ...pontos[i]!, queda };
  }
  return maior;
}

export interface SaidaDoDia {
  descricao: string;
  tipo?: string;
}

const listaDeContagens = new Intl.ListFormat('pt-BR', { type: 'conjunction' });
const contar = (n: number, um: string, varios: string) => (n > 0 ? [`${n} ${n === 1 ? um : varios}`] : []);

/** "3 contas", "2 contas e 1 fatura": como a folha do painel, fatura e transferência não são contadas como conta. */
export function contagemDasSaidas(saidas: SaidaDoDia[]): string {
  const faturas = saidas.filter((s) => s.tipo === 'fatura').length;
  const transferencias = saidas.filter((s) => s.tipo === 'transferencia').length;
  return listaDeContagens.format([
    ...contar(saidas.length - faturas - transferencias, 'conta', 'contas'),
    ...contar(transferencias, 'transferência', 'transferências'),
    ...contar(faturas, 'fatura', 'faturas'),
  ]);
}

/** Contexto de uma nota de queda: "10 de dez", com a contagem ("· 2 contas e 1 fatura") ou o nome da única saída do dia. */
export function contextoDaQueda(dia: string, saidas: SaidaDoDia[]): string {
  if (saidas.length > 1) return `${dia} · ${contagemDasSaidas(saidas)}`;
  const [saida] = saidas;
  if (!saida) return dia;
  const nome = saida.descricao;
  return `${dia} · ${nome.length > 22 ? `${nome.slice(0, 21).trimEnd()}…` : nome}`;
}
