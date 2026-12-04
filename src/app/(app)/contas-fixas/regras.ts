import { adicionarDias, adicionarMeses, ehDataValida, formatarData, inicioDoMes } from '@/dominio/datas';
import { FREQUENCIAS, type Frequencia, ocorrenciasEntre, type RegraDeRecorrencia } from '@/dominio/recorrencia';

export type Situacao = 'ativa' | 'pausada' | 'encerrada';

export const SITUACOES = {
  ativa: { rotulo: 'Ativa', tom: 'marca' },
  pausada: { rotulo: 'Pausada', tom: 'atencao' },
  encerrada: { rotulo: 'Encerrada', tom: 'neutro' },
} as const;

/** Série ativa cuja data final já passou não prevê mais nada: na tela, conta como encerrada. */
export function situacaoEfetiva(serie: { situacao: Situacao; fim: string | null }, hoje: string): Situacao {
  return serie.situacao === 'ativa' && serie.fim !== null && serie.fim < hoje ? 'encerrada' : serie.situacao;
}

/** Semana e quinzena não cabem um número inteiro de vezes no mês: o equivalente mensal é aproximado. */
export function ehAproximada(frequencia: Frequencia): boolean {
  return 'dias' in FREQUENCIAS[frequencia];
}

/** "10 de dez" no ano corrente; "10 de jan de 2027" fora dele. */
export function dataCurta(data: string, hoje: string): string {
  const diaMes = formatarData(data, 'diaMes');
  return data.slice(0, 4) === hoje.slice(0, 4) ? diaMes : `${diaMes} de ${data.slice(0, 4)}`;
}

/**
 * Próximas datas da série a partir da próxima pendente, que pode ter sido movida ou ter
 * pulado um mês; as seguintes vêm da regra.
 */
export function proximasDatas(serie: RegraDeRecorrencia & { proximaData: string | null }, quantidade = 3): string[] {
  if (!serie.proximaData) return [];
  const seguintes = ocorrenciasEntre(serie, adicionarDias(serie.proximaData, 1), adicionarMeses(serie.proximaData, 12));
  return [serie.proximaData, ...seguintes].slice(0, quantidade);
}

interface SerieDoResumo {
  tipo: 'receita' | 'despesa';
  situacao: Situacao;
  fim: string | null;
  frequencia: Frequencia;
  custoMensal: number;
  custoAnual: number;
}

/** Totais do topo da tela: despesas fixas ativas por mês e por ano, e quanto tomam das receitas fixas ativas. */
export function resumirContasFixas(series: readonly SerieDoResumo[], hoje: string) {
  const ativas = series.filter((s) => situacaoEfetiva(s, hoje) === 'ativa');
  const somar = (tipo: SerieDoResumo['tipo'], custo: 'custoMensal' | 'custoAnual') =>
    ativas.reduce((total, s) => (s.tipo === tipo ? total + s[custo] : total), 0);
  const despesaAnual = somar('despesa', 'custoAnual');
  const receitaAnual = somar('receita', 'custoAnual');
  return {
    despesaMensal: somar('despesa', 'custoMensal'),
    despesaAnual,
    receitaMensal: somar('receita', 'custoMensal'),
    // Pelo valor anual, que não carrega o arredondamento de cada mês.
    proporcao: receitaAnual > 0 ? despesaAnual / receitaAnual : null,
    temAproximadas: ativas.some((s) => ehAproximada(s.frequencia)),
  };
}

/** Há vencimento entre o dia 1º e hoje? É essa ocorrência que "já paguei a deste mês" marca como paga. */
export function venceuNesteMes(regra: RegraDeRecorrencia, hoje: string): boolean {
  return ehDataValida(regra.inicio) && ocorrenciasEntre(regra, inicioDoMes(hoje), hoje).length > 0;
}
