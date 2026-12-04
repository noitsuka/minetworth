import { ehDataValida, montarData } from '../datas';
import { lerValor } from '../dinheiro';
import {
  ArquivoRecusado,
  type ErroDeLeitura,
  type Leitura,
  MAXIMO_DE_TRANSACOES,
  type TransacaoImportada,
  lerTexto,
  limparDescricao,
} from './arquivo';

/*
 * CSV de banco não tem layout oficial (Nubank, Inter e Itaú variam), então o arquivo é lido
 * como linhas e colunas e o usuário escolhe quais colunas são data, descrição e valor.
 */

/** Linhas e colunas segundo a RFC 4180. O separador (";" ou ",") é o que mais aparece fora de aspas na primeira linha. */
export function lerCsv(bytes: Uint8Array): string[][] {
  const texto = lerTexto(bytes);
  const primeira = texto.slice(0, texto.search(/[\r\n]|$/)).replace(/"[^"]*"/g, '');
  const separador = primeira.split(',').length > primeira.split(';').length ? ',' : ';';

  const linhas: string[][] = [];
  let linha: string[] = [];
  let celula = '';
  let entreAspas = false;
  const fecharLinha = () => {
    linha.push(celula);
    linhas.push(linha);
    // Mais uma para o cabeçalho.
    if (linhas.length > MAXIMO_DE_TRANSACOES + 1) {
      throw new ArquivoRecusado(
        `O arquivo passa de ${MAXIMO_DE_TRANSACOES.toLocaleString('pt-BR')} linhas. Exporte um período menor.`,
      );
    }
    linha = [];
    celula = '';
  };

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreAspas) {
      if (c !== '"') celula += c;
      else if (texto[i + 1] === '"') {
        celula += '"';
        i++;
      } else entreAspas = false;
    } else if (c === '"' && celula === '') entreAspas = true;
    else if (c === separador) {
      linha.push(celula);
      celula = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fecharLinha();
    } else celula += c;
  }
  if (celula || linha.length) fecharLinha();
  return linhas;
}

/**
 * Índices das colunas escolhidas pelo usuário: valor com sinal ou débito e crédito separados.
 * `inverter` vale para arquivo que traz a saída positiva, como a fatura de cartão de alguns bancos.
 */
export type MapeamentoDoCsv = { data: number; descricao: number } & (
  | { valor: number; inverter?: boolean }
  | { debito: number; credito: number }
);

function lerData(texto: string): string | null {
  const t = texto.trim();
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\sT]|$)/.exec(t);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[\sT]|$)/.exec(t);
  const data = br ? montarData(Number(br[3]), Number(br[2]), Number(br[1])) : iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
  return data && ehDataValida(data) ? data : null;
}

/** Débito sai e crédito entra, esteja o débito escrito com sinal ou sem. Célula vazia vale zero. */
function lerDebitoECredito(debito: string, credito: string): number | null {
  const d = debito.trim() ? lerValor(debito) : 0;
  const c = credito.trim() ? lerValor(credito) : 0;
  return d === null || c === null ? null : Math.abs(c) - Math.abs(d);
}

/** Linhas vazias são puladas. A primeira linha com conteúdo e sem data é tratada como cabeçalho. */
export function mapearCsv(linhas: string[][], mapa: MapeamentoDoCsv): Leitura {
  const transacoes: TransacaoImportada[] = [];
  const erros: ErroDeLeitura[] = [];
  let primeira = true;

  linhas.forEach((linha, i) => {
    if (linha.every((c) => !c.trim())) return;
    const podeSerCabecalho = primeira;
    primeira = false;
    const posicao = i + 1;
    const coluna = (indice: number) => linha[indice] ?? '';

    const data = lerData(coluna(mapa.data));
    if (!data) {
      if (!podeSerCabecalho) erros.push({ posicao, mensagem: 'Data ilegível. Use dd/mm/aaaa ou aaaa-mm-dd.' });
      return;
    }
    const lido = 'valor' in mapa ? lerValor(coluna(mapa.valor)) : lerDebitoECredito(coluna(mapa.debito), coluna(mapa.credito));
    const valor = lido !== null && 'inverter' in mapa && mapa.inverter ? -lido : lido;
    if (valor === null) erros.push({ posicao, mensagem: 'Valor ilegível.' });
    else if (valor === 0) erros.push({ posicao, mensagem: 'Valor zerado.' });
    else transacoes.push({ data, valor, descricao: limparDescricao(coluna(mapa.descricao)), idExterno: null });
  });

  return { transacoes, erros };
}
