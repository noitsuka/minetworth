'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { TIPOS_DE_CONTA } from '@/dominio/contas';
import { criarConta, definirArquivamento, editarConta, excluirConta, obterConta } from '@/servidor/casos-de-uso/contas';
import { ajustarSaldo } from '@/servidor/casos-de-uso/lancamentos';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { lerFormulario, zCor, zId, zMarcado, zTextoOpcional, zValorComSinal, zValorComSinalInformado } from '@/servidor/validacao';
import { nomeDaConta } from '../../boas-vindas/regras';
import { type EstadoDoFormulario, falha } from '../resultado';

const zConta = z
  .object({
    id: zId.optional(),
    nome: zTextoOpcional(40),
    tipo: z.enum(TIPOS_DE_CONTA).exclude(['cartao_credito'], 'Escolha o tipo da conta.'),
    cor: zCor,
    // Só no cadastro: depois, o saldo muda pelos lançamentos ou pelo ajuste.
    saldo: zValorComSinal.optional(),
  })
  // Sem nome, só no cadastro, que usa o do tipo. Na edição, apagar o nome sem querer renomearia a conta calado.
  .refine((c) => !c.id || c.nome !== null, { path: ['nome'], message: 'Informe o nome da conta.' });

/** Cria a conta (sem id) ou salva a edição (com id). */
export async function salvarConta(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let id: string;
  try {
    const { id: existente, saldo, nome, ...resto } = zConta.parse(campos);
    const conta = { ...resto, nome: nomeDaConta(nome, resto.tipo) };
    await limitarEscritas((await obterContexto()).usuarioId);
    id = await noEscopoDoUsuario(async (escopo) => {
      if (!existente) return criarConta(escopo, { ...conta, saldoInicial: saldo ?? 0 });
      await editarConta(escopo, existente, conta);
      return existente;
    });
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`/contas/${id}?aviso=${campos.id ? 'conta-salva' : 'conta-criada'}` as never);
}

export async function ajustarSaldoDaConta(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let id: string;
  try {
    const entrada = z.object({ id: zId, saldo: zValorComSinalInformado }).parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => ajustarSaldo(escopo, entrada.id, entrada.saldo));
    id = entrada.id;
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`/contas/${id}?aviso=saldo-ajustado` as never);
}

/** Arquiva ou reativa uma conta ou um cartão. Arquivar com dívida, saldo ou pendências, o caso de uso recusa e explica. */
export async function arquivar(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  let id: string;
  let arquivada: boolean;
  let ehCartao: boolean;
  try {
    ({ id, arquivada } = z.object({ id: zId, arquivada: zMarcado }).parse(lerFormulario(dados)));
    await limitarEscritas((await obterContexto()).usuarioId);
    ehCartao = await noEscopoDoUsuario(async (escopo) => {
      const { cartao } = await obterConta(escopo, id);
      await definirArquivamento(escopo, id, arquivada);
      return cartao !== null;
    });
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  if (arquivada) redirect(ehCartao ? '/contas?aviso=cartao-arquivado' : '/contas?aviso=conta-arquivada');
  redirect((ehCartao ? `/cartoes/${id}?aviso=cartao-reativado` : `/contas/${id}?aviso=conta-reativada`) as never);
}

/** Exclui uma conta ou um cartão. Com transferências, o caso de uso recusa e explica por quê. */
export async function excluir(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  let ehCartao: boolean;
  try {
    const id = zId.parse(dados.get('id'));
    await limitarEscritas((await obterContexto()).usuarioId);
    ehCartao = await noEscopoDoUsuario(async (escopo) => {
      const { cartao } = await obterConta(escopo, id);
      await excluirConta(escopo, id);
      return cartao !== null;
    });
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect(ehCartao ? '/contas?aviso=cartao-excluido' : '/contas?aviso=conta-excluida');
}
