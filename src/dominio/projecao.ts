import { adicionarMesesAoMes, mesDaData } from './datas';

/**
 * Projeção do dinheiro em contas a partir do saldo de hoje e dos movimentos esperados.
 *
 * Só entra aqui o que mexe no dinheiro das contas: receitas, despesas pagas por conta e
 * o pagamento das faturas. Compras no cartão aparecem dentro do valor da fatura, no dia
 * do vencimento, para que nenhum gasto seja contado duas vezes.
 *
 * O saldo considerado em cada dia é o do fim do dia. Um salário e um boleto no mesmo
 * dia não geram alerta de saldo negativo, assim como o banco não cobraria juros.
 */

/** confirmado: já aconteceu ou já foi cobrado. previsto: cadastrado para o futuro. simulado: hipótese do simulador. */
export type Certeza = 'confirmado' | 'previsto' | 'simulado';

export type TipoDeMovimento = 'receita' | 'despesa' | 'fatura' | 'transferencia';

export interface Movimento {
  id: string;
  data: string;
  descricao: string;
  /** Efeito no dinheiro em contas: positivo entra, negativo sai. */
  valor: number;
  tipo: TipoDeMovimento;
  certeza: Certeza;
  recorrenciaId?: string;
  cartaoId?: string;
  fatura?: string;
}

export interface PassoDaProjecao extends Movimento {
  /** Saldo logo depois deste movimento. */
  saldo: number;
  /** Data original anterior a hoje: conta vencida ou receita atrasada, contada como hoje. */
  emAtraso: boolean;
}

export interface Projecao {
  hoje: string;
  ate: string;
  saldoInicial: number;
  saldoFinal: number;
  entradas: number;
  saidas: number;
  passos: PassoDaProjecao[];
  /** Saldo no fim de cada dia com movimento, começando por hoje. */
  fimDoDia: { data: string; saldo: number }[];
  menorSaldo: { data: string; saldo: number };
  primeiroDiaNegativo: string | null;
}

export interface EntradaDaProjecao {
  hoje: string;
  saldoAtual: number;
  movimentos: Movimento[];
}

export function projetarSaldo({ hoje, saldoAtual, movimentos }: EntradaDaProjecao, ate: string): Projecao {
  const ordenados = movimentos
    .filter((m) => m.data <= ate && m.valor !== 0)
    .map((m) => ({ ...m, emAtraso: m.data < hoje, data: m.data < hoje ? hoje : m.data }))
    .sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor);

  let saldo = saldoAtual;
  let entradas = 0;
  let saidas = 0;
  const passos: PassoDaProjecao[] = [];
  const fimDoDia = [{ data: hoje, saldo }];

  for (const m of ordenados) {
    saldo += m.valor;
    if (m.valor > 0) entradas += m.valor;
    else saidas -= m.valor;
    passos.push({ ...m, saldo });

    const ultimo = fimDoDia[fimDoDia.length - 1];
    if (ultimo && ultimo.data === m.data) ultimo.saldo = saldo;
    else fimDoDia.push({ data: m.data, saldo });
  }

  let menorSaldo = fimDoDia[0] ?? { data: hoje, saldo: saldoAtual };
  for (const dia of fimDoDia) if (dia.saldo < menorSaldo.saldo) menorSaldo = dia;

  return {
    hoje,
    ate,
    saldoInicial: saldoAtual,
    saldoFinal: saldo,
    entradas,
    saidas,
    passos,
    fimDoDia,
    menorSaldo: { ...menorSaldo },
    primeiroDiaNegativo: fimDoDia.find((d) => d.saldo < 0)?.data ?? null,
  };
}

/** Saldo previsto no fim do dia informado. */
export function saldoNaData(projecao: Projecao, data: string): number {
  let saldo = projecao.saldoInicial;
  for (const dia of projecao.fimDoDia) {
    if (dia.data > data) break;
    saldo = dia.saldo;
  }
  return saldo;
}

export interface ResumoDoMes {
  mes: string;
  entradas: number;
  saidas: number;
  saldoFinal: number;
}

/** Um resumo para cada mês entre hoje e o fim da projeção, inclusive meses sem movimento. */
export function resumirPorMes(projecao: Projecao): ResumoDoMes[] {
  const resumos: ResumoDoMes[] = [];
  let saldo = projecao.saldoInicial;
  let i = 0;
  for (let mes = mesDaData(projecao.hoje); mes <= mesDaData(projecao.ate); mes = adicionarMesesAoMes(mes, 1)) {
    const resumo: ResumoDoMes = { mes, entradas: 0, saidas: 0, saldoFinal: saldo };
    for (let passo = projecao.passos[i]; passo && mesDaData(passo.data) === mes; passo = projecao.passos[++i]) {
      if (passo.valor > 0) resumo.entradas += passo.valor;
      else resumo.saidas -= passo.valor;
      saldo = passo.saldo;
    }
    resumo.saldoFinal = saldo;
    resumos.push(resumo);
  }
  return resumos;
}
