'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { MAXIMO_DE_TRANSACOES, type TransacaoImportada } from '@/dominio/importacao/arquivo';
import {
  bytesDaConferencia,
  confirmarImportacao,
  desfazerImportacao,
  prepararImportacao,
  type TransacaoNaPrevia,
} from '@/servidor/casos-de-uso/dados';
import { ErroDeNegocio } from '@/servidor/erros';
import { LEITURAS_DO_APP_ESGOTADAS, limitarBytesLidos, limitarEscritas, limitarLeitura } from '@/servidor/limite-de-taxa';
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

/** A conferência e a importação leem os lançamentos da conta no período do arquivo: quantos bytes, para o teto do app contar antes. */
const medirLidos = (contaId: string, transacoes: TransacaoImportada[]) =>
  noEscopoDoUsuario((escopo) => bytesDaConferencia(escopo, { contaId, transacoes }));

function emResposta(erro: unknown): { ok: false; erro: string } {
  const estado = falha(erro);
  return { ok: false, erro: (estado && !estado.ok && estado.erro) || 'Os dados do extrato chegaram incompletos. Leia o arquivo de novo.' };
}

export async function prepararPrevia(contaId: string, json: string): Promise<Resposta<{ previa: TransacaoNaPrevia[] }>> {
  try {
    const transacoes = lerTransacoes(json);
    const id = zId.parse(contaId);
    // 30 arquivos por pessoa por dia, e o teto de bytes lidos do app.
    const recusa = await limitarLeitura('previa', (await obterContexto()).usuarioId, 30, () => medirLidos(id, transacoes));
    if (recusa === 'usuario') throw new ErroDeNegocio('Você já conferiu 30 arquivos hoje. Tente de novo depois da meia-noite, no horário de Brasília.');
    if (recusa === 'app') throw new ErroDeNegocio(LEITURAS_DO_APP_ESGOTADAS);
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
    // Por minuto, cada 500 linhas pesam como um lançamento digitado; no teto do dia, cada linha conta.
    const { usuarioId } = await obterContexto();
    const devolverLinhas = await limitarEscritas(usuarioId, Math.ceil(transacoes.length / 500), transacoes.length);
    // A importação lê o mesmo que a conferência: sem este teto, um arquivo de duas linhas com datas distantes lia a
    // conta inteira a cada 2 linhas gravadas.
    const gravar = async () => {
      if (!(await limitarBytesLidos(await medirLidos(campos.contaId, transacoes)))) throw new ErroDeNegocio(LEITURAS_DO_APP_ESGOTADAS);
      return noEscopoDoUsuario((escopo) => confirmarImportacao(escopo, { ...campos, transacoes }));
    };
    resultado = await gravar().catch(async (erro: unknown) => {
      // A transação voltou atrás e nada foi gravado: o extrato recusado não gasta as linhas do dia.
      await devolverLinhas();
      throw erro;
    });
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
