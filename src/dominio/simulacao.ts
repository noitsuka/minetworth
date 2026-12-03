import { type CicloDoCartao, datasDaFatura, faturaDaCompra, faturasDasParcelas } from './cartao';
import { adicionarDias, adicionarMeses } from './datas';
import { distribuirParcelas } from './dinheiro';
import { type EntradaDaProjecao, type Movimento, type Projecao, projetarSaldo } from './projecao';
import { ocorrenciasEntre, type RegraDeRecorrencia } from './recorrencia';

/**
 * Simulador "E se…?". Cada hipótese transforma a lista de movimentos esperados; a
 * projeção é refeita e comparada com a original. Nada aqui grava dados: o resultado
 * só vira lançamento quando o usuário confirma pelo formulário normal.
 */

export interface CartaoSimulado {
  id: string;
  nome: string;
  ciclo: CicloDoCartao;
}

export interface RecorrenciaSimulada extends RegraDeRecorrencia {
  id: string;
  descricao: string;
  /** Valor de cada ocorrência, sempre positivo. */
  valor: number;
  tipo: 'receita' | 'despesa';
  /** Preenchido quando a série é cobrada num cartão e, portanto, chega ao caixa pela fatura. */
  cartao?: CartaoSimulado;
}

export type Hipotese =
  | { tipo: 'gasto'; descricao: string; valor: number; data: string }
  | { tipo: 'receita'; descricao: string; valor: number; data: string }
  | { tipo: 'compra-parcelada'; descricao: string; valor: number; parcelas: number; data: string; cartao: CartaoSimulado }
  | { tipo: 'cancelar-recorrencia'; recorrencia: RecorrenciaSimulada; aPartirDe: string }
  | { tipo: 'adiar'; movimentoId: string; novaData: string };

function aplicar(movimentos: Movimento[], hipotese: Hipotese, id: string, ate: string): Movimento[] {
  switch (hipotese.tipo) {
    case 'gasto':
    case 'receita':
      return [
        ...movimentos,
        {
          id,
          data: hipotese.data,
          descricao: hipotese.descricao,
          valor: hipotese.tipo === 'gasto' ? -hipotese.valor : hipotese.valor,
          tipo: hipotese.tipo === 'gasto' ? 'despesa' : 'receita',
          certeza: 'simulado',
        },
      ];

    case 'compra-parcelada': {
      const { cartao } = hipotese;
      const valores = distribuirParcelas(hipotese.valor, hipotese.parcelas);
      const parcelas = faturasDasParcelas(cartao.ciclo, hipotese.data, hipotese.parcelas).map(
        (fatura, i): Movimento => ({
          id: `${id}-${i + 1}`,
          data: datasDaFatura(cartao.ciclo, fatura).vencimento,
          descricao: `${hipotese.descricao} (${i + 1}/${hipotese.parcelas})`,
          valor: -(valores[i] ?? 0),
          tipo: 'fatura',
          certeza: 'simulado',
          cartaoId: cartao.id,
          fatura,
        }),
      );
      return [...movimentos, ...parcelas];
    }

    case 'cancelar-recorrencia': {
      const { recorrencia, aPartirDe } = hipotese;
      if (!recorrencia.cartao) {
        return movimentos.filter((m) => !(m.recorrenciaId === recorrencia.id && m.data >= aPartirDe));
      }
      // No cartão a cobrança está somada à fatura; devolvemos o valor na fatura de cada ocorrência.
      const { cartao } = recorrencia;
      const devolucoes = ocorrenciasEntre(recorrencia, aPartirDe, ate).map((data): Movimento => {
        const fatura = faturaDaCompra(cartao.ciclo, data);
        return {
          id: `${id}-${data}`,
          data: datasDaFatura(cartao.ciclo, fatura).vencimento,
          descricao: `Sem ${recorrencia.descricao}`,
          valor: recorrencia.tipo === 'despesa' ? recorrencia.valor : -recorrencia.valor,
          tipo: 'fatura',
          certeza: 'simulado',
          cartaoId: cartao.id,
          fatura,
        };
      });
      return [...movimentos, ...devolucoes];
    }

    case 'adiar':
      return movimentos.map((m) =>
        m.id === hipotese.movimentoId ? { ...m, data: hipotese.novaData, certeza: 'simulado' } : m,
      );
  }
}

export function aplicarHipoteses(movimentos: Movimento[], hipoteses: Hipotese[], ate: string): Movimento[] {
  return hipoteses.reduce((lista, h, i) => aplicar(lista, h, `simulacao-${i + 1}`, ate), movimentos);
}

export interface ResultadoDaSimulacao {
  base: Projecao;
  cenario: Projecao;
  /** Quanto o saldo no fim do período muda com as hipóteses. */
  diferenca: number;
}

export function simular(entrada: EntradaDaProjecao, hipoteses: Hipotese[], ate: string): ResultadoDaSimulacao {
  const base = projetarSaldo(entrada, ate);
  const cenario = projetarSaldo({ ...entrada, movimentos: aplicarHipoteses(entrada.movimentos, hipoteses, ate) }, ate);
  return { base, cenario, diferenca: cenario.saldoFinal - base.saldoFinal };
}

/** Quanto deixaria de ser gasto (ou recebido) nos próximos `meses` sem a série. */
export function efeitoDeCancelar(recorrencia: RecorrenciaSimulada, aPartirDe: string, meses: number): number {
  const ate = adicionarDias(adicionarMeses(aPartirDe, meses), -1);
  return ocorrenciasEntre(recorrencia, aPartirDe, ate).length * recorrencia.valor;
}

export interface FaturaAfetada {
  fatura: string;
  vencimento: string;
  antes: number;
  depois: number;
}

/** Como ficam as faturas do cartão com uma compra parcelada a mais. `atuais` traz o total previsto de cada fatura. */
export function faturasComCompra(
  atuais: { fatura: string; total: number }[],
  compra: { valor: number; parcelas: number; data: string; cartao: CartaoSimulado },
): FaturaAfetada[] {
  const valores = distribuirParcelas(compra.valor, compra.parcelas);
  return faturasDasParcelas(compra.cartao.ciclo, compra.data, compra.parcelas).map((fatura, i) => {
    const antes = atuais.find((f) => f.fatura === fatura)?.total ?? 0;
    return {
      fatura,
      vencimento: datasDaFatura(compra.cartao.ciclo, fatura).vencimento,
      antes,
      depois: antes + (valores[i] ?? 0),
    };
  });
}
