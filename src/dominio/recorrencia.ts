import { adicionarDias, adicionarMeses, diasNoMes, diferencaEmDias, mesDaData, mesesEntre, separarData } from './datas';

/**
 * Séries de lançamentos que se repetem: salário, aluguel, assinaturas, contas de consumo.
 *
 * A n-ésima ocorrência é sempre calculada a partir da data inicial, nunca da ocorrência
 * anterior. Assim uma conta que vence todo dia 31 cai em 28/02 e volta para 31/03.
 */

export const FREQUENCIAS = {
  semanal: { dias: 7, rotulo: 'Toda semana' },
  quinzenal: { dias: 15, rotulo: 'A cada 15 dias' },
  mensal: { meses: 1, rotulo: 'Todo mês' },
  bimestral: { meses: 2, rotulo: 'A cada 2 meses' },
  trimestral: { meses: 3, rotulo: 'A cada 3 meses' },
  semestral: { meses: 6, rotulo: 'A cada 6 meses' },
  anual: { meses: 12, rotulo: 'Todo ano' },
} as const satisfies Record<string, { dias: number; rotulo: string } | { meses: number; rotulo: string }>;

export type Frequencia = keyof typeof FREQUENCIAS;

export const LISTA_DE_FREQUENCIAS = Object.keys(FREQUENCIAS) as Frequencia[];

export interface RegraDeRecorrencia {
  inicio: string;
  frequencia: Frequencia;
  fim?: string | null;
  /**
   * Dia do mês das séries mensais ou maiores, quando o início cai num mês curto: salário
   * do dia 31 que começa em 30/04. Sem ele, vale o dia do início.
   */
  diaPreferido?: number | null;
}

export function diaDaSerie(regra: RegraDeRecorrencia): number {
  return regra.diaPreferido ?? separarData(regra.inicio).dia;
}

/** O início tem de ser uma das datas do dia: o próprio dia ou, se o mês é curto, o último. */
export function diaCabeNoInicio(inicio: string, dia: number): boolean {
  const { ano, mes, dia: diaDoInicio } = separarData(inicio);
  return Math.min(dia, diasNoMes(ano, mes)) === diaDoInicio;
}

/** "todo dia 10", "a cada 3 meses, no dia 10"; semana e quinzena não têm dia fixo no mês. */
export function descreverFrequencia(regra: RegraDeRecorrencia): string {
  const rotulo = FREQUENCIAS[regra.frequencia].rotulo.toLowerCase();
  if ('dias' in FREQUENCIAS[regra.frequencia]) return rotulo;
  const dia = diaDaSerie(regra);
  // Do dia 29 em diante, algum mês não tem esse dia.
  if (regra.frequencia === 'mensal') return `todo dia ${dia}${dia > 28 ? ', ou o último dia do mês' : ''}`;
  return `${rotulo}, no dia ${dia}${dia > 28 ? ' ou no último dia do mês' : ''}`;
}

export function enesimaOcorrencia(regra: RegraDeRecorrencia, n: number): string {
  const passo = FREQUENCIAS[regra.frequencia];
  if ('dias' in passo) return adicionarDias(regra.inicio, n * passo.dias);
  return adicionarMeses(regra.inicio, n * passo.meses, diaDaSerie(regra));
}

function indiceProximoDe(regra: RegraDeRecorrencia, data: string): number {
  if (data <= regra.inicio) return 0;
  const passo = FREQUENCIAS[regra.frequencia];
  const estimado =
    'dias' in passo
      ? Math.floor(diferencaEmDias(regra.inicio, data) / passo.dias)
      : Math.floor(mesesEntre(regra.inicio, data) / passo.meses);
  return Math.max(0, estimado - 1);
}

/** Datas das ocorrências entre `de` e `ate`, inclusive. */
export function ocorrenciasEntre(regra: RegraDeRecorrencia, de: string, ate: string): string[] {
  const limite = regra.fim && regra.fim < ate ? regra.fim : ate;
  const datas: string[] = [];
  for (let n = indiceProximoDe(regra, de); ; n++) {
    const data = enesimaOcorrencia(regra, n);
    if (data > limite) break;
    if (data >= de) datas.push(data);
  }
  return datas;
}

/**
 * Ao gerar de novo uma série cuja regra mudou, uma data nova não repete o período que já
 * tem ocorrência paga: o mês nas séries mensais ou maiores; nas semanais e quinzenais, o
 * intervalo que começa na ocorrência paga.
 */
export function periodoJaPago(frequencia: Frequencia, data: string, pagas: string[]): boolean {
  const passo = FREQUENCIAS[frequencia];
  if ('dias' in passo) return pagas.some((p) => p <= data && diferencaEmDias(p, data) < passo.dias);
  return pagas.some((p) => mesDaData(p) === mesDaData(data));
}

/** Próxima ocorrência a partir de `data` (inclusive), ou null se a série já terminou. */
export function proximaOcorrencia(regra: RegraDeRecorrencia, data: string): string | null {
  for (let n = indiceProximoDe(regra, data); ; n++) {
    const ocorrencia = enesimaOcorrencia(regra, n);
    if (regra.fim && ocorrencia > regra.fim) return null;
    if (ocorrencia >= data) return ocorrencia;
  }
}

/** Custo em um ano de 365 dias. Para séries semanais e quinzenais o valor é aproximado. */
export function custoAnual(valor: number, frequencia: Frequencia): number {
  const passo = FREQUENCIAS[frequencia];
  return 'dias' in passo ? Math.round((valor * 365) / passo.dias) : valor * (12 / passo.meses);
}

export function custoMensal(valor: number, frequencia: Frequencia): number {
  return Math.round(custoAnual(valor, frequencia) / 12);
}
