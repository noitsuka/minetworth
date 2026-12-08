import { Etiqueta } from '@/componentes/basicos';
import type { SituacaoDaFatura } from '@/dominio/cartao';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { formatarDataCurta, formatarMes, mesDaData } from '@/dominio/datas';
import type { ResumoDeFatura } from '@/servidor/casos-de-uso/cartoes';
import type { ContaComSaldo } from '@/servidor/casos-de-uso/contas';

const SITUACOES = {
  futura: { rotulo: 'Futura', tom: 'previsto' },
  aberta: { rotulo: 'Aberta', tom: 'neutro' },
  // Fechada é o ciclo normal até o vencimento: sem alerta. Quem pede atenção é a vencida.
  fechada: { rotulo: 'Fechada', tom: 'neutro' },
  vencida: { rotulo: 'Vencida', tom: 'alerta' },
  paga: { rotulo: 'Paga', tom: 'marca' },
} as const;

/** A situação vai escrita; a cor só reforça. */
export function EtiquetaDaFatura({ situacao }: { situacao: SituacaoDaFatura }) {
  const { rotulo, tom } = SITUACOES[situacao];
  return <Etiqueta tom={tom}>{rotulo}</Etiqueta>;
}

export const nomeDaFatura = (fatura: string, estilo: 'mes' | 'nomeDoMes' = 'mes') => `Fatura de ${formatarMes(mesDaData(fatura), estilo)}`;


/**
 * A data que importa agora: o fechamento enquanto a fatura não fechou; depois, o vencimento. A data só
 * leva o ano quando ele difere do de `referencia` (na tabela de faturas, o ano já está no nome da linha).
 */
export function quandoDaFatura(f: Pick<ResumoDeFatura, 'situacao' | 'fechamento' | 'vencimento'>, hoje: string, referencia = hoje): string {
  if (f.situacao === 'aberta' || f.situacao === 'futura') return `fecha ${formatarDataCurta(f.fechamento, referencia)}`;
  return `${f.vencimento < hoje ? 'venceu' : 'vence'} ${formatarDataCurta(f.vencimento, referencia)}`;
}

/** Contas que pagam a fatura: as do dia a dia primeiro e, entre elas, a de maior saldo, que vem sugerida. */
export function contasParaPagar(contas: ContaComSaldo[]): { id: string; nome: string }[] {
  return contas
    .filter((x) => !x.cartao && !x.arquivada)
    .sort((a, b) => Number(!ehContaDoDiaADia(a.tipo)) - Number(!ehContaDoDiaADia(b.tipo)) || b.saldo - a.saldo)
    .map((x) => ({ id: x.id, nome: x.nome }));
}
