import { formatarData } from '@/dominio/datas';

/**
 * A frase que explica um livre para gastar negativo. Saldo que já começa negativo não é questão de
 * prazo e, sem nada cadastrado, a frase do painel vazio basta. Só fala em prazo quando o que entra
 * cobre as contas até o fim do mês, mas chega depois delas.
 */
export function explicacaoDoNegativo(d: {
  hoje: string;
  /** O fim do mês já escrito ("31 de dez"). */
  ateOFim: string;
  saldoEmContas: number;
  entra: number;
  saldoFinal: number;
  primeiroDiaNegativo: string | null;
  semConta: boolean;
}): string | null {
  if (!d.primeiroDiaNegativo) return 'O saldo não fica negativo, mas para pagar tudo é preciso usar parte do que está guardado em metas.';
  if (d.saldoEmContas < 0) return d.semConta ? null : 'O saldo de hoje já está negativo.';
  const quando = d.primeiroDiaNegativo === d.hoje ? 'hoje' : `em ${formatarData(d.primeiroDiaNegativo, 'diaMes')}`;
  if (d.entra === 0) return `As contas até ${d.ateOFim} passam do saldo de hoje, e ele fica negativo ${quando}.`;
  if (d.saldoFinal < 0) return `Mesmo com o que ainda entra, as contas até ${d.ateOFim} passam do saldo, e ele fica negativo ${quando}.`;
  return `Contas vencem antes de o dinheiro entrar, e o saldo fica negativo ${quando}.`;
}
