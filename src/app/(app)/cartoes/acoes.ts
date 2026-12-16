'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  cancelarParcelasFuturas,
  corrigirFatura,
  devolverCredito,
  levarSaldoParaProximaFatura,
  pagarFatura,
  registrarCompraParceladaAntiga,
} from '@/servidor/casos-de-uso/cartoes';
import { criarCartao, editarConta } from '@/servidor/casos-de-uso/contas';
import { estornarLancamento } from '@/servidor/casos-de-uso/lancamentos';
import { ErroDeNegocio } from '@/servidor/erros';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { lerFormulario, zCor, zData, zId, zTexto, zValor, zValorComSinal } from '@/servidor/validacao';
import type { CodigoDeAviso } from '../aviso-da-acao';
import { type EstadoDoFormulario, falha } from '../resultado';
import { esquemaDaCompraParceladaAntiga, lerSituacaoDoCartao, linhasDaSituacao } from './esquemas';

const zDia = z.coerce.number('Informe o dia.').int('Use um dia de 1 a 31.').min(1, 'Use um dia de 1 a 31.').max(31, 'Use um dia de 1 a 31.');

const zFatura = zData.refine((data) => data.endsWith('-01'), 'Fatura inválida.');

const zCartao = z.object({
  id: zId.optional(),
  nome: zTexto(40),
  cor: zCor,
  limite: zValor,
  diaFechamento: zDia,
  diaVencimento: zDia,
});

const paraAFatura = (cartaoId: string, fatura: string, aviso: CodigoDeAviso) => `/cartoes/${cartaoId}?fatura=${fatura}&aviso=${aviso}`;

/** Cria o cartão (sem id) ou salva a edição (com id). */
export async function salvarCartao(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let id: string;
  try {
    const { id: existente, nome, cor, limite, diaFechamento, diaVencimento } = zCartao.parse(campos);
    // A situação da fatura só existe no cadastro.
    const situacao = existente ? {} : lerSituacaoDoCartao(campos);
    await limitarEscritas((await obterContexto()).usuarioId, 1, linhasDaSituacao(situacao));
    id = await noEscopoDoUsuario(async (escopo) => {
      if (!existente) return criarCartao(escopo, { nome, cor, limite, diaFechamento, diaVencimento, ...situacao });
      await editarConta(escopo, existente, { nome, cor, cartao: { limite, diaFechamento, diaVencimento } });
      return existente;
    });
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`/cartoes/${id}?aviso=${campos.id ? 'cartao-salvo' : 'cartao-criado'}` as never);
}

export async function pagar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let destino: string;
  try {
    const pagamento = z
      .object({ cartaoId: zId, fatura: zFatura, contaId: z.uuid('Escolha a conta de onde sai o pagamento.'), valor: zValor, data: zData })
      .parse(campos);
    // Pagamento, devolução e saldo levado gravam duas linhas cada: as duas pernas ou os dois ajustes.
    await limitarEscritas((await obterContexto()).usuarioId, 1, 2);
    await noEscopoDoUsuario((escopo) => pagarFatura(escopo, pagamento));
    destino = paraAFatura(pagamento.cartaoId, pagamento.fatura, 'fatura-paga');
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(destino as never);
}

/** O banco devolveu para uma conta o crédito que sobrou no cartão. */
export async function devolver(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let cartaoId: string;
  try {
    const devolucao = z
      .object({ cartaoId: zId, contaId: z.uuid('Escolha a conta que recebe o crédito.'), valor: zValor, data: zData })
      .parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId, 1, 2);
    await noEscopoDoUsuario((escopo) => devolverCredito(escopo, devolucao));
    cartaoId = devolucao.cartaoId;
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`/cartoes/${cartaoId}?aviso=credito-devolvido` as never);
}

export async function levarSaldo(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let destino: string;
  try {
    const { cartaoId, fatura } = z.object({ cartaoId: zId, fatura: zFatura }).parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId, 1, 2);
    await noEscopoDoUsuario((escopo) => levarSaldoParaProximaFatura(escopo, cartaoId, fatura));
    destino = paraAFatura(cartaoId, fatura, 'saldo-levado');
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(destino as never);
}

/** Estorno total ou parcial de uma compra. O crédito vai para a fatura aberta na data do estorno. */
export async function estornarCompra(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let destino: string;
  try {
    const estorno = z.object({ id: zId, cartaoId: zId, fatura: zFatura, valor: zValor, data: zData }).parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => estornarLancamento(escopo, estorno.id, { valor: estorno.valor, data: estorno.data, fatura: null }));
    destino = paraAFatura(estorno.cartaoId, estorno.fatura, 'estorno-registrado');
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(destino as never);
}

export async function cancelarParcelas(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let destino: string;
  try {
    const { parcelamentoId, cartaoId, fatura } = z.object({ parcelamentoId: zId, cartaoId: zId, fatura: zFatura }).parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId);
    const canceladas = await noEscopoDoUsuario((escopo) => cancelarParcelasFuturas(escopo, parcelamentoId));
    if (canceladas === 0) {
      throw new ErroDeNegocio('Esta compra não tem parcelas na fatura aberta nem nas seguintes. Para as que já fecharam, use Estornar.');
    }
    destino = paraAFatura(cartaoId, fatura, 'parcelas-canceladas');
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(destino as never);
}

/** Compra parcelada de antes do app num cartão já cadastrado. */
export async function adicionarParceladaAntiga(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let cartaoId: string;
  try {
    const entrada = esquemaDaCompraParceladaAntiga.parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId, 1, entrada.compra.totalDeParcelas - entrada.compra.parcela + 1);
    await noEscopoDoUsuario((escopo) => registrarCompraParceladaAntiga(escopo, entrada.cartaoId, entrada.compra));
    cartaoId = entrada.cartaoId;
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`/cartoes/${cartaoId}?aviso=parcelas-registradas` as never);
}

/** O que falta pagar numa fatura, com o valor do banco. A diferença entra como ajuste. */
export async function corrigir(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let destino: string;
  try {
    const correcao = z
      .object({ cartaoId: zId, fatura: zFatura, faltaPagar: zValorComSinal.refine((v) => v >= 0, 'O valor não pode ser negativo.') })
      .parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => corrigirFatura(escopo, correcao));
    destino = paraAFatura(correcao.cartaoId, correcao.fatura, 'fatura-corrigida');
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(destino as never);
}
