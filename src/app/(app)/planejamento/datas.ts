import { formatarData } from '@/dominio/datas';

/** "3 de dez" no ano corrente; "3 de dez de 2027" fora dele. */
export function dataNoAno(data: string, hoje: string): string {
  const ano = data.slice(0, 4);
  return ano === hoje.slice(0, 4) ? formatarData(data, 'diaMes') : `${formatarData(data, 'diaMes')} de ${ano}`;
}
