'use server';

import { APIError } from 'better-auth/api';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { encode } from 'uqr';
import { z } from 'zod';
import { MOEDAS } from '@/dominio/dinheiro';
import {
  ativacaoDoDoisFatoresNoPrazo,
  autenticacao,
  encerrarAtivacaoDoDoisFatores,
  registrarAtivacaoDoDoisFatores,
  rotularUriDoAutenticador,
} from '@/servidor/autenticacao';
import { atualizarPreferencias } from '@/servidor/casos-de-uso/preferencias';
import {
  consumir,
  consumirTentativa,
  DIA,
  ipDaRequisicao,
  type Limite,
  limitarEscritas,
  ORCAMENTO_ESGOTADO,
  orcamentoDeHashes,
  reconhecerNavegador,
} from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { tokenDaSessao } from '@/servidor/sessoes-abertas';
import { errosPorCampo, lerFormulario, zCodigoDoAutenticador, zTexto } from '@/servidor/validacao';
import { type EstadoDoFormulario, falha } from '../resultado';
import { IDS_DOS_FUSOS } from './fusos';
import { registrarFalha } from '@/servidor/registro';

const zSenhaNova = z.string().min(10, 'Use pelo menos 10 caracteres.').max(128, 'Use no máximo 128 caracteres.');
const MUITAS_TENTATIVAS = 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
const MUITAS_CONFIRMACOES = 'Muitas confirmações de senha hoje. Tente de novo amanhã.';

function mensagemDaAutenticacao(erro: unknown): string | null {
  if (!(erro instanceof APIError)) return null;
  const codigo = (erro.body as { code?: string } | undefined)?.code;
  if (codigo === 'INVALID_PASSWORD' || codigo === 'INVALID_EMAIL_OR_PASSWORD') return 'Senha atual incorreta.';
  if (codigo === 'PASSWORD_COMPROMISED') return 'Essa senha já apareceu em vazamentos de dados públicos. Escolha outra.';
  if (codigo === 'SESSION_EXPIRED' || codigo === 'SESSION_NOT_FRESH') return 'Por segurança, saia e entre de novo antes de fazer isso.';
  if (codigo === 'INVALID_CODE' || codigo === 'INVALID_TWO_FACTOR_CODE') return 'Código incorreto ou expirado.';
  return null;
}

/**
 * Senha conferida contra força bruta: 5 por usuário e 20 por IP a cada 15 minutos, por ação. E, somando as
 * ações, os hashes do dia: 20 por usuário, 40 por IP e o orçamento do app até a parte de quem já provou algo
 * além do nome (a sessão aberta); aqui não há verificação contra robôs, e o último terço fica para quem a resolve.
 * `hashes` é quantos scrypt a ação faz. Devolve a mensagem da recusa, ou null.
 */
async function limitarSenha(chave: string, hashes: number): Promise<string | null> {
  const { usuarioId } = await obterContexto();
  const ip = await ipDaRequisicao();
  if (!(await consumirTentativa(`${chave}:usuario:${usuarioId}`, 5, 15 * 60)) || !(await consumirTentativa(`${chave}:ip:${ip}`, 20, 15 * 60))) {
    return MUITAS_TENTATIVAS;
  }
  if (hashes === 0) return null;
  const doDia: Limite[] = [[`senha:usuario-dia:${usuarioId}`, 20, DIA], [`senha:ip-dia:${ip}`, 40, DIA], orcamentoDeHashes({ desafio: false, prova: true })];
  for (const [i, limite] of doDia.entries()) {
    if (await consumir(limite, hashes)) continue;
    for (const consumido of doDia.slice(0, i + 1)) await consumir(consumido, -hashes);
    return limite === doDia[2] ? ORCAMENTO_ESGOTADO : MUITAS_CONFIRMACOES;
  }
  return null;
}

export async function salvarPerfil(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const { nome } = z.object({ nome: zTexto(60) }).parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId);
    await autenticacao().api.updateUser({ body: { name: nome }, headers: await headers() });
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  return { ok: true, mensagem: 'Nome atualizado.' };
}


export async function salvarPreferencias(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const campos = lerFormulario(dados);
  try {
    const p = z.object({ moeda: z.enum(MOEDAS, 'Moeda inválida.'), fuso: z.enum(IDS_DOS_FUSOS, 'Escolha um fuso da lista.') }).parse(campos);
    await limitarEscritas((await obterContexto()).usuarioId);
    await noEscopoDoUsuario((escopo) => atualizarPreferencias(escopo, p));
  } catch (erro) {
    return falha(erro, campos);
  }
  revalidatePath('/', 'layout');
  return { ok: true, mensagem: 'Preferências salvas.' };
}

