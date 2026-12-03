import { Etiqueta } from '@/componentes/basicos';
import type { SituacaoDaFatura } from '@/dominio/cartao';
import { formatarData, formatarMes, mesDaData } from '@/dominio/datas';
import type { ResumoDeFatura } from '@/servidor/casos-de-uso/cartoes';

const SITUACOES = {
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

/** A data que importa agora: o fechamento enquanto a fatura está aberta; depois, o vencimento. */
export function quandoDaFatura(f: Pick<ResumoDeFatura, 'situacao' | 'fechamento' | 'vencimento'>, hoje: string): string {
  if (f.situacao === 'aberta') return `fecha ${formatarData(f.fechamento, 'diaMes')}`;
  return `${f.vencimento < hoje ? 'venceu' : 'vence'} ${formatarData(f.vencimento, 'diaMes')}`;
}
