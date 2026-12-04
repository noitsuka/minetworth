'use server';

import { APIError } from 'better-auth/api';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { autenticacao } from '@/servidor/autenticacao';
import { consumirTentativa, ipDaRequisicao } from '@/servidor/limite-de-taxa';
import { registrarFalha } from '@/servidor/registro';
import { errosPorCampo, lerFormulario } from '@/servidor/validacao';

/** `email`, `nome`, `termos` e `lembrar` voltam ao formulário depois de uma recusa; senhas não voltam. */
export type EstadoDaAutenticacao = {
  erro?: string;
  campos?: Record<string, string>;
  enviadoPara?: string;
  email?: string;
  nome?: string;
  termos?: boolean;
  lembrar?: boolean;
} | null;

const zEmail = z.email('Informe um e-mail válido.').trim().toLowerCase().max(254);
const zSenhaNova = z
  .string()
  .min(10, 'Use pelo menos 10 caracteres.')
  .max(128, 'Use no máximo 128 caracteres.');

const MUITAS_TENTATIVAS = 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';

/** Destino do link de confirmação: a entrada, que pede a senha antes de abrir as boas-vindas. */
const DEPOIS_DA_CONFIRMACAO = '/entrar?email=confirmado&para=/boas-vindas';

/**
 * Teto por e-mail no mesmo IP, e um teto por e-mail bem mais alto contra ataque vindo de
 * muitos IPs. Sem o IP na chave, qualquer pessoa bloquearia a entrada de outra só sabendo o
 * e-mail. O teto global só conta quem ainda está abaixo do próprio teto por IP.
 */
async function dentroDoLimitePorEmail(prefixo: string, email: string, ip: string, limites: { porIp: number; global: number; janela: number }) {
  return (
    (await consumirTentativa(`${prefixo}:email:${email}:ip:${ip}`, limites.porIp, limites.janela)) &&
    (await consumirTentativa(`${prefixo}:email:${email}`, limites.global, limites.janela))
  );
}

/** Só caminhos internos: um "para=https://site-falso" não pode virar redirecionamento. */
function destinoSeguro(para: unknown): string {
  return typeof para === 'string' && /^\/(?!\/)[\w\-/?=&%.]*$/.test(para) ? para : '/painel';
}

function mensagemDoBetterAuth(erro: unknown): string | null {
  if (!(erro instanceof APIError)) return null;
  const codigo = (erro.body as { code?: string } | undefined)?.code;
  switch (codigo) {
    case 'INVALID_EMAIL_OR_PASSWORD':
    case 'INVALID_PASSWORD':
    case 'USER_NOT_FOUND':
      return 'E-mail ou senha incorretos.';
    case 'EMAIL_NOT_VERIFIED':
      return 'Confirme seu e-mail antes de entrar. Enviamos um novo link agora.';
    case 'PASSWORD_TOO_SHORT':
      return 'A senha precisa de pelo menos 10 caracteres.';
    case 'PASSWORD_TOO_LONG':
      return 'A senha pode ter no máximo 128 caracteres.';
    case 'INVALID_TOKEN':
      return 'Este link expirou ou já foi usado. Peça um novo.';
    case 'PASSWORD_COMPROMISED':
      return 'Essa senha já apareceu em vazamentos de dados públicos. Escolha outra.';
    default:
      if (erro.status === 'TOO_MANY_REQUESTS') return MUITAS_TENTATIVAS;
      return erro.message || null;
  }
}

export async function entrar(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const campos = lerFormulario(dados);
  const preenchido = { email: campos.email, lembrar: campos.lembrar === 'on' };
  const resultado = z.object({ email: zEmail, senha: z.string().min(1, 'Informe a senha.').max(128) }).safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error), ...preenchido };
  const { email, senha } = resultado.data;

  const ip = await ipDaRequisicao();
  if (
    !(await consumirTentativa(`entrar:ip:${ip}`, 30, 15 * 60)) ||
    !(await dentroDoLimitePorEmail('entrar', email, ip, { porIp: 8, global: 50, janela: 15 * 60 }))
  ) {
    return { erro: MUITAS_TENTATIVAS, ...preenchido };
  }

  let resposta: unknown;
  try {
    resposta = await autenticacao().api.signInEmail({
      body: { email, password: senha, rememberMe: preenchido.lembrar, callbackURL: DEPOIS_DA_CONFIRMACAO },
      headers: await headers(),
    });
  } catch (erro) {
    const mensagem = mensagemDoBetterAuth(erro);
    if (!mensagem) registrarFalha('autenticacao', erro);
    return { erro: mensagem ?? 'Não foi possível entrar agora. Tente de novo em instantes.', ...preenchido };
  }

  if (resposta && typeof resposta === 'object' && 'twoFactorRedirect' in resposta) {
    redirect(`/entrar/verificacao?para=${encodeURIComponent(destinoSeguro(campos.para))}` as never);
  }
  redirect(destinoSeguro(campos.para) as never);
}

