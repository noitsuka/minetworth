/**
 * Etiqueta de um lançamento que ainda não foi pago nem recebido. Efetivado não leva etiqueta.
 * A compra no cartão é paga pela fatura: ela não fica "A pagar" sozinha (o filtro de lançamentos
 * também a deixa de fora) nem "Em atraso", só agendada até a data chegar.
 */
export function situacaoDoLancamento(
  l: { efetivado: boolean; data: string; valor: number; tipo: string; fatura: string | null },
  hoje: string,
): { rotulo: string; tom: 'alerta' | 'previsto' } | null {
  if (l.efetivado) return null;
  if (l.fatura) return { rotulo: 'Agendada', tom: 'previsto' };
  if (l.data < hoje) return { rotulo: 'Em atraso', tom: 'alerta' };
  if (l.tipo === 'transferencia') return { rotulo: 'Agendada', tom: 'previsto' };
  return { rotulo: l.valor > 0 ? 'A receber' : 'A pagar', tom: 'previsto' };
}
