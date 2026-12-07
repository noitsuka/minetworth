import type { EventoDoCalendario } from '@/servidor/casos-de-uso/calendario';

type Evento = Pick<
  EventoDoCalendario,
  'data' | 'tipo' | 'valor' | 'efetivado' | 'interna' | 'recorrenciaId' | 'parcela' | 'totalDeParcelas' | 'compras'
>;

/** Pendente com data passada. Fatura sem nada em aberto não atrasa. */
export function estaAtrasado(evento: Evento, hoje: string): boolean {
  return !evento.efetivado && evento.valor !== 0 && evento.data < hoje;
}

function oQueE({ tipo, interna, compras, parcela, totalDeParcelas, recorrenciaId }: Evento): string {
  if (tipo === 'fatura') return compras ? `${compras} ${compras === 1 ? 'compra' : 'compras'}` : '';
  if (tipo === 'transferencia') return interna ? 'Transferência entre contas' : 'Transferência';
  if (parcela && totalDeParcelas) return `Parcela ${parcela}/${totalDeParcelas}`;
  return recorrenciaId ? 'Conta fixa' : '';
}

function situacao({ tipo, valor, efetivado }: Evento): string {
  if (tipo === 'fatura') return efetivado || valor === 0 ? 'paga' : 'a pagar';
  if (tipo === 'transferencia') return efetivado ? '' : 'pendente';
  if (valor > 0) return efetivado ? 'recebido' : 'a receber';
  return efetivado ? 'pago' : 'a pagar';
}

/** O que é e em que pé está, como "Parcela 2/3" e "a pagar", separados porque a grade do mês só mostra a situação. O atraso fica de fora: ganha etiqueta própria. */
export function detalheDoEvento(evento: Evento, hoje: string): { oQueE: string; situacao: string } {
  return { oQueE: oQueE(evento), situacao: estaAtrasado(evento, hoje) ? '' : situacao(evento) };
}

/** Transferência entre contas do dia a dia fica de fora: não entra nem sai dinheiro. */
export function totaisDoDia(eventos: Pick<EventoDoCalendario, 'valor' | 'interna'>[]): { entradas: number; saidas: number } {
  let entradas = 0;
  let saidas = 0;
  for (const { valor, interna } of eventos) {
    if (interna) continue;
    if (valor > 0) entradas += valor;
    else saidas += valor;
  }
  return { entradas, saidas };
}
