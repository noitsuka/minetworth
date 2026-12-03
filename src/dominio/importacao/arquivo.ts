import { ehDataValida } from '../datas';
import { ehValorValido } from '../dinheiro';

/** Limites de qualquer extrato importado. Um ano de movimento de uma pessoa fica muito abaixo disso. */
export const TAMANHO_MAXIMO = 2 * 1024 * 1024;
export const MAXIMO_DE_TRANSACOES = 5_000;
export const TAMANHO_DA_DESCRICAO = 120;
/** Tamanho máximo do FITID na especificação OFX. */
export const TAMANHO_DO_ID_EXTERNO = 255;

/** Transação lida de um extrato, ainda sem conta nem categoria. */
export interface TransacaoImportada {
  /** Data civil AAAA-MM-DD. */
  data: string;
  /** Centavos com sinal: positivo entra, negativo sai. */
  valor: number;
  descricao: string;
  /** FITID do OFX. Null no CSV e quando o banco repete o FITID dentro do arquivo. */
  idExterno: string | null;
}

export interface ErroDeLeitura {
  /** Número da transação no OFX ou da linha no CSV, a partir de 1. */
  posicao: number;
  mensagem: string;
}

export interface Leitura {
  transacoes: TransacaoImportada[];
  erros: ErroDeLeitura[];
}

/** Arquivo recusado por inteiro. A mensagem é escrita para o usuário. */
export class ArquivoRecusado extends Error {
  override name = 'ArquivoRecusado';
}

/**
 * UTF-8 quando os bytes formam UTF-8 válido; senão Windows-1252, que cobre o ISO-8859-1.
 * O charset do cabeçalho é só dica: bancos declaram 1252 em arquivos gravados em UTF-8, e
 * um texto em 1252 com acentos quase nunca é UTF-8 válido por acaso.
 */
export function lerTexto(bytes: Uint8Array): string {
  if (bytes.length > TAMANHO_MAXIMO) {
    throw new ArquivoRecusado(`O arquivo passa de ${TAMANHO_MAXIMO / 1024 / 1024} MB. Exporte um período menor.`);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Uma linha só, sem caracteres de controle, com no máximo 120 caracteres contados como o Postgres conta. */
export function limparDescricao(texto: string): string {
  const limpa = texto.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(limpa).slice(0, TAMANHO_DA_DESCRICAO).join('').trim() || 'Sem descrição';
}

/** Confere uma transação que voltou do navegador antes de gravá-la. */
export function ehTransacaoValida(t: TransacaoImportada): boolean {
  return (
    ehDataValida(t.data) &&
    ehValorValido(t.valor) &&
    t.valor !== 0 &&
    typeof t.descricao === 'string' &&
    t.descricao === limparDescricao(t.descricao) &&
    (t.idExterno === null ||
      (typeof t.idExterno === 'string' && t.idExterno.length > 0 && t.idExterno.length <= TAMANHO_DO_ID_EXTERNO))
  );
}
