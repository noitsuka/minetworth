import { adicionarMeses, diasNoMes, mesesEntre, separarData } from './datas';
import type { Projecao } from './projecao';

/**
 * Orçamentos, metas e dívidas: comparações entre o planejado e o realizado.
 * Todas as funções recebem valores já somados; quem consulta o banco decide o período.
 */

// Orçamentos

/** A partir de 80% do valor planejado, o orçamento passa a pedir atenção. */
export const LIMIAR_DE_ATENCAO = 0.8;

export type NivelDoOrcamento = 'ok' | 'atencao' | 'estourado';

export interface AvaliacaoDoOrcamento {
  restante: number;
  /** Fração do planejado já usada; null quando o planejado é zero. */
  consumido: number | null;
  nivel: NivelDoOrcamento;
  /** Gasto esperado até o fim do mês mantendo o ritmo atual; null em meses passados ou futuros. */
  projecaoNoFimDoMes: number | null;
}

/**
 * `hoje` permite estimar o ritmo: R$ 400 gastos até o dia 10 de um mês de 30 dias
 * indicam R$ 1.200 no fim do mês.
 *
 * `depoisDeHoje` é a parte do utilizado com data futura, como a parcela do cartão que já
 * nasce efetivada. Ela entra no fim do mês uma vez só; no ritmo, faria R$ 300 do dia 20
 * virarem R$ 9.300 no dia 1º.
 */
export function avaliarOrcamento(planejado: number, utilizado: number, mes: string, hoje: string, depoisDeHoje = 0): AvaliacaoDoOrcamento {
  const consumido = planejado > 0 ? utilizado / planejado : null;
  const nivel: NivelDoOrcamento =
    utilizado > planejado ? 'estourado' : consumido !== null && consumido >= LIMIAR_DE_ATENCAO ? 'atencao' : 'ok';

  let projecaoNoFimDoMes: number | null = null;
  if (hoje.startsWith(mes)) {
    const { ano, mes: m, dia } = separarData(hoje);
    projecaoNoFimDoMes = Math.round(((utilizado - depoisDeHoje) / dia) * diasNoMes(ano, m)) + depoisDeHoje;
  }
  return { restante: planejado - utilizado, consumido, nivel, projecaoNoFimDoMes };
}

/**
 * Fração cortada em pontos percentuais inteiros, para baixo: 79,6% não pode aparecer como
 * 80% sem o alerta dos 80%. O arredondamento antes do corte evita que 0,29 × 100
 * (28,999… em ponto flutuante) vire 28%.
 */
export function percentualParaBaixo(proporcao: number): number {
  return Math.floor(Math.round(proporcao * 1e6) / 1e4) / 100;
}

// Metas

export interface AvaliacaoDaMeta {
  faltam: number;
  /** Entre 0 e 1. */
  progresso: number;
  concluida: boolean;
  /** Meses de aporte até a data-alvo, contando o atual. Null sem data-alvo ou com prazo vencido. */
  mesesRestantes: number | null;
  aporteMensalNecessario: number | null;
  /** Mês em que a meta seria atingida mantendo a média de aportes recentes. */
  previsaoDeConclusao: string | null;
}

export function avaliarMeta(entrada: {
  alvo: number;
  acumulado: number;
  dataAlvo: string | null;
  hoje: string;
  aporteMedioMensal: number;
}): AvaliacaoDaMeta {
  const { alvo, acumulado, dataAlvo, hoje, aporteMedioMensal } = entrada;
  const faltam = Math.max(alvo - acumulado, 0);
  const concluida = faltam === 0;
  const mesesRestantes = dataAlvo && dataAlvo >= hoje ? mesesEntre(hoje, dataAlvo) + 1 : null;

  return {
    faltam,
    progresso: alvo > 0 ? Math.min(Math.max(acumulado, 0) / alvo, 1) : 0,
    concluida,
    mesesRestantes,
    aporteMensalNecessario: concluida ? 0 : mesesRestantes ? Math.ceil(faltam / mesesRestantes) : null,
    previsaoDeConclusao:
      concluida || aporteMedioMensal <= 0
        ? null
        : adicionarMeses(hoje, Math.ceil(faltam / aporteMedioMensal) - 1).slice(0, 7),
  };
}

// Dívidas

export interface ParcelaDaDivida {
  data: string;
  valor: number;
  paga: boolean;
}

export interface ResumoDaDivida {
  pago: number;
  /** Soma das parcelas ainda em aberto. */
  restanteNasParcelas: number;
  /** Quanto ainda se deve. A origem diz de onde o número veio, para a tela explicar. */
  saldoDevedor: number;
  /**
   * quitada: marcada como paga. informado: o valor que o credor informou, menos os
   * pagamentos feitos depois da informação. parcelas: a soma das parcelas em aberto.
   * valor-original: dívida sem cronograma, valor original menos o que já foi pago.
   */
  origemDoSaldo: 'quitada' | 'informado' | 'parcelas' | 'valor-original';
  previsaoDeQuitacao: string | null;
  parcelasPagas: number;
  parcelasRestantes: number;
}

export function resumirDivida(entrada: {
  valorOriginal: number;
  pagoAntesDoCadastro: number;
  parcelas: ParcelaDaDivida[];
  saldoInformado?: { valor: number; data: string } | null;
  quitadaEm?: string | null;
}): ResumoDaDivida {
  const pagas = entrada.parcelas.filter((p) => p.paga);
  const abertas = entrada.parcelas.filter((p) => !p.paga);
  const soma = (lista: ParcelaDaDivida[]) => lista.reduce((total, p) => total + p.valor, 0);
  const restanteNasParcelas = soma(abertas);
  const pago = entrada.pagoAntesDoCadastro + soma(pagas);
  const informado = entrada.saldoInformado;

  const [saldoDevedor, origemDoSaldo]: [number, ResumoDaDivida['origemDoSaldo']] = entrada.quitadaEm
    ? [0, 'quitada']
    : informado
      ? [Math.max(informado.valor - soma(pagas.filter((p) => p.data > informado.data)), 0), 'informado']
      : abertas.length > 0
        ? [restanteNasParcelas, 'parcelas']
        : [Math.max(entrada.valorOriginal - pago, 0), 'valor-original'];

  return {
    pago,
    restanteNasParcelas,
    saldoDevedor,
    origemDoSaldo,
    previsaoDeQuitacao: entrada.quitadaEm
      ? null
      : abertas.reduce<string | null>((ultima, p) => (!ultima || p.data > ultima ? p.data : ultima), null),
    parcelasPagas: pagas.length,
    parcelasRestantes: abertas.length,
  };
}

// Painel

/**
 * Quanto dá para gastar hoje sem o saldo ficar negativo em nenhum dia até o fim do
 * período e sem tocar no que está reservado em metas. Um gasto de hoje baixa todos os
 * saldos futuros pelo mesmo valor, então o limite é o dia mais apertado da projeção.
 *
 * Subtrair as contas do mês inteiro do saldo de hoje daria negativo todo mês antes do
 * salário cair, mesmo quando o salário chega antes dos vencimentos.
 */
export function livreParaGastar(projecao: Pick<Projecao, 'menorSaldo'>, reservado: number): number {
  return projecao.menorSaldo.saldo - reservado;
}
