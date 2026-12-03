export const TIPOS_DE_CONTA = [
  'corrente',
  'poupanca',
  'dinheiro',
  'carteira_digital',
  'pagamento',
  'investimento',
  'outra',
  'cartao_credito',
] as const;

export type TipoDeConta = (typeof TIPOS_DE_CONTA)[number];

export const ROTULOS_DOS_TIPOS: Record<TipoDeConta, string> = {
  corrente: 'Conta corrente',
  poupanca: 'Poupança',
  dinheiro: 'Dinheiro',
  carteira_digital: 'Carteira digital',
  pagamento: 'Conta de pagamento',
  investimento: 'Investimento',
  outra: 'Outra conta',
  cartao_credito: 'Cartão de crédito',
};

/**
 * Contas do dia a dia formam o "saldo em contas" e a projeção. Investimentos entram no
 * patrimônio, mas não no dinheiro disponível para gastar; o cartão é dívida, e o dinheiro
 * só sai das contas quando a fatura é paga.
 */
export function ehContaDoDiaADia(tipo: TipoDeConta): boolean {
  return tipo !== 'cartao_credito' && tipo !== 'investimento';
}

export const FORMAS_DE_PAGAMENTO = ['pix', 'debito', 'boleto', 'dinheiro', 'transferencia', 'debito_automatico', 'outra'] as const;

export type FormaDePagamento = (typeof FORMAS_DE_PAGAMENTO)[number];

export const ROTULOS_DAS_FORMAS: Record<FormaDePagamento, string> = {
  pix: 'Pix',
  debito: 'Cartão de débito',
  boleto: 'Boleto',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência',
  debito_automatico: 'Débito automático',
  outra: 'Outra',
};
