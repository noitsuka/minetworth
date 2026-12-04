/**
 * Datas civis no formato AAAA-MM-DD, sem hora e sem fuso.
 *
 * Vencimentos, fechamentos de fatura e recorrências são datas de calendário. Guardá-las
 * como instantes (Date com hora) faria uma conta vencer em dias diferentes conforme o
 * fuso de quem calcula: o servidor roda em UTC e o usuário, em geral, em UTC−3.
 * Strings AAAA-MM-DD também se comparam corretamente em ordem alfabética.
 */

const PADRAO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const PADRAO_MES = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MS_POR_DIA = 86_400_000;

export interface PartesDaData {
  ano: number;
  mes: number;
  dia: number;
}

export function separarData(data: string): PartesDaData {
  const partes = PADRAO_DATA.exec(data);
  if (!partes) throw new RangeError(`Data fora do formato AAAA-MM-DD: ${data}`);
  return { ano: Number(partes[1]), mes: Number(partes[2]), dia: Number(partes[3]) };
}

export function montarData(ano: number, mes: number, dia: number): string {
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

export function ehDataValida(texto: string): boolean {
  const partes = PADRAO_DATA.exec(texto);
  if (!partes) return false;
  const ano = Number(partes[1]);
  const mes = Number(partes[2]);
  const dia = Number(partes[3]);
  return ano >= 1900 && ano <= 2200 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasNoMes(ano, mes);
}

function paraNumeroDoDia(data: string): number {
  const { ano, mes, dia } = separarData(data);
  return Date.UTC(ano, mes - 1, dia) / MS_POR_DIA;
}

function deNumeroDoDia(numero: number): string {
  const d = new Date(numero * MS_POR_DIA);
  return montarData(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function adicionarDias(data: string, dias: number): string {
  return deNumeroDoDia(paraNumeroDoDia(data) + dias);
}

export function diferencaEmDias(de: string, ate: string): number {
  return paraNumeroDoDia(ate) - paraNumeroDoDia(de);
}

/**
 * Soma meses mantendo o dia. Se o mês de destino for mais curto, usa o último dia dele:
 * 31/01 + 1 mês = 28/02 (ou 29/02). `diaPreferido` serve às séries: uma conta que vence
 * todo dia 31 volta a cair no dia 31 em março, em vez de ficar presa no 28.
 */
export function adicionarMeses(data: string, meses: number, diaPreferido?: number): string {
  const { ano, mes, dia } = separarData(data);
  const indice = ano * 12 + (mes - 1) + meses;
  const novoAno = Math.floor(indice / 12);
  const novoMes = (indice % 12) + 1;
  const dias = diasNoMes(novoAno, novoMes);
  return montarData(novoAno, novoMes, Math.min(diaPreferido ?? dia, dias));
}

export function inicioDoMes(data: string): string {
  const { ano, mes } = separarData(data);
  return montarData(ano, mes, 1);
}

export function fimDoMes(data: string): string {
  const { ano, mes } = separarData(data);
  return montarData(ano, mes, diasNoMes(ano, mes));
}

/** Viradas de mês entre duas datas: de 31/01 a 01/02 há 1; de 01/01 a 31/01, nenhuma. */
export function mesesEntre(de: string, ate: string): number {
  const a = separarData(de);
  const b = separarData(ate);
  return (b.ano - a.ano) * 12 + (b.mes - a.mes);
}

/** 0 = domingo … 6 = sábado. */
export function diaDaSemana(data: string): number {
  return new Date(paraNumeroDoDia(data) * MS_POR_DIA).getUTCDay();
}

/**
 * Data de hoje no fuso do usuário. Às 22h em Brasília já é o dia seguinte em UTC,
 * e uma conta "vencendo hoje" não pode virar "vencida" por causa disso.
 */
export function hojeNoFuso(fuso: string, agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(agora);
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value);
  return montarData(valor('year'), valor('month'), valor('day'));
}

// Meses no formato AAAA-MM, usados em URLs e competências.

export function ehMesValido(texto: string): boolean {
  return PADRAO_MES.test(texto);
}

export function mesDaData(data: string): string {
  return data.slice(0, 7);
}

export function primeiroDiaDoMes(mes: string): string {
  return `${mes}-01`;
}

export function adicionarMesesAoMes(mes: string, quantidade: number): string {
  return mesDaData(adicionarMeses(primeiroDiaDoMes(mes), quantidade));
}

// Apresentação em português. As datas são montadas em UTC e formatadas em UTC
// para que nenhum fuso desloque o dia.

const formatos = {
  curta: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }),
  diaMes: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: 'numeric', month: 'short' }),
  extensa: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }),
  semana: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }),
  mes: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' }),
  mesCurto: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short', year: '2-digit' }),
  nomeDoMes: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long' }),
};

export type EstiloDeData = keyof typeof formatos;

export function formatarData(data: string, estilo: EstiloDeData = 'curta'): string {
  const { ano, mes, dia } = separarData(data);
  return formatos[estilo].format(new Date(Date.UTC(ano, mes - 1, dia))).replace(/\.$/, '');
}

/** Data curta das listas: "3 de dez" no ano de hoje, "3 de dez de 2027" fora dele. */
export function formatarDataCurta(data: string, hoje: string): string {
  const ano = data.slice(0, 4);
  return ano === hoje.slice(0, 4) ? formatarData(data, 'diaMes') : `${formatarData(data, 'diaMes')} de ${ano}`;
}

export function formatarMes(mes: string, estilo: 'mes' | 'mesCurto' | 'nomeDoMes' = 'mes'): string {
  return formatarData(primeiroDiaDoMes(mes), estilo);
}
