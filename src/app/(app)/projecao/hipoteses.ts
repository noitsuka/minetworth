import { textoDoValor } from '@/componentes/valor';
import { adicionarDias, ehDataValida, formatarData } from '@/dominio/datas';
import { distribuirParcelas, ehValorValido } from '@/dominio/dinheiro';
import type { Movimento } from '@/dominio/projecao';
import type { CartaoSimulado, Hipotese, RecorrenciaSimulada, ResultadoDaSimulacao } from '@/dominio/simulacao';

/**
 * Regras do formulário do simulador: o que cada hipótese guarda enquanto a pessoa
 * preenche, como vira uma Hipotese do domínio e o que falta quando ainda não vira.
 */

export type TipoDeHipotese = Hipotese['tipo'];

export const TITULOS: Record<TipoDeHipotese, string> = {
  gasto: 'Gasto',
  receita: 'Receita extra',
  'compra-parcelada': 'Compra parcelada',
  'cancelar-recorrencia': 'Cancelar conta fixa',
  adiar: 'Atrasar recebimento',
};

export const MAXIMO_DE_PARCELAS = 24;

export type Rascunho = { chave: number } & (
  | { tipo: 'gasto' | 'receita'; valor: number | null; data: string; descricao: string }
  | { tipo: 'compra-parcelada'; valor: number | null; parcelas: number; cartaoId: string; data: string; descricao: string }
  | { tipo: 'cancelar-recorrencia'; recorrenciaId: string; aPartirDe: string }
  | { tipo: 'adiar'; movimentoId: string; novaData: string }
);

export interface DadosDoSimulador {
  hoje: string;
  ate: string;
  cartoes: CartaoSimulado[];
  recorrencias: RecorrenciaSimulada[];
  /** Os únicos movimentos que dá para atrasar: ver recebimentosPrevistos. */
  recebimentos: Movimento[];
}

/** Total previsto de cada fatura a partir da atual, a base de faturasComCompra. */
export interface FaturaDoCartao {
  cartaoId: string;
  fatura: string;
  total: number;
}

export function recebimentosPrevistos(movimentos: Movimento[]): Movimento[] {
  return movimentos.filter((m) => m.valor > 0 && m.certeza === 'previsto').sort((a, b) => a.data.localeCompare(b.data));
}

/** Atrasar é passar para depois da data prevista; o que já está atrasado conta como hoje. */
export function primeiraDataParaAdiar(movimento: Movimento, hoje: string): string {
  return adicionarDias(movimento.data > hoje ? movimento.data : hoje, 1);
}

export function sugerirNovaData(movimento: Movimento, hoje: string): string {
  return adicionarDias(primeiraDataParaAdiar(movimento, hoje), 6);
}

export function novoRascunho(tipo: TipoDeHipotese, dados: DadosDoSimulador, chave: number): Rascunho {
  switch (tipo) {
    case 'gasto':
    case 'receita':
      return { chave, tipo, valor: null, data: dados.hoje, descricao: '' };
    case 'compra-parcelada':
      return { chave, tipo, valor: null, parcelas: 3, cartaoId: dados.cartoes[0]?.id ?? '', data: dados.hoje, descricao: '' };
    case 'cancelar-recorrencia':
      return { chave, tipo, recorrenciaId: dados.recorrencias[0]?.id ?? '', aPartirDe: dados.hoje };
    case 'adiar': {
      const primeiro = dados.recebimentos[0];
      return { chave, tipo, movimentoId: primeiro?.id ?? '', novaData: primeiro ? sugerirNovaData(primeiro, dados.hoje) : dados.hoje };
    }
  }
}

export type Campo = 'valor' | 'data' | 'parcelas' | 'cartaoId' | 'recorrenciaId' | 'aPartirDe' | 'movimentoId' | 'novaData';

export type Montagem = { ok: true; hipotese: Hipotese } | { ok: false; campo: Campo; mensagem: string };

const falha = (campo: Campo, mensagem: string): Montagem => ({ ok: false, campo, mensagem });

/** "6 de dez" no ano de hoje e "10 de jan de 2027" fora dele: o formato das datas na projeção. */
export function dataCurta(data: string, hoje: string): string {
  const texto = formatarData(data, 'diaMes');
  return data.slice(0, 4) === hoje.slice(0, 4) ? texto : `${texto} de ${data.slice(0, 4)}`;
}

/** "hoje" ou "em 6 de dez". */
export const emQuando = (data: string, hoje: string) => (data === hoje ? 'hoje' : `em ${dataCurta(data, hoje)}`);

const noPeriodo = (data: string, { hoje, ate }: DadosDoSimulador) => ehDataValida(data) && data >= hoje && data <= ate;
const mensagemDoPeriodo = ({ hoje, ate }: DadosDoSimulador) => `Escolha uma data entre hoje e ${dataCurta(ate, hoje)}.`;

function valorPositivo(valor: number | null): number | Montagem {
  if (valor === null) return falha('valor', 'Informe o valor.');
  return valor > 0 && ehValorValido(valor) ? valor : falha('valor', 'Informe um valor maior que zero.');
}