export async function trocarSenha(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const resultado = z
    .object({ atual: z.string().min(1, 'Informe a senha atual.').max(128), nova: zSenhaNova, confirmacao: z.string() })
    .refine((d) => d.nova === d.confirmacao, { path: ['confirmacao'], message: 'As senhas não são iguais.' })
    .refine((d) => d.nova !== d.atual, { path: ['nova'], message: 'A nova senha precisa ser diferente da atual.' })
    .safeParse(lerFormulario(dados));
  if (!resultado.success) return { ok: false, campos: errosPorCampo(resultado.error) };
  // O Better Auth calcula o hash da senha nova antes de conferir a atual: são dois.
  const recusa = await limitarSenha('trocar-senha', 2);
  if (recusa) return { ok: false, erro: recusa };
  // Antes da troca: com revokeOtherSessions, o Better Auth troca também a sessão desta requisição.
  const { nomeDeUsuario } = await obterContexto();
  try {
    await autenticacao().api.changePassword({
      body: { currentPassword: resultado.data.atual, newPassword: resultado.data.nova, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch (erro) {
    const mensagem = mensagemDaAutenticacao(erro);
    if (!mensagem) registrarFalha('configuracoes', erro);
    return { ok: false, erro: mensagem ?? 'Não foi possível trocar a senha agora.' };
  }
  // O cookie do navegador reconhecido leva o hash da senha: os de outros navegadores deixam de valer, e este ganha um novo.
  await reconhecerNavegador(nomeDeUsuario);
  revalidatePath('/configuracoes');
  return { ok: true, mensagem: 'Senha alterada. As outras sessões foram encerradas.' };
}

export type EstadoDoDoisFatores =
  | null
  | { etapa: 'erro'; erro: string }
  | { etapa: 'confirmar'; qr: { tamanho: number; caminho: string }; segredo: string; codigosDeRecuperacao: string[] };

/** Desenha o QR no servidor: o navegador recebe só o caminho SVG, sem biblioteca de QR. */
function desenharQr(texto: string): { tamanho: number; caminho: string } {
  const { data, size } = encode(texto, { ecc: 'M', border: 2 });
  let caminho = '';
  data.forEach((linha, y) => linha.forEach((escuro, x) => escuro && (caminho += `M${x} ${y}h1v1h-1z`)));
  return { tamanho: size, caminho };
}

export async function iniciarDoisFatores(_: EstadoDoDoisFatores, dados: FormData): Promise<EstadoDoDoisFatores> {
  const senha = z.string().min(1).max(128).safeParse(dados.get('senha'));
  if (!senha.success) return { etapa: 'erro', erro: 'Informe sua senha.' };
  const recusa = await limitarSenha('dois-fatores', 1);
  if (recusa) return { etapa: 'erro', erro: recusa };
  try {
    const resultado = await autenticacao().api.enableTwoFactor({
      body: { password: senha.data, issuer: 'MiNetworth' },
      headers: await headers(),
    });
    if (resultado.method !== 'totp') throw new Error('Better Auth não devolveu os dados do TOTP.');
    const { usuarioId, nomeDeUsuario } = await obterContexto();
    const totpURI = rotularUriDoAutenticador(resultado.totpURI, nomeDeUsuario);
    const segredo = new URL(totpURI).searchParams.get('secret') ?? '';
    await registrarAtivacaoDoDoisFatores(usuarioId);
    return { etapa: 'confirmar', qr: desenharQr(totpURI), segredo, codigosDeRecuperacao: resultado.backupCodes };
  } catch (erro) {
    const mensagem = mensagemDaAutenticacao(erro);
    if (!mensagem) registrarFalha('configuracoes', erro);
    return { etapa: 'erro', erro: mensagem ?? 'Não foi possível iniciar a ativação agora.' };
  }
}

/** `venceu`: passaram os 10 minutos da chave; a tela explica e volta ao pedido de senha. */
export type RespostaDaConfirmacao = { erro: string } | { venceu: true } | null;

/** Devolve o erro; quando o código confere dentro do prazo da chave, ativa e redireciona. */
export async function confirmarDoisFatores(_: RespostaDaConfirmacao, dados: FormData): Promise<RespostaDaConfirmacao> {
  const codigo = zCodigoDoAutenticador.safeParse(dados.get('codigo'));
  if (!codigo.success) return { erro: 'Digite os 6 números que aparecem no app autenticador.' };
  const recusa = await limitarSenha('dois-fatores-codigo', 0);
  if (recusa) return { erro: recusa };
  const { usuarioId } = await obterContexto();
  if (!(await ativacaoDoDoisFatoresNoPrazo(usuarioId))) return { venceu: true };
  try {
    await autenticacao().api.verifyTOTP({ body: { code: codigo.data }, headers: await headers() });
  } catch (erro) {
    return { erro: mensagemDaAutenticacao(erro) ?? 'Código incorreto ou expirado.' };
  }
  await encerrarAtivacaoDoDoisFatores(usuarioId);
  revalidatePath('/configuracoes');
  redirect('/configuracoes?aviso=dois-fatores-ativado#seguranca');
}

export async function desativarDoisFatores(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const senha = z.string().min(1).max(128).safeParse(dados.get('senha'));
  if (!senha.success) return { ok: false, campos: { senha: 'Informe sua senha.' } };
  const recusa = await limitarSenha('dois-fatores', 1);
  if (recusa) return { ok: false, erro: recusa };
  try {
    await autenticacao().api.disableTwoFactor({ body: { password: senha.data }, headers: await headers() });
  } catch (erro) {
    return { ok: false, erro: mensagemDaAutenticacao(erro) ?? 'Não foi possível desativar agora.' };
  }
  revalidatePath('/configuracoes');
  redirect('/configuracoes?aviso=dois-fatores-desativado#seguranca');
}

/** `codigos` só no sucesso e só nesta resposta: o servidor guarda verificadores, nunca os códigos. */
export type EstadoDosCodigos = { erro?: string; campos?: Record<string, string>; codigos?: string[] } | null;

/** Novos códigos de recuperação de senha; os antigos deixam de valer na mesma transação. */
export async function gerarNovosCodigos(_: EstadoDosCodigos, dados: FormData): Promise<EstadoDosCodigos> {
  const senha = z.string().min(1).max(128).safeParse(dados.get('senha'));
  if (!senha.success) return { campos: { senha: 'Informe sua senha.' } };
  const recusa = await limitarSenha('codigos-de-recuperacao', 1);
  if (recusa) return { erro: recusa };
  try {
    const { codigos } = await autenticacao().api.gerarCodigosDeRecuperacao({ body: { password: senha.data }, headers: await headers() });
    revalidatePath('/configuracoes');
    return { codigos };
  } catch (erro) {
    const mensagem = mensagemDaAutenticacao(erro);
    if (!mensagem) registrarFalha('configuracoes', erro);
    return { erro: mensagem ?? 'Não foi possível gerar os códigos agora.' };
  }
}

/** O token da sessão nunca vai para o navegador: a tela manda o id, e o servidor acha o token. */
export async function encerrarSessao(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  try {
    const id = z.string().min(1).max(100).parse(dados.get('id'));
    const { usuarioId } = await obterContexto();
    await limitarEscritas(usuarioId);
    const token = await tokenDaSessao(usuarioId, id);
    if (token) await autenticacao().api.revokeSession({ body: { token }, headers: await headers() });
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/configuracoes');
  redirect('/configuracoes?aviso=sessao-encerrada#seguranca');
}

export async function encerrarOutrasSessoes(): Promise<EstadoDoFormulario> {
  try {
    await limitarEscritas((await obterContexto()).usuarioId);
    await autenticacao().api.revokeOtherSessions({ headers: await headers() });
  } catch (erro) {
    return falha(erro);
  }
  revalidatePath('/configuracoes');
  redirect('/configuracoes?aviso=sessoes-encerradas#seguranca');
}

/** Exclui o usuário; as chaves estrangeiras apagam em cascata todos os dados financeiros dele. */
export async function excluirConta(_: EstadoDoFormulario, dados: FormData): Promise<EstadoDoFormulario> {
  const resultado = z
    .object({ senha: z.string().min(1, 'Informe sua senha.').max(128), confirmacao: z.literal('EXCLUIR', 'Digite EXCLUIR para confirmar.') })
    .safeParse(lerFormulario(dados));
  if (!resultado.success) return { ok: false, campos: errosPorCampo(resultado.error) };
  const recusa = await limitarSenha('excluir-conta', 1);
  if (recusa) return { ok: false, erro: recusa };
  try {
    await autenticacao().api.deleteUser({ body: { password: resultado.data.senha }, headers: await headers() });
  } catch (erro) {
    const mensagem = mensagemDaAutenticacao(erro);
    if (!mensagem) registrarFalha('configuracoes', erro);
    return { ok: false, erro: mensagem ?? 'Não foi possível excluir a conta agora.' };
  }
  redirect('/?conta=excluida' as never);
}
