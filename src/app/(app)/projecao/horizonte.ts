import { adicionarMesesAoMes, fimDoMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';

/**
 * Períodos da projeção em meses do calendário, contando o atual. Terminar sempre no fim
 * de um mês deixa cada linha da tabela completa, e 12 meses cabem nos 12 meses à frente
 * em que as contas fixas já existem como lançamentos.
 */
export const HORIZONTES = [
  { meses: 1, rotulo: 'Fim do mês', href: '/projecao' },
  { meses: 3, rotulo: '3 meses', href: '/projecao?horizonte=3' },
  { meses: 6, rotulo: '6 meses', href: '/projecao?horizonte=6' },
  { meses: 12, rotulo: '12 meses', href: '/projecao?horizonte=12' },
] as const;

export type Horizonte = (typeof HORIZONTES)[number];

export function lerHorizonte(valor: string | string[] | undefined): Horizonte {
  return HORIZONTES.find((h) => String(h.meses) === valor) ?? HORIZONTES[0];
}

export function fimDoHorizonte(hoje: string, meses: number): string {
  return fimDoMes(primeiroDiaDoMes(adicionarMesesAoMes(mesDaData(hoje), meses - 1)));
}
