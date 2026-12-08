import { formatarData } from '@/dominio/datas';
import type { Projecao } from '@/dominio/projecao';

/**
 * Rótulo da sobra do que entra depois do dia mais apertado: ela só conta no dia em que o dinheiro entra, e a
 * primeira entrada depois dele existe sempre que há sobra (o saldo final passa do menor). Com o dia mais
 * apertado hoje, ele continua sendo hoje até a receita entrar, então "amanhã" seria falso.
 */
export function quandoASobraConta({ passos, menorSaldo }: Pick<Projecao, 'passos' | 'menorSaldo'>): string {
  const primeira = passos.find((passo) => passo.valor > 0 && passo.data > menorSaldo.data);
  return primeira ? `Só conta a partir de ${formatarData(primeira.data, 'diaMes')}` : 'Ainda não conta';
}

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
