'use server';

import { APIError } from 'better-auth/api';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { ambiente } from '@/servidor/ambiente';
import { acompanharEnvio, autenticacao } from '@/servidor/autenticacao';
import { envioDoDiaEsgotado } from '@/servidor/email';
import { consumirTentativa, ipDaRequisicao } from '@/servidor/limite-de-taxa';
import { registrarFalha } from '@/servidor/registro';
import { obterSessao } from '@/servidor/sessao';
import { errosPorCampo, lerFormulario, zCodigoDeVerificacao } from '@/servidor/validacao';

/**
 * `email`, `nome`, `termos` e `lembrar` voltam ao formulário depois de uma recusa; senhas não voltam.
 * `envio` diz o que aconteceu com o e-mail: aceito pelo provedor, gravado em .dados/emails ou não saiu.
 */
export type EstadoDaAutenticacao = {
  erro?: string;
  campos?: Record<string, string>;
  enviadoPara?: string;
  envio?: 'aceito' | 'em-arquivo' | 'falhou';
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
const ACABOU_O_DIA = 'Hoje o app já mandou todos os e-mails que pode.';
// A cota do dia vai pela data UTC (email.ts) e zera às 21h de Brasília: das 21h à meia-noite, a que
// acabou já é a do dia seguinte, e volta só amanhã às 21h. O Brasil não tem horário de verão desde 2019.
const quandoACotaVolta = () => `${new Date().getUTCHours() < 3 ? 'amanhã' : 'hoje'} depois das 21h, horário de Brasília`;

const MINUTO = 60;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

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

const codigoDoErro = (erro: unknown) => (erro instanceof APIError ? (erro.body as { code?: string } | undefined)?.code : undefined);
const SENHA_RECUSADA = ['PASSWORD_COMPROMISED', 'PASSWORD_TOO_SHORT', 'PASSWORD_TOO_LONG'];

function mensagemDoBetterAuth(erro: unknown): string | null {
  if (!(erro instanceof APIError)) return null;
  switch (codigoDoErro(erro)) {
    case 'INVALID_EMAIL_OR_PASSWORD':
    case 'INVALID_PASSWORD':
    case 'USER_NOT_FOUND':
      return 'E-mail ou senha incorretos.';
    case 'PASSWORD_TOO_SHORT':
      return 'A senha precisa de pelo menos 10 caracteres.';
    case 'PASSWORD_TOO_LONG':
      return 'A senha pode ter no máximo 128 caracteres.';
    case 'INVALID_TOKEN':
      return 'Este link expirou ou já foi usado. Peça um novo.';
    case 'PASSWORD_COMPROMISED':
      return 'Essa senha já apareceu em vazamentos de dados públicos. Escolha outra.';
    // O desafio da verificação em duas etapas acabou (prazo ou códigos errados demais): só a senha abre outro.
    case 'INVALID_TWO_FACTOR_COOKIE':
    case 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE':
      return 'Esta verificação não vale mais. Entre de novo com seu e-mail e senha.';
    default:
      // A mensagem do Better Auth vem em inglês: sem tradução, quem chama usa o próprio texto e registra a falha.
      return erro.status === 'TOO_MANY_REQUESTS' ? MUITAS_TENTATIVAS : null;
  }
}

/**
 * Novo link de confirmação, no máximo um a cada 5 minutos por e-mail. Só chega aqui quem acertou
 * a senha, então dizer se o e-mail saiu não revela a conta a quem não a tem.
 */
async function reenviarConfirmacao(email: string, ip: string): Promise<string> {
  const chave = `reenvio:email:${email}`;
  if (!(await consumirTentativa(chave, 1, 5 * MINUTO))) {
    // A última mensagem pode ser o aviso de cadastro repetido, que não traz link de confirmação.
    return ambiente().RESEND_API_KEY
      ? 'Falta confirmar o seu e-mail. Já mandamos uma mensagem para este endereço há menos de 5 minutos: procure na caixa de entrada e no spam. Passado esse prazo, entre de novo para receber outro link.'
      : 'Falta confirmar o seu e-mail. Ambiente local: há menos de 5 minutos, uma mensagem para este endereço foi gravada em .dados/emails.';
  }
  let envio = null;
  // Teto por conexão: sem ele, um IP com algumas contas próprias gastaria sozinho a cota diária da Resend.
  if (await consumirTentativa(`reenvio:ip-dia:${ip}`, 10, DIA)) {
    try {
      // Sem os cabeçalhos da requisição: com o cookie de uma sessão de outra conta, o Better Auth
      // recusaria o pedido (EMAIL_MISMATCH).
      envio = await acompanharEnvio(() => autenticacao().api.sendVerificationEmail({ body: { email, callbackURL: DEPOIS_DA_CONFIRMACAO } }));
    } catch (erro) {
      registrarFalha('autenticacao', erro);
    }
  }
  if (envio === 'aceito') return `Falta confirmar o seu e-mail. O serviço de e-mail aceitou agora um novo link para ${email}. Costuma chegar em poucos minutos; olhe também o spam.`;
  if (envio === 'em-arquivo') return 'Falta confirmar o seu e-mail. Ambiente local: nenhum e-mail sai deste computador. O novo link foi gravado em .dados/emails.';
  // Nada saiu: devolve a vaga, para a próxima entrada não dizer que um link foi mandado.
  await consumirTentativa(chave, 1, 5 * MINUTO, -1);
  return 'Falta confirmar o seu e-mail, e não conseguimos mandar um novo link agora. Tente entrar de novo mais tarde.';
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
    if (codigoDoErro(erro) === 'EMAIL_NOT_VERIFIED') return { erro: await reenviarConfirmacao(email, ip), ...preenchido };
    const mensagem = mensagemDoBetterAuth(erro);
    if (!mensagem) registrarFalha('autenticacao', erro);
    return { erro: mensagem ?? 'Não foi possível entrar agora. Tente de novo mais tarde.', ...preenchido };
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

  // Antes de criar a conta: sem e-mail, ninguém conseguiria confirmá-la hoje. Antes também dos
  // tetos por IP, que só contam tentativas que podem criar uma conta.
  if (await envioDoDiaEsgotado()) return { erro: `${ACABOU_O_DIA} Crie a conta ${quandoACotaVolta()}.`, ...preenchido };
  const ip = await ipDaRequisicao();
  const porHora = [`cadastro:ip:${ip}`, 3, HORA] as const;
  const porDia = [`cadastro:ip-dia:${ip}`, 10, DIA] as const;
  if (!(await consumirTentativa(...porHora)) || !(await consumirTentativa(...porDia))) {
    return { erro: 'Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.', ...preenchido };
  }

  let envio;
  try {
    const cabecalhos = await headers();
    envio = await acompanharEnvio(() =>
      autenticacao().api.signUpEmail({ body: { name: nome, email, password: senha, callbackURL: DEPOIS_DA_CONFIRMACAO }, headers: cabecalhos }),
    );
  } catch (erro) {
    // Senha recusada (vazada, curta ou longa): nenhuma conta foi criada, e quem ainda está
    // escolhendo a senha não pode ficar uma hora sem conseguir se cadastrar.
    if (SENHA_RECUSADA.includes(codigoDoErro(erro) ?? '')) {
      await consumirTentativa(...porHora, -1);
      await consumirTentativa(...porDia, -1);
    }
    const mensagem = mensagemDoBetterAuth(erro);
    if (!mensagem) registrarFalha('autenticacao', erro);
    return { erro: mensagem ?? 'Não foi possível criar a conta agora. Tente de novo mais tarde.', ...preenchido };
  }
  // E-mail novo (confirmação) ou já cadastrado (aviso ao dono): os dois mandam um e-mail, com a
  // mesma cota, e chegam aqui com a mesma resposta.
  if (envio !== 'aceito' && envio !== 'em-arquivo') return { enviadoPara: email, envio: 'falhou' };
  // O link acabou de sair: entrar nos próximos 5 minutos não manda outro.
  await consumirTentativa(`reenvio:email:${email}`, 1, 5 * MINUTO);
  return { enviadoPara: email, envio };
}

export async function pedirNovaSenha(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const campos = lerFormulario(dados);
  const resultado = z.object({ email: zEmail }).safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error), email: campos.email };
  const { email } = resultado.data;

  const ip = await ipDaRequisicao();
  // Por dia, como o cadastro: com um teto só por hora, um IP pedindo links para vários endereços
  // gastaria sozinho a cota diária da Resend.
  if (!(await consumirTentativa(`senha:ip-dia:${ip}`, 10, DIA))) return { erro: 'Muitos pedidos de nova senha desta conexão. Tente de novo mais tarde.', email };
  if (!(await dentroDoLimitePorEmail('senha', email, ip, { porIp: 3, global: 10, janela: HORA }))) return { erro: MUITAS_TENTATIVAS, email };
  if (await envioDoDiaEsgotado()) return { erro: `${ACABOU_O_DIA} Peça o link de novo ${quandoACotaVolta()}.`, email };
  // O envio fica em segundo plano: esperar a resposta do provedor só quando a conta existe
  // revelaria, pelo tempo, quem tem conta. Por isso a tela não afirma que o e-mail saiu.
  try {
    await autenticacao().api.requestPasswordReset({ body: { email, redirectTo: '/redefinir-senha' }, headers: await headers() });
  } catch (erro) {
    registrarFalha('autenticacao', erro);
  }
  return { enviadoPara: email, ...(ambiente().RESEND_API_KEY ? {} : { envio: 'em-arquivo' as const }) };
}

