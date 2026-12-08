'use server';

import type { Route } from 'next';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { FORMAS_DE_PAGAMENTO } from '@/dominio/contas';
import { LISTA_DE_FREQUENCIAS } from '@/dominio/recorrencia';
import type { Escopo } from '@/servidor/banco/transacao';
import {
  criarRecorrencia,
  editarRecorrencia,
  encerrarRecorrencia,
  excluirRecorrencia,
  ocorrenciasNoHorizonte,
  pausarRecorrencia,
  retomarRecorrencia,
} from '@/servidor/casos-de-uso/recorrencias';
import { ErroDeNegocio } from '@/servidor/erros';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { lerFormulario, zData, zId, zMarcado, zTexto, zTextoOpcional, zValor } from '@/servidor/validacao';
import { salvarGrade } from '../../boas-vindas/grade';
import { GRADE_DO_APP } from '../../boas-vindas/sugestoes';
import { type EstadoDoFormulario, falha } from '../resultado';

/** Campo que o formulário manda vazio quando não se aplica (forma de pagamento no cartão, data final). */
const opcional = <T extends z.ZodType>(esquema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), esquema.optional()).transform((v) => v ?? null);

const zContaFixa = z.object({
  tipo: z.enum(['despesa', 'receita'], 'Escolha entre despesa e receita.'),
  descricao: zTexto(120),
  valor: zValor,
  contaId: z.uuid('Escolha a conta ou o cartão.'),
  categoriaId: z.uuid('Escolha uma categoria.'),
  formaDePagamento: opcional(z.enum(FORMAS_DE_PAGAMENTO, 'Escolha uma forma de pagamento da lista.')),
  frequencia: z.enum(LISTA_DE_FREQUENCIAS, 'Escolha com que frequência ela se repete.'),
  inicio: zData,
  fim: opcional(zData),
  observacoes: zTextoOpcional(500),
});

export async function criarContaFixa(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const { jaPaguei, ...serie } = zContaFixa.extend({ jaPaguei: zMarcado }).parse(campos);
    // A série nova grava os vencimentos até o horizonte de uma vez, e o teto do dia conta cada um.
    await limitarEscritas((await obterContexto()).usuarioId, 1, ocorrenciasNoHorizonte(serie.frequencia));
    await noEscopoDoUsuario((escopo) => criarRecorrencia(escopo, { ...serie, primeiraJaEfetivada: jaPaguei }));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect('/contas-fixas?aviso=serie-criada');
}

/** "Adicionar várias": a grade das boas-vindas, com o salário. */
export async function adicionarVarias(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let quantas = 0;
  try {
    // Até uma série mensal por linha da grade.
    await limitarEscritas((await obterContexto()).usuarioId, 1, GRADE_DO_APP.length * ocorrenciasNoHorizonte('mensal'));
    const { preenchidas, criadas } = await salvarGrade(campos, GRADE_DO_APP);
    if (preenchidas === 0) throw new ErroDeNegocio('Preencha o valor de pelo menos uma conta.');
    if (criadas === 0) {
      throw new ErroDeNegocio(`${preenchidas === 1 ? 'Essa conta fixa já existe' : 'Essas contas fixas já existem'}, com o mesmo valor, dia e conta.`);
    }
    quantas = criadas;
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`/contas-fixas?aviso=${quantas === 1 ? 'serie-criada' : 'contas-fixas-criadas'}`);
}

export async function salvarContaFixa(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const { id, ...serie } = zContaFixa.extend({ id: zId }).parse(campos);
    // Mudar a frequência ou a data recria os vencimentos pendentes: uma série anual que vira semanal grava 55 linhas novas.
    await limitarEscritas((await obterContexto()).usuarioId, 1, ocorrenciasNoHorizonte(serie.frequencia));
    await noEscopoDoUsuario((escopo) => editarRecorrencia(escopo, id, serie));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect('/contas-fixas?aviso=serie-salva');
}

/** Ações de um botão só: o formulário manda o id, e o caso de uso confere que a série é do usuário da sessão. */
async function aplicar(dados: FormData, operacao: (escopo: Escopo, id: string) => Promise<void>, destino: Route): Promise<EstadoDoFormulario> {
  try {
    await limitarEscritas((await obterContexto()).usuarioId);
    const id = zId.parse(dados.get('id'));
    await noEscopoDoUsuario((escopo) => operacao(escopo, id));
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect(destino);
}

export async function pausarContaFixa(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  return aplicar(dados, pausarRecorrencia, '/contas-fixas?aviso=serie-pausada');
}

export async function retomarContaFixa(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  return aplicar(dados, retomarRecorrencia, '/contas-fixas?aviso=serie-retomada');
}

export async function excluirContaFixa(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  return aplicar(dados, excluirRecorrencia, '/contas-fixas?aviso=serie-excluida');
}

export async function encerrarContaFixa(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let encerrada: boolean;
  try {
    await limitarEscritas((await obterContexto()).usuarioId);
    const { id, fim } = z.object({ id: zId, fim: zData }).parse(campos);
    encerrada = await noEscopoDoUsuario(async (escopo) => {
      await encerrarRecorrencia(escopo, id, fim);
      return fim < escopo.hoje;
    });
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  // Com data final de hoje em diante, a série não muda de situação até lá (ativa ou pausada).
  redirect(`/contas-fixas?aviso=${encerrada ? 'serie-encerrada' : 'serie-com-data-final'}`);
}
