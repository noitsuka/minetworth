'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as dividas from '@/servidor/casos-de-uso/dividas';
import * as metas from '@/servidor/casos-de-uso/metas';
import * as orcamentos from '@/servidor/casos-de-uso/orcamentos';
import { limitarEscritas } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { lerFormulario, zId } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../resultado';
import {
  esquemaDaDivida,
  esquemaDaMeta,
  esquemaDaQuitacao,
  esquemaDaRemocaoDoOrcamento,
  esquemaDaSituacao,
  esquemaDoMovimento,
  esquemaDoOrcamento,
  esquemaDoPagamento,
  esquemaDoSaldo,
} from './esquemas';

/*
 * Todas as ações devolvem o erro ao próprio formulário ou diálogo; no sucesso, todas
 * redirecionam com um aviso. A revalidação é do app inteiro: metas mudam o livre para
 * gastar do painel, e dívidas criam e apagam lançamentos. Toda gravação passa antes pelo
 * limite por usuário, fora da transação.
 */

/** `linhas`: quantos lançamentos a ação pode gravar de uma vez (as parcelas do cronograma de uma dívida). */
async function limitar(linhas = 1): Promise<{ hoje: string }> {
  const contexto = await obterContexto();
  await limitarEscritas(contexto.usuarioId, 1, linhas);
  return contexto;
}

// Orçamentos

export async function salvarOrcamento(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let mes: string;
  try {
    await limitar();
    const entrada = esquemaDoOrcamento.parse(campos);
    mes = entrada.mes;
    await noEscopoDoUsuario((escopo) => orcamentos.definirOrcamento(escopo, entrada));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(`/planejamento?mes=${mes}&aviso=orcamento-salvo`);
}

export async function removerOrcamento(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  let mes: string;
  try {
    const entrada = esquemaDaRemocaoDoOrcamento.parse(lerFormulario(dados));
    mes = entrada.mes;
    await limitar();
    await noEscopoDoUsuario((escopo) => orcamentos.removerOrcamento(escopo, entrada.categoriaId, entrada.mes));
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect(`/planejamento?mes=${mes}&aviso=orcamento-excluido`);
}

// Metas

export async function salvarMeta(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  let editada = false;
  try {
    // A meta e o valor já guardado: até duas linhas.
    const { hoje } = await limitar(2);
    const { id, dataAlvo, contaId, jaGuardado, ...resto } = esquemaDaMeta(hoje).parse(campos);
    const meta = { ...resto, dataAlvo: dataAlvo ?? null, contaId: contaId ?? null };
    editada = Boolean(id);
    await noEscopoDoUsuario(async (escopo) => {
      if (id) return metas.editarMeta(escopo, id, meta);
      const metaId = await metas.criarMeta(escopo, meta);
      // Dinheiro que já estava separado: um aporte de hoje na meta, sem lançamento em conta nenhuma.
      if (jaGuardado) await metas.registrarMovimentoDeMeta(escopo, metaId, { valor: jaGuardado, data: escopo.hoje, observacao: 'Já guardado ao criar a meta' });
    });
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect(editada ? '/planejamento/metas?aviso=meta-salva' : '/planejamento/metas?aviso=meta-criada');
}

export async function movimentarMeta(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const { hoje } = await limitar();
    const { metaId, tipo, valor, data, observacao } = esquemaDoMovimento(hoje).parse(campos);
    await noEscopoDoUsuario((escopo) =>
      metas.registrarMovimentoDeMeta(escopo, metaId, { valor: tipo === 'retirada' ? -valor : valor, data, observacao }),
    );
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect('/planejamento/metas?aviso=aporte-registrado');
}

/** Concluir, arquivar e reativar. Só metas ativas contam como dinheiro reservado. */
export async function alterarSituacaoDaMeta(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  try {
    const { metaId, situacao } = esquemaDaSituacao.parse(lerFormulario(dados));
    await limitar();
    const alterar = { ativa: metas.reativarMeta, concluida: metas.concluirMeta, arquivada: metas.arquivarMeta }[situacao];
    await noEscopoDoUsuario((escopo) => alterar(escopo, metaId));
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect('/planejamento/metas?aviso=meta-salva');
}

export async function excluirMeta(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  try {
    const metaId = zId.parse(dados.get('metaId'));
    await limitar();
    await noEscopoDoUsuario((escopo) => metas.excluirMeta(escopo, metaId));
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect('/planejamento/metas?aviso=meta-excluida');
}

// Dívidas

export async function criarDivida(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const divida = esquemaDaDivida.parse(campos);
    // O cronograma grava uma linha por parcela, até 480, e o teto do dia conta cada uma.
    await limitar(divida.cronograma?.quantidade ?? 1);
    await noEscopoDoUsuario((escopo) => dividas.criarDivida(escopo, divida));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect('/planejamento/dividas?aviso=divida-criada');
}

export async function informarSaldo(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const { hoje } = await limitar();
    const { dividaId, ...saldo } = esquemaDoSaldo(hoje).parse(campos);
    await noEscopoDoUsuario((escopo) => dividas.informarSaldoDevedor(escopo, dividaId, saldo));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect('/planejamento/dividas?aviso=divida-salva');
}

export async function registrarPagamento(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const { hoje } = await limitar();
    const { dividaId, ...pagamento } = esquemaDoPagamento(hoje).parse(campos);
    await noEscopoDoUsuario((escopo) => dividas.registrarPagamentoDeDivida(escopo, dividaId, pagamento));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect('/planejamento/dividas?aviso=divida-salva');
}

export async function quitarDivida(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const { hoje } = await limitar();
    const { dividaId, data, valorFinal, contaId } = esquemaDaQuitacao(hoje).parse(campos);
    await noEscopoDoUsuario((escopo) =>
      dividas.quitarDivida(escopo, dividaId, { data, valorFinal: valorFinal ?? null, contaId: contaId ?? null }),
    );
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  redirect('/planejamento/dividas?aviso=divida-quitada');
}

export async function excluirDivida(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  try {
    const dividaId = zId.parse(dados.get('dividaId'));
    await limitar();
    await noEscopoDoUsuario((escopo) => dividas.excluirDivida(escopo, dividaId));
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/', 'layout');
  redirect('/planejamento/dividas?aviso=divida-excluida');
}
