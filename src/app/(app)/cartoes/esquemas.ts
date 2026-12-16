import { z } from 'zod';
import type { CompraParceladaAntiga, SituacaoDoCartao } from '@/servidor/casos-de-uso/contas';
import { MAXIMO_DE_PARCELAS } from '@/servidor/casos-de-uso/lancamentos';
import { ErroDeNegocio } from '@/servidor/erros';
import { zTexto, zValor, zValorComSinal } from '@/servidor/validacao';

/*
 * Situação do cartão no cadastro, a mesma na página Novo cartão e nas boas-vindas. Fica fora das
 * ações para ser testada sem sessão.
 */

/** Compras parceladas antigas aceitas num envio. Mais do que isso entra depois, pela página do cartão. */
export const MAXIMO_DE_PARCELADAS = 10;

const CAMPOS_DA_PARCELADA = ['descricao', 'valor', 'parcela', 'total'] as const;

/** Como zDia: vazio pede o número, e não "use um número de 1 a 480". */
const zParcela = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.coerce
    .number('Informe o número.')
    .int(`Use um número de 1 a ${MAXIMO_DE_PARCELAS}.`)
    .min(1, `Use um número de 1 a ${MAXIMO_DE_PARCELAS}.`)
    .max(MAXIMO_DE_PARCELAS, `Use um número de 1 a ${MAXIMO_DE_PARCELAS}.`),
);

/** Vazio vale zero; negativo não existe numa fatura. */
const zValorOpcional = zValorComSinal.refine((v) => v >= 0, 'O valor não pode ser negativo.');

/** Os campos de uma compra parcelada antiga, com o prefixo da linha no formulário (`parcelada-3-`, por exemplo). */
function esquemaDaParcelada(prefixo: string) {
  return {
    [`${prefixo}descricao`]: zTexto(120),
    [`${prefixo}valor`]: zValor,
    [`${prefixo}parcela`]: zParcela,
    [`${prefixo}total`]: zParcela,
  };
}

function lerParcelada(entrada: Record<string, unknown>, prefixo: string): CompraParceladaAntiga {
  return {
    descricao: entrada[`${prefixo}descricao`] as string,
    valorDaParcela: entrada[`${prefixo}valor`] as number,
    parcela: entrada[`${prefixo}parcela`] as number,
    totalDeParcelas: entrada[`${prefixo}total`] as number,
  };
}

const parcelaNoTotal = (prefixo: string) => (e: Record<string, unknown>) => (e[`${prefixo}parcela`] as number) <= (e[`${prefixo}total`] as number);
const PARCELA_ALEM_DO_TOTAL = 'A parcela não pode passar do total.';

/**
 * Fatura fechada: "Já paguei" (padrão) não grava nada; "Paguei uma parte" e "Ainda não paguei" pedem o
 * que falta. Gastos desde o fechamento, opcionais. Linha de compra parcelada toda em branco é ignorada;
 * com algum campo, pede todos. As chaves do esquema são os nomes dos campos, para cada erro aparecer no lugar.
 */
export function lerSituacaoDoCartao(campos: Record<string, string>): SituacaoDoCartao {
  const linhas = [...new Set(Object.keys(campos).flatMap((chave) => /^parcelada-(\d{1,4})-/.exec(chave)?.[1] ?? []))]
    .map((i) => `parcelada-${i}-`)
    .filter((prefixo) => CAMPOS_DA_PARCELADA.some((campo) => campos[`${prefixo}${campo}`]?.trim()));
  if (linhas.length > MAXIMO_DE_PARCELADAS) {
    throw new ErroDeNegocio(`Informe até ${MAXIMO_DE_PARCELADAS} compras parceladas aqui. As outras entram depois, pela página do cartão.`);
  }
  const entrada = z
    .object({
      faturaFechada: z.enum(['paga', 'parte', 'aberta'], 'Escolha se a fatura já foi paga.').default('paga'),
      faltaPagar: zValorOpcional,
      gastosDaAtual: zValorOpcional,
      ...Object.fromEntries(linhas.flatMap((prefixo) => Object.entries(esquemaDaParcelada(prefixo)))),
    })
    .refine((e) => e.faturaFechada === 'paga' || e.faltaPagar > 0, {
      path: ['faltaPagar'],
      message: 'Informe quanto falta pagar, como 350,00.',
    })
    .superRefine((e, ctx) => {
      for (const prefixo of linhas) {
        if (!parcelaNoTotal(prefixo)(e)) ctx.addIssue({ code: 'custom', path: [`${prefixo}parcela`], message: PARCELA_ALEM_DO_TOTAL });
      }
    })
    .parse({ ...campos, faltaPagar: campos.faltaPagar ?? '', gastosDaAtual: campos.gastosDaAtual ?? '' });
  return {
    faltaPagarDaFechada: entrada.faturaFechada === 'paga' ? 0 : entrada.faltaPagar,
    gastosDaAtual: entrada.gastosDaAtual,
    parceladas: linhas.map((prefixo) => lerParcelada(entrada, prefixo)),
  };
}

/** Linhas que o cadastro grava, para o limite de gravações: os dois ajustes e cada parcela que falta. */
export function linhasDaSituacao(situacao: SituacaoDoCartao): number {
  return 2 + (situacao.parceladas ?? []).reduce((total, c) => total + c.totalDeParcelas - c.parcela + 1, 0);
}

/** Uma compra parcelada antiga num cartão já cadastrado, com os mesmos campos do cadastro, sem prefixo. */
export const esquemaDaCompraParceladaAntiga = z
  .object({ cartaoId: z.uuid('Registro inválido.'), ...esquemaDaParcelada('') })
  .refine(parcelaNoTotal(''), { path: ['parcela'], message: PARCELA_ALEM_DO_TOTAL })
  .transform((e) => ({ cartaoId: e.cartaoId, compra: lerParcelada(e, '') }));
