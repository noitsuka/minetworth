'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  criarCategoria,
  definirArquivamentoDaCategoria,
  editarCategoria,
  excluirCategoria,
} from '@/servidor/casos-de-uso/categorias';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { lerFormulario, zCor, zId, zTexto } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../../resultado';

const CAMINHO = '/configuracoes/categorias';

export async function criar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const c = z.object({ nome: zTexto(40), tipo: z.enum(['receita', 'despesa'], 'Escolha o tipo.'), cor: zCor }).parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => criarCategoria(escopo, c));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`${CAMINHO}?aviso=categoria-criada` as never);
}

export async function salvar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const c = z.object({ id: zId, nome: zTexto(40), cor: zCor }).parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => editarCategoria(escopo, c.id, { nome: c.nome, cor: c.cor }));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  // Sem redirecionar: na mesma rota a tela não remonta, e quem fecha a folha é o formulário.
  return { ok: true };
}

export async function alternarArquivamento(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  try {
    const { id, arquivada } = z.object({ id: zId, arquivada: z.enum(['sim', 'nao']) }).parse(lerFormulario(dados));
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => definirArquivamentoDaCategoria(escopo, id, arquivada === 'sim'));
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function excluir(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  try {
    const id = zId.parse(dados.get('id'));
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => excluirCategoria(escopo, id));
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect(`${CAMINHO}?aviso=categoria-excluida` as never);
}
