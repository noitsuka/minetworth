import { formatarData, formatarMes, mesDaData } from '../datas';
import { formatarValorParaCampo } from '../dinheiro';

export interface LancamentoParaExportar {
  data: string;
  descricao: string;
  /** Centavos com sinal. */
  valor: number;
  tipo: 'receita' | 'despesa' | 'transferencia' | 'ajuste';
  conta: string;
  categoria: string | null;
  efetivado: boolean;
  /** Fatura (AAAA-MM-01) da compra no cartão. */
  fatura: string | null;
  observacoes: string | null;
}

const TIPOS = { receita: 'Receita', despesa: 'Despesa', transferencia: 'Transferência', ajuste: 'Ajuste' } as const;

/** Início de célula que o Excel e o LibreOffice leem como fórmula (OWASP, CSV Injection), inclusive em largura total. */
const INICIO_DE_FORMULA = /^[=+\-@\t\r\n＝＋－＠]/;

/**
 * Campo de texto sempre entre aspas, com aspas internas duplicadas, e com apóstrofo à frente
 * quando começaria uma fórmula. Data e valor não passam por aqui: são gerados pelo app, e um
 * apóstrofo antes de "-45,50" transformaria o número em texto e quebraria somas.
 */
function texto(conteudo: string | null): string {
  const seguro = conteudo && INICIO_DE_FORMULA.test(conteudo) ? `'${conteudo}` : (conteudo ?? '');
  return `"${seguro.replaceAll('"', '""')}"`;
}

/** No cartão, quem paga é a fatura: "Pago" numa compra de fatura aberta diria que o dinheiro já saiu. */
function situacao(l: LancamentoParaExportar): string {
  if (l.fatura) return `Fatura de ${formatarMes(mesDaData(l.fatura))}`;
  if (l.efetivado) return l.valor > 0 ? 'Recebido' : 'Pago';
  return l.valor > 0 ? 'A receber' : 'A pagar';
}

/** CSV para abrir no Excel em português: BOM UTF-8, ";" entre colunas, data dd/mm/aaaa e vírgula decimal. */
export function gerarCsvDeLancamentos(lancamentos: LancamentoParaExportar[]): string {
  const linhas = lancamentos.map((l) =>
    [
      formatarData(l.data),
      texto(l.descricao),
      formatarValorParaCampo(l.valor).replaceAll('.', ''),
      TIPOS[l.tipo],
      texto(l.conta),
      texto(l.categoria),
      situacao(l),
      texto(l.observacoes),
    ].join(';'),
  );
  return `﻿${['Data;Descrição;Valor;Tipo;Conta;Categoria;Situação;Observações', ...linhas].join('\r\n')}\r\n`;
}
