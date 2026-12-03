import { adicionarMesesAoMes } from '@/dominio/datas';
import type { Periodo, Regime } from '@/servidor/casos-de-uso/relatorios';

export const PERIODOS = [
  { chave: '3', rotulo: '3 meses' },
  { chave: '6', rotulo: '6 meses' },
  { chave: '12', rotulo: '12 meses' },
  { chave: 'ano', rotulo: 'Este ano' },
] as const;

export type ChaveDoPeriodo = (typeof PERIODOS)[number]['chave'];

const PERIODO_PADRAO: ChaveDoPeriodo = '6';
const REGIME_PADRAO: Regime = 'competencia';

/** Filtros vindos da URL; valor desconhecido vira o padrão. */
export function lerFiltros(busca: { periodo?: string; regime?: string }): { periodo: ChaveDoPeriodo; regime: Regime } {
  return {
    periodo: PERIODOS.find((p) => p.chave === busca.periodo)?.chave ?? PERIODO_PADRAO,
    regime: busca.regime === 'caixa' ? 'caixa' : REGIME_PADRAO,
  };
}

/** Todo período termina no mês atual, que conta até hoje. */
export function periodoDaChave(chave: ChaveDoPeriodo, mesAtual: string): Periodo {
  return { de: chave === 'ano' ? `${mesAtual.slice(0, 4)}-01` : adicionarMesesAoMes(mesAtual, 1 - Number(chave)), ate: mesAtual };
}

export function hrefDosRelatorios(periodo: ChaveDoPeriodo, regime: Regime): string {
  const busca = new URLSearchParams();
  if (periodo !== PERIODO_PADRAO) busca.set('periodo', periodo);
  if (regime !== REGIME_PADRAO) busca.set('regime', regime);
  const texto = busca.toString();
  return texto ? `/relatorios?${texto}` : '/relatorios';
}