export async function criarConta(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const campos = lerFormulario(dados);
  const preenchido = { email: campos.email, nome: campos.nome, termos: campos.termos === 'on' };
  const resultado = z
    .object({
      nome: z.string().trim().min(1, 'Informe como quer ser chamado.').max(60, 'Use no máximo 60 caracteres.'),
      email: zEmail,
      senha: zSenhaNova,
      termos: z.literal('on', 'É preciso aceitar os termos e a política de privacidade.'),
    })
    .safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error), ...preenchido };
  const { nome, email, senha } = resultado.data;

  if (!(await consumirTentativa(`cadastro:ip:${await ipDaRequisicao()}`, 5, 60 * 60))) return { erro: MUITAS_TENTATIVAS, ...preenchido };

  try {
    await autenticacao().api.signUpEmail({
      body: { name: nome, email, password: senha, callbackURL: DEPOIS_DA_CONFIRMACAO },
      headers: await headers(),
    });
  } catch (erro) {
    const mensagem = mensagemDoBetterAuth(erro);
    if (!mensagem) registrarFalha('autenticacao', erro);
    return { erro: mensagem ?? 'Não foi possível criar a conta agora. Tente de novo em instantes.', ...preenchido };
  }
  // Mesma resposta para e-mail novo ou já cadastrado: quem já tem conta recebe um aviso por e-mail.
  return { enviadoPara: email };
}

export async function pedirNovaSenha(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const campos = lerFormulario(dados);
  const resultado = z.object({ email: zEmail }).safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error), email: campos.email };
  const { email } = resultado.data;

  const ip = await ipDaRequisicao();
  if (
    !(await consumirTentativa(`senha:ip:${ip}`, 10, 60 * 60)) ||
    !(await dentroDoLimitePorEmail('senha', email, ip, { porIp: 3, global: 10, janela: 60 * 60 }))
  ) {
    return { erro: MUITAS_TENTATIVAS, email };
  }
  try {
    await autenticacao().api.requestPasswordReset({ body: { email, redirectTo: '/redefinir-senha' }, headers: await headers() });
  } catch (erro) {
    registrarFalha('autenticacao', erro);
  }
  return { enviadoPara: email };
}

export async function redefinirSenha(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const resultado = z
    .object({ token: z.string().min(10).max(200), senha: zSenhaNova, confirmacao: z.string() })
    .refine((d) => d.senha === d.confirmacao, { path: ['confirmacao'], message: 'As senhas não são iguais.' })
    .safeParse(lerFormulario(dados));
  if (!resultado.success) return { campos: errosPorCampo(resultado.error) };

  if (!(await consumirTentativa(`redefinir:ip:${await ipDaRequisicao()}`, 10, 60 * 60))) return { erro: MUITAS_TENTATIVAS };
  try {
    await autenticacao().api.resetPassword({ body: { newPassword: resultado.data.senha, token: resultado.data.token }, headers: await headers() });
  } catch (erro) {
    const mensagem = mensagemDoBetterAuth(erro);
    if (!mensagem) registrarFalha('autenticacao', erro);
    return { erro: mensagem ?? 'Não foi possível trocar a senha agora.' };
  }
  redirect('/entrar?senha=redefinida');
}

export async function verificarCodigo(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const campos = lerFormulario(dados);
  const resultado = z
    .object({ codigo: z.string().trim().regex(/^(\d{6}|[\w-]{8,20})$/, 'Digite os 6 números do app autenticador ou um código de recuperação.') })
    .safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error) };
  const { codigo } = resultado.data;

  if (!(await consumirTentativa(`2fa:ip:${await ipDaRequisicao()}`, 10, 15 * 60))) return { erro: MUITAS_TENTATIVAS };
  try {
    const api = autenticacao().api;
    if (/^\d{6}$/.test(codigo)) {
      await api.verifyTOTP({ body: { code: codigo }, headers: await headers() });
    } else {
      await api.verifyBackupCode({ body: { code: codigo }, headers: await headers() });
    }
  } catch (erro) {
    const mensagem = mensagemDoBetterAuth(erro);
    return { erro: mensagem && mensagem !== 'Invalid code' ? mensagem : 'Código incorreto ou expirado.' };
  }
  redirect(destinoSeguro(campos.para) as never);
}
