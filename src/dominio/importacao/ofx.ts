import { ehDataValida } from '../datas';
import { VALOR_MAXIMO } from '../dinheiro';
import {
  ArquivoRecusado,
  type ErroDeLeitura,
  type Leitura,
  MAXIMO_DE_TRANSACOES,
  TAMANHO_DO_ID_EXTERNO,
  type TransacaoImportada,
  lerTexto,
  limparDescricao,
} from './arquivo';

/*
 * Extrato OFX 1.x (SGML, elementos sem tag de fechamento) e 2.x (XML). Nenhum parser
 * genérico: só os blocos STMTTRN interessam, e ler tag por tag com expressões simples
 * funciona igual nos dois formatos e não resolve entidade nem DTD. Ver
 * docs/PESQUISA-DOMINIO.md, seção 6.
 */

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Texto do elemento até a próxima tag, com ou sem fechamento, espaços e quebras de linha. */
function campo(bloco: string, tag: string): string {
  const achado = new RegExp(`<\\s*${tag}\\s*>([^<]*)`, 'i').exec(bloco);
  return (achado?.[1] ?? '').replace(/&(amp|lt|gt|quot|apos);/gi, (_, nome: string) => ENTIDADES[nome.toLowerCase()]!).trim();
}

/** TRNAMT tem sinal à frente, ponto ou vírgula decimal e nenhum separador de milhar: "1.500" é R$ 1,50. */
function lerValorOfx(texto: string): number | null {
  const partes = /^([+-]?)(\d*)(?:[.,](\d*))?$/.exec(texto);
  if (!partes || !(partes[2] || partes[3])) return null;
  const fracao = (partes[3] ?? '').replace(/0+$/, '');
  if (fracao.length > 2) return null;
  const centavos = Number(partes[2] || '0') * 100 + Number(fracao.padEnd(2, '0'));
  if (centavos > VALOR_MAXIMO) return null;
  return partes[1] === '-' ? -centavos : centavos;
}

/** Só AAAAMMDD: data sem hora vale 00:00 GMT, e converter para −03 levaria a transação para o dia anterior. */
function lerDataOfx(texto: string): string | null {
  const partes = /^(\d{4})(\d{2})(\d{2})/.exec(texto);
  const data = partes ? `${partes[1]}-${partes[2]}-${partes[3]}` : null;
  return data && ehDataValida(data) ? data : null;
}

export function lerOfx(bytes: Uint8Array): Leitura {
  const texto = lerTexto(bytes);
  if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(texto)) {
    throw new ArquivoRecusado('O arquivo traz declarações que um extrato OFX não usa e não pode ser importado.');
  }
  if (!/<\s*OFX\s*>/i.test(texto)) throw new ArquivoRecusado('O arquivo não parece um extrato OFX.');

  const aberturas = [...texto.matchAll(/<\s*STMTTRN\s*>/gi)];
  if (aberturas.length > MAXIMO_DE_TRANSACOES) {
    throw new ArquivoRecusado(
      `O arquivo passa de ${MAXIMO_DE_TRANSACOES.toLocaleString('pt-BR')} transações. Exporte um período menor.`,
    );
  }

  const transacoes: TransacaoImportada[] = [];
  const erros: ErroDeLeitura[] = [];
  aberturas.forEach((abertura, i) => {
    const posicao = i + 1;
    const bloco =
      texto
        .slice(abertura.index + abertura[0].length, aberturas[i + 1]?.index ?? texto.length)
        .split(/<\/\s*(?:STMTTRN|BANKTRANLIST)\s*>/i)[0] ?? '';
    const valor = lerValorOfx(campo(bloco, 'TRNAMT'));
    const data = lerDataOfx(campo(bloco, 'DTPOSTED'));
    const fitid = campo(bloco, 'FITID');

    if (valor === null) erros.push({ posicao, mensagem: 'Valor ilegível.' });
    else if (valor === 0) erros.push({ posicao, mensagem: 'Valor zerado.' });
    else if (!data) erros.push({ posicao, mensagem: 'Data ilegível.' });
    else if (fitid.length > TAMANHO_DO_ID_EXTERNO) erros.push({ posicao, mensagem: 'Identificador (FITID) longo demais.' });
    else {
      const descricao = limparDescricao(campo(bloco, 'MEMO') || campo(bloco, 'NAME'));
      transacoes.push({ data, valor, descricao, idExterno: fitid || null });
    }
  });

  // Há bancos que repetem o FITID em transações diferentes; sem ele, a duplicidade é medida por data, valor e descrição.
  const vezes = new Map<string, number>();
  for (const { idExterno } of transacoes) if (idExterno) vezes.set(idExterno, (vezes.get(idExterno) ?? 0) + 1);
  for (const t of transacoes) if (t.idExterno && (vezes.get(t.idExterno) ?? 0) > 1) t.idExterno = null;

  return { transacoes, erros };
}
