'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { TIPOS_DE_CONTA } from '@/dominio/contas';
import { criarConta, definirArquivamento, editarConta, excluirConta, obterConta } from '@/servidor/casos-de-uso/contas';
import { ajustarSaldo } from '@/servidor/casos-de-uso/lancamentos';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import { lerFormulario, zCor, zId, zMarcado, zTexto, zValorComSinal } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../resultado';

const zConta = z.object({
  id: zId.optional(),
  nome: zTexto(40),
  tipo: z.enum(TIPOS_DE_CONTA).exclude(['cartao_credito'], 'Escolha o tipo da conta.'),
  cor: zCor,
  // Só no cadastro: depois, o saldo muda pelos lançamentos ou pelo ajuste.
  saldo: zValorComSinal.optional(),
});

/** Cria a conta (sem id) ou salva a edição (com id). */
export async function salvarConta(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let id: string;
  try {
    const { id: existente, saldo, ...conta } = zConta.parse(campos);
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
    const entrada = z.object({ id: zId, saldo: zValorComSinal }).parse(campos);
    await noEscopoDoUsuario((escopo) => ajustarSaldo(escopo, entrada.id, entrada.saldo));
    id = entrada.id;
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`/contas/${id}?aviso=saldo-ajustado` as never);
}

/** Arquiva ou reativa uma conta ou um cartão. */
export async function arquivar(dados: FormData): Promise<void> {
  const { id, arquivada } = z.object({ id: zId, arquivada: zMarcado }).parse(lerFormulario(dados));
  const ehCartao = await noEscopoDoUsuario(async (escopo) => {
    const { cartao } = await obterConta(escopo, id);
    await definirArquivamento(escopo, id, arquivada);
    return cartao !== null;
  });
  revalidatePath('/', 'layout');
  if (arquivada) redirect(ehCartao ? '/contas?aviso=cartao-arquivado' : '/contas?aviso=conta-arquivada');
  redirect((ehCartao ? `/cartoes/${id}?aviso=cartao-reativado` : `/contas/${id}?aviso=conta-reativada`) as never);
}

/** Exclui uma conta ou um cartão. Com transferências, o caso de uso recusa e explica por quê. */
export async function excluir(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  let ehCartao: boolean;
  try {
    const id = zId.parse(dados.get('id'));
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