export async function redefinirSenha(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const resultado = z
    .object({ token: z.string().min(10).max(200), senha: zSenhaNova, confirmacao: z.string() })
    .refine((d) => d.senha === d.confirmacao, { path: ['confirmacao'], message: 'As senhas não são iguais.' })
    .safeParse(lerFormulario(dados));
  if (!resultado.success) return { campos: errosPorCampo(resultado.error) };

  if (!(await consumirTentativa(`redefinir:ip:${await ipDaRequisicao()}`, 10, HORA))) return { erro: MUITAS_TENTATIVAS };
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
  const resultado = z.object({ codigo: zCodigoDeVerificacao }).safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error) };
  const { codigo } = resultado.data;
  // Com sessão aberta, o Better Auth trataria o código como confirmação de um segredo de 2FA
  // pendente e ativaria a verificação sem pedir a senha.
  if (await obterSessao()) redirect(destinoSeguro(campos.para) as never);

  if (!(await consumirTentativa(`2fa:ip:${await ipDaRequisicao()}`, 10, 15 * MINUTO))) return { erro: MUITAS_TENTATIVAS };
  try {
    const api = autenticacao().api;
    if (/^\d{6}$/.test(codigo)) {
      await api.verifyTOTP({ body: { code: codigo }, headers: await headers() });
    } else {
      await api.verifyBackupCode({ body: { code: codigo }, headers: await headers() });
    }
  } catch (erro) {
    return { erro: mensagemDoBetterAuth(erro) ?? 'Código incorreto ou expirado.' };
  }
  redirect(destinoSeguro(campos.para) as never);
}
