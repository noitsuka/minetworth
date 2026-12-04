import { Etiqueta } from '@/componentes/basicos';
import type { SituacaoDaFatura } from '@/dominio/cartao';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { formatarData, formatarMes, mesDaData } from '@/dominio/datas';
import type { ResumoDeFatura } from '@/servidor/casos-de-uso/cartoes';
import type { ContaComSaldo } from '@/servidor/casos-de-uso/contas';

const SITUACOES = {
  futura: { rotulo: 'Futura', tom: 'previsto' },
  aberta: { rotulo: 'Aberta', tom: 'neutro' },
  fechada: { rotulo: 'Fechada', tom: 'atencao' },
  vencida: { rotulo: 'Vencida', tom: 'alerta' },
  paga: { rotulo: 'Paga', tom: 'marca' },
} as const;

/** A situação vai escrita; a cor só reforça. */
export function EtiquetaDaFatura({ situacao }: { situacao: SituacaoDaFatura }) {
  const { rotulo, tom } = SITUACOES[situacao];
  return <Etiqueta tom={tom}>{rotulo}</Etiqueta>;
}

export const nomeDaFatura = (fatura: string, estilo: 'mes' | 'nomeDoMes' = 'mes') => `Fatura de ${formatarMes(mesDaData(fatura), estilo)}`;

/** "3 de dez" no ano de hoje; "3 de dez de 2027" fora dele. */
export const diaEMes = (data: string, hoje: string) =>
  data.slice(0, 4) === hoje.slice(0, 4) ? formatarData(data, 'diaMes') : `${formatarData(data, 'diaMes')} de ${data.slice(0, 4)}`;

/** A data que importa agora: o fechamento enquanto a fatura não fechou; depois, o vencimento. */
export function quandoDaFatura(f: Pick<ResumoDeFatura, 'situacao' | 'fechamento' | 'vencimento'>, hoje: string): string {
  if (f.situacao === 'aberta' || f.situacao === 'futura') return `fecha ${diaEMes(f.fechamento, hoje)}`;
  return `${f.vencimento < hoje ? 'venceu' : 'vence'} ${diaEMes(f.vencimento, hoje)}`;
}

/** Contas que pagam a fatura: as do dia a dia primeiro e, entre elas, a de maior saldo, que vem sugerida. */
export function contasParaPagar(contas: ContaComSaldo[]): { id: string; nome: string }[] {
  return contas
    .filter((x) => !x.cartao && !x.arquivada)
    .sort((a, b) => Number(!ehContaDoDiaADia(a.tipo)) - Number(!ehContaDoDiaADia(b.tipo)) || b.saldo - a.saldo)
    .map((x) => ({ id: x.id, nome: x.nome }));
}
