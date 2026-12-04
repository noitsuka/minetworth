'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { MAXIMO_DE_TRANSACOES, type TransacaoImportada } from '@/dominio/importacao/arquivo';
import { confirmarImportacao, desfazerImportacao, prepararImportacao, type TransacaoNaPrevia } from '@/servidor/casos-de-uso/dados';
import { ErroDeNegocio } from '@/servidor/erros';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { zId } from '@/servidor/validacao';
import { falha } from '../../resultado';

export type Resposta<T> = ({ ok: true } & T) | { ok: false; erro: string };

/**
 * Abaixo do limite de 1 MB que o Next aplica ao corpo de uma Server Action, para quem
 * mandar um extrato grande ler esta mensagem e não um erro genérico. Cinco mil transações
 * comuns ocupam cerca de 650 mil caracteres.
 */
const LIMITE_DO_JSON = 900_000;

const zTransacoes = z
  .array(z.object({ data: z.string(), valor: z.number(), descricao: z.string(), idExterno: z.string().nullable() }))
  .min(1)
  .max(MAXIMO_DE_TRANSACOES);

/** As transações foram lidas no navegador: aqui são só dados a conferir, e o caso de uso confere de novo. */
function lerTransacoes(json: unknown): TransacaoImportada[] {
  if (typeof json !== 'string' || json.length > LIMITE_DO_JSON) {
    throw new ErroDeNegocio('O extrato é grande demais para importar de uma vez. Exporte um período menor.');
  }
  return zTransacoes.parse(JSON.parse(json));
}

function emResposta(erro: unknown): { ok: false; erro: string } {
  const estado = falha(erro);
  return { ok: false, erro: (estado && !estado.ok && estado.erro) || 'Os dados do extrato chegaram incompletos. Leia o arquivo de novo.' };
}

export async function prepararPrevia(contaId: string, json: string): Promise<Resposta<{ previa: TransacaoNaPrevia[] }>> {
  try {
    const transacoes = lerTransacoes(json);
    const id = zId.parse(contaId);
    return { ok: true, previa: await noEscopoDoUsuario((escopo) => prepararImportacao(escopo, { contaId: id, transacoes })) };
  } catch (erro) {
    return emResposta(erro);
  }
}

const zCategoria = z.union([zId, z.literal('')]);

export async function importar(dados: {
  contaId: string;
  json: string;
  categoriaDeDespesaId: string;
  categoriaDeReceitaId: string;
}): Promise<Resposta<{ loteId: string; importadas: number; efetivadas: number }>> {
  let resultado: { loteId: string; importadas: number; efetivadas: number };
  try {
    const transacoes = lerTransacoes(dados.json);
    const campos = z.object({ contaId: zId, categoriaDeDespesaId: zCategoria, categoriaDeReceitaId: zCategoria }).parse(dados);
    // O teto conta gravações: cada 500 linhas pesam como um lançamento digitado.
    const { usuarioId } = await obterContexto();
    await limitarEscritas(usuarioId, Math.ceil(transacoes.length / 500));
    resultado = await noEscopoDoUsuario((escopo) => confirmarImportacao(escopo, { ...campos, transacoes }));
  } catch (erro) {
    return emResposta(erro);
  }
  revalidatePath('/', 'layout');
  return { ok: true, ...resultado };
}

export async function desfazer(loteId: string): Promise<Resposta<{ removidos: number }>> {
  let removidos: number;
  try {
    const id = zId.parse(loteId);
    await limitarEscritas((await obterContexto()).usuarioId);
    removidos = await noEscopoDoUsuario((escopo) => desfazerImportacao(escopo, id));
  } catch (erro) {
    return emResposta(erro);
  }
  revalidatePath('/', 'layout');
  return { ok: true, removidos };
}