/** Converte o rascunho na hipótese do domínio ou diz o que falta para ela entrar na simulação. */
export function montarHipotese(r: Rascunho, dados: DadosDoSimulador): Montagem {
  const { hoje } = dados;
  switch (r.tipo) {
    case 'gasto':
    case 'receita': {
      const valor = valorPositivo(r.valor);
      if (typeof valor !== 'number') return valor;
      if (!noPeriodo(r.data, dados)) return falha('data', mensagemDoPeriodo(dados));
      return { ok: true, hipotese: { tipo: r.tipo, descricao: r.descricao.trim() || TITULOS[r.tipo], valor, data: r.data } };
    }
    case 'compra-parcelada': {
      const valor = valorPositivo(r.valor);
      if (typeof valor !== 'number') return valor;
      if (!Number.isInteger(r.parcelas) || r.parcelas < 1 || r.parcelas > MAXIMO_DE_PARCELAS) {
        return falha('parcelas', `Escolha de 1 a ${MAXIMO_DE_PARCELAS} parcelas.`);
      }
      if (valor < r.parcelas) return falha('valor', 'Cada parcela precisa de pelo menos R$ 0,01.');
      const cartao = dados.cartoes.find((c) => c.id === r.cartaoId);
      if (!cartao) return falha('cartaoId', 'Escolha um cartão.');
      if (!noPeriodo(r.data, dados)) return falha('data', mensagemDoPeriodo(dados));
      const descricao = r.descricao.trim() || TITULOS[r.tipo];
      return { ok: true, hipotese: { tipo: r.tipo, descricao, valor, parcelas: r.parcelas, data: r.data, cartao } };
    }
    case 'cancelar-recorrencia': {
      const recorrencia = dados.recorrencias.find((s) => s.id === r.recorrenciaId);
      if (!recorrencia) return falha('recorrenciaId', 'Escolha uma conta fixa.');
      if (!noPeriodo(r.aPartirDe, dados)) return falha('aPartirDe', mensagemDoPeriodo(dados));
      return { ok: true, hipotese: { tipo: r.tipo, recorrencia, aPartirDe: r.aPartirDe } };
    }
    case 'adiar': {
      const movimento = dados.recebimentos.find((m) => m.id === r.movimentoId);
      if (!movimento) return falha('movimentoId', 'Escolha um recebimento.');
      const minimo = primeiraDataParaAdiar(movimento, hoje);
      if (!ehDataValida(r.novaData) || r.novaData < minimo) {
        return falha('novaData', `Escolha uma data a partir de ${dataCurta(minimo, hoje)}.`);
      }
      return { ok: true, hipotese: { tipo: r.tipo, movimentoId: movimento.id, novaData: r.novaData } };
    }
  }
}

/**
 * Formulário de lançamento já preenchido com o gasto ou a compra simulados; depois de
 * salvar, a pessoa volta para `voltar`. Só a descrição digitada vai junto, não a padrão.
 */
export function linkParaRegistrar(r: Rascunho, h: Hipotese, voltar: string): string | null {
  if (h.tipo !== 'gasto' && h.tipo !== 'compra-parcelada') return null;
  const campos = new URLSearchParams({ tipo: 'despesa', valor: String(h.valor), data: h.data });
  const descricao = 'descricao' in r ? r.descricao.trim() : '';
  if (descricao) campos.set('descricao', descricao);
  if (h.tipo === 'compra-parcelada') {
    campos.set('contaId', h.cartao.id);
    campos.set('parcelas', String(h.parcelas));
  }
  campos.set('voltar', voltar);
  return `/lancamentos/novo?${campos}`;
}

/** "6x de R$ 600,00", ou "1x de R$ 600,05 e 5x de R$ 600,00" quando a divisão deixa sobra. */
export function textoDasParcelas(valor: number, parcelas: number): string {
  const [primeira = 0, outra = primeira] = distribuirParcelas(valor, parcelas);
  if (primeira === outra) return `${parcelas}x de ${textoDoValor(outra)}`;
  return `1x de ${textoDoValor(primeira)} e ${parcelas - 1}x de ${textoDoValor(outra)}`;
}

export const textoDasIncompletas = (quantidade: number) =>
  quantidade === 1 ? '1 hipótese incompleta fica fora da conta' : `${quantidade} hipóteses incompletas ficam fora da conta`;

/** Frase do resultado para leitores de tela, sem valores quando a pessoa escolheu ocultá-los. */
export function resumoDoResultado({ base, cenario, diferenca }: ResultadoDaSimulacao, oculto: boolean, incompletas: number): string {
  const { hoje } = base;
  const fim = dataCurta(cenario.ate, hoje);
  const frases = oculto
    ? [`Com as hipóteses, o saldo em ${fim} fica ${diferenca === 0 ? 'igual' : diferenca > 0 ? 'maior' : 'menor'}.`]
    : [
        `Com as hipóteses, o saldo em ${fim} fica em ${textoDoValor(cenario.saldoFinal)}, ${
          diferenca === 0 ? 'igual à projeção' : `${textoDoValor(Math.abs(diferenca))} ${diferenca > 0 ? 'a mais' : 'a menos'}`
        }.`,
        `Menor saldo: ${textoDoValor(cenario.menorSaldo.saldo)} ${emQuando(cenario.menorSaldo.data, hoje)}.`,
        `Na projeção, ${textoDoValor(base.menorSaldo.saldo)} ${emQuando(base.menorSaldo.data, hoje)}.`,
      ];
  if (incompletas > 0) frases.unshift(`${textoDasIncompletas(incompletas)}.`);
  frases.push(cenario.primeiroDiaNegativo ? `Fica negativo pela primeira vez ${emQuando(cenario.primeiroDiaNegativo, hoje)}.` : `Não fica negativo até ${fim}.`);
  return frases.join(' ');
}
