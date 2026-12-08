import { adicionarMeses, diasNoMes, montarData, separarData } from './datas';

/**
 * Regras de fatura de cartão de crédito.
 *
 * Uma fatura é identificada pelo mês do vencimento ("fatura de janeiro" vence em janeiro),
 * guardado como o primeiro dia desse mês (AAAA-MM-01).
 *
 * `diaFechamento` guarda o "melhor dia de compra" que o app do banco mostra: compra
 * feita nesse dia ou depois entra na fatura seguinte. Emissores divergem sobre a compra
 * do próprio dia do fechamento (Nubank e Neon a mandam para a fatura seguinte, o Inter
 * indica o dia posterior como melhor dia), e o melhor dia de compra é o número que o
 * usuário encontra no app do banco. Quando o mês não tem o dia configurado
 * (dia 31 em abril), vale o último dia do mês. As regras completas estão em
 * docs/DOMINIO-FINANCEIRO.md, na seção "Cartão de crédito".
 */

export interface CicloDoCartao {
  diaFechamento: number;
  diaVencimento: number;
}

export type SituacaoDaFatura = 'futura' | 'aberta' | 'fechada' | 'paga' | 'vencida';

function diaLimitado(ano: number, mes: number, dia: number): string {
  return montarData(ano, mes, Math.min(dia, diasNoMes(ano, mes)));
}

/** Vencimento depois do fechamento no mesmo mês (fecha 3, vence 10) ou no mês seguinte (fecha 25, vence 5). */
function venceNoMesDoFechamento(ciclo: CicloDoCartao): boolean {
  return ciclo.diaVencimento > ciclo.diaFechamento;
}

/**
 * Com menos de 4 dias entre fechamento e vencimento, fevereiro faria as duas datas
 * coincidirem (fecha 28, vence 31 → ambos em 28/02). Emissores usam de 7 a 10 dias.
 */
export const PRAZO_MINIMO_DE_PAGAMENTO = 4;

/** Dias entre fechamento e vencimento, contando 30 dias quando o vencimento cai no mês seguinte. */
export function prazoDePagamento(ciclo: CicloDoCartao): number {
  return venceNoMesDoFechamento(ciclo)
    ? ciclo.diaVencimento - ciclo.diaFechamento
    : ciclo.diaVencimento + 30 - ciclo.diaFechamento;
}

export function cicloEhValido(ciclo: CicloDoCartao): boolean {
  const diaValido = (d: number) => Number.isInteger(d) && d >= 1 && d <= 31;
  return (
    diaValido(ciclo.diaFechamento) &&
    diaValido(ciclo.diaVencimento) &&
    prazoDePagamento(ciclo) >= PRAZO_MINIMO_DE_PAGAMENTO
  );
}

export function faturaDaCompra(ciclo: CicloDoCartao, dataCompra: string): string {
  const { ano, mes, dia } = separarData(dataCompra);
  const fechaNesteMes = dia < Math.min(ciclo.diaFechamento, diasNoMes(ano, mes));
  const mesesAteOVencimento = (fechaNesteMes ? 0 : 1) + (venceNoMesDoFechamento(ciclo) ? 0 : 1);
  return adicionarMeses(montarData(ano, mes, 1), mesesAteOVencimento);
}

export function datasDaFatura(ciclo: CicloDoCartao, fatura: string): { fechamento: string; vencimento: string } {
  const venc = separarData(fatura);
  const mesDoFechamento = separarData(venceNoMesDoFechamento(ciclo) ? fatura : adicionarMeses(fatura, -1));
  return {
    fechamento: diaLimitado(mesDoFechamento.ano, mesDoFechamento.mes, ciclo.diaFechamento),
    vencimento: diaLimitado(venc.ano, venc.mes, ciclo.diaVencimento),
  };
}

/** Fatura que recebe as compras feitas hoje. */
export function faturaAtual(ciclo: CicloDoCartao, hoje: string): string {
  return faturaDaCompra(ciclo, hoje);
}

/**
 * Fatura do valor informado ao cadastrar o cartão. Entre o fechamento e o vencimento, a
 * fatura que a pessoa ainda vai pagar é a fechada, não a que acabou de abrir.
 */
export function faturaDoSaldoInicial(ciclo: CicloDoCartao, hoje: string): string {
  const atual = faturaAtual(ciclo, hoje);
  const anterior = adicionarMeses(atual, -1);
  return hoje <= datasDaFatura(ciclo, anterior).vencimento ? anterior : atual;
}

/**
 * Faturas das parcelas de uma compra. A parcela n cai n − 1 meses depois da primeira;
 * calcular a partir da fatura (e não da data de cada parcela) evita que o ajuste de
 * dia em meses curtos empurre uma parcela para a fatura errada.
 */
export function faturasDasParcelas(ciclo: CicloDoCartao, dataCompra: string, quantidade: number): string[] {
  const primeira = faturaDaCompra(ciclo, dataCompra);
  return Array.from({ length: quantidade }, (_, i) => adicionarMeses(primeira, i));
}

/**
 * `saldo` é o que falta pagar: compras e encargos menos estornos e pagamentos.
 * Só a fatura atual está aberta; as seguintes, mesmo com parcelas lançadas, são futuras.
 * Uma fatura com pagamento parcial e prazo vencido continua "vencida" até ser quitada.
 */
export function situacaoDaFatura(ciclo: CicloDoCartao, fatura: string, saldo: number, hoje: string): SituacaoDaFatura {
  const atual = faturaAtual(ciclo, hoje);
  if (fatura > atual) return 'futura';
  if (fatura === atual) return 'aberta';
  const datas = datasDaFatura(ciclo, fatura);
  if (saldo <= 0) return 'paga';
  return hoje > datas.vencimento ? 'vencida' : 'fechada';
}
