/**
 * Valores monetários são inteiros em centavos. Ponto flutuante binário não representa
 * 0,10 com exatidão, e somas de milhares de lançamentos acumulariam erro. Um Number
 * guarda inteiros exatos até 2^53 − 1, muito acima de VALOR_MAXIMO.
 */

/** Maior valor aceito em um único lançamento: R$ 999.999.999,99. */
export const VALOR_MAXIMO = 99_999_999_999;

export const MOEDAS = ['BRL', 'USD', 'EUR'] as const;
export type Moeda = (typeof MOEDAS)[number];

export function ehValorValido(valor: unknown): valor is number {
  return Number.isSafeInteger(valor) && Math.abs(valor as number) <= VALOR_MAXIMO;
}

const MILHARES = /^(\d{1,3}(\.\d{3})*|\d*)$/;

/**
 * Lê um valor digitado em português: "1.234,56", "1234,5", "R$ 10", "0,99", "-12,30".
 * Sem vírgula, aceita ponto como separador decimal quando ele não separa milhares
 * ("10.50" vira R$ 10,50; "1.500" vira R$ 1.500,00). Devolve centavos ou null.
 */
export function lerValor(texto: string): number | null {
  let t = texto.replace(/R\$|\s| /g, '');
  const negativo = t.startsWith('-');
  if (negativo) t = t.slice(1);

  let inteiro: string;
  let fracao = '';
  if (t.includes(',')) {
    const partes = t.split(',');
    if (partes.length !== 2) return null;
    const [i = '', f = ''] = partes;
    if (!MILHARES.test(i) || !/^\d{0,2}$/.test(f) || (i === '' && f === '')) return null;
    inteiro = i.replaceAll('.', '');
    fracao = f;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    inteiro = t.replaceAll('.', '');
  } else if (/^\d+(\.\d{1,2})?$/.test(t)) {
    [inteiro = '', fracao = ''] = t.split('.');
  } else {
    return null;
  }

  if (inteiro.length > 12) return null;
  const centavos = Number(inteiro || '0') * 100 + Number(fracao.padEnd(2, '0'));
  if (centavos > VALOR_MAXIMO) return null;
  return negativo ? -centavos || 0 : centavos;
}

/** "12345" centavos → "123.45", texto decimal exato que o Intl formata sem passar por float. */
function paraDecimal(centavos: number): `${number}` {
  const absoluto = Math.abs(centavos);
  const sinal = centavos < 0 ? '-' : '';
  return `${sinal}${Math.trunc(absoluto / 100)}.${String(absoluto % 100).padStart(2, '0')}` as `${number}`;
}

const formatadores = new Map<string, Intl.NumberFormat>();

function formatador(chave: string, criar: () => Intl.NumberFormat): Intl.NumberFormat {
  let f = formatadores.get(chave);
  if (!f) {
    f = criar();
    formatadores.set(chave, f);
  }
  return f;
}

export function formatarValor(centavos: number, moeda: Moeda = 'BRL'): string {
  return formatador(moeda, () => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda })).format(
    paraDecimal(centavos),
  );
}

/** Valor sem símbolo de moeda, como aparece num campo de formulário: "1.234,56". */
export function formatarValorParaCampo(centavos: number): string {
  return formatador('campo', () => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 })).format(
    paraDecimal(centavos),
  );
}

export function formatarPercentual(proporcao: number, casas = 0): string {
  return formatador(`pct${casas}`, () =>
    new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: casas }),
  ).format(proporcao);
}

/**
 * Divide um total em parcelas de centavos inteiros. A sobra da divisão vai para a
 * primeira parcela, como fazem os emissores de cartão: R$ 100,00 em 3x fica
 * 33,34 + 33,33 + 33,33.
 */
export function distribuirParcelas(total: number, quantidade: number): number[] {
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError(`Total inválido: ${total}`);
  if (!Number.isInteger(quantidade) || quantidade < 1) throw new RangeError(`Quantidade inválida: ${quantidade}`);
  const base = Math.floor(total / quantidade);
  const sobra = total - base * quantidade;
  return Array.from({ length: quantidade }, (_, i) => (i === 0 ? base + sobra : base));
}
