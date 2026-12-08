'use server';

import { APIError } from 'better-auth/api';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { hojeNoFuso } from '@/dominio/datas';
import { autenticacao } from '@/servidor/autenticacao';
import { normalizarCodigo } from '@/servidor/codigos-de-recuperacao';
import { COTA_DE_HASHES_ESGOTADA, consumirTentativa, cotaDeHashes, ipDaRequisicao } from '@/servidor/limite-de-taxa';
import { erroDeFormato, normalizarNomeDeUsuario, validarNomeDeUsuario } from '@/servidor/nome-de-usuario';
import { registrarFalha } from '@/servidor/registro';
import { obterSessao } from '@/servidor/sessao';
import { errosPorCampo, lerFormulario, zCodigoDeVerificacao } from '@/servidor/validacao';

/** `usuario` e `lembrar` voltam ao formulário depois de uma recusa; senhas e códigos não voltam. */
export type EstadoDaAutenticacao = {
  erro?: string;
  campos?: Record<string, string>;
  usuario?: string;
  lembrar?: boolean;
} | null;

/**
 * Cadastro e escolha de nome da conta antiga. `codigos` vem só no sucesso, e só nesta resposta: o
 * servidor guarda verificadores, e recarregar a página não os traz de volta.
 */
export type EstadoComCodigos = {
  erro?: string;
  campos?: Record<string, string>;
  usuario?: string;
  codigos?: string[];
} | null;

const zSenhaNova = z.string().min(10, 'Use pelo menos 10 caracteres.').max(128, 'Use no máximo 128 caracteres.');
const zConfirmacao = <T extends { senha: string; confirmacao: string }>(dados: T) => dados.senha === dados.confirmacao;
const SENHAS_DIFERENTES = { path: ['confirmacao'], message: 'As senhas não são iguais.' };

/** Nome de usuário novo: formato e listas de nomes proibidos. */
const zNomeNovo = z.string('Escolha um nome de usuário.').superRefine((texto, ctx) => {
  const erro = validarNomeDeUsuario(normalizarNomeDeUsuario(texto));
  if (erro) ctx.addIssue({ code: 'custom', message: erro });
});

/** Nome de quem já tem conta: só o formato, porque a lista de proibidos pode crescer depois do cadastro. */
const zNomeExistente = z
  .string()
  .transform(normalizarNomeDeUsuario)
  .superRefine((nome, ctx) => {
    const erro = nome ? erroDeFormato(nome) : 'Informe seu nome de usuário.';
    if (erro) ctx.addIssue({ code: 'custom', message: erro });
  });

const MUITAS_TENTATIVAS = 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
const ENTRADA_RECUSADA = 'Nome de usuário ou senha incorretos.';
const ENTRADA_POR_EMAIL_RECUSADA = 'E-mail ou senha incorretos.';
const NOME_EM_USO = 'Esse nome de usuário já está em uso. Escolha outro.';
const MUITAS_RECUPERACOES = 'Muitas tentativas de recuperação. Tente de novo mais tarde.';
const SENHA_VAZADA = 'Essa senha já apareceu em vazamentos de dados públicos. Escolha outra.';
// Uma resposta para conta inexistente, código errado ou usado, segundo fator ausente ou errado e teto
// por nome: a tela não pode revelar quem tem conta nem quem ativou a verificação em duas etapas.
const RECUPERACAO_RECUSADA =
  'Não deu para trocar a senha com esses dados. Confira o nome de usuário, o código de recuperação e, se você ativou a verificação em duas etapas, o código do app autenticador.';

const MINUTO = 60;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/** Limite em janela fixa, contado no Postgres (limite-de-taxa.ts): chave, máximo e janela em segundos. */
type Limite = readonly [chave: string, maximo: number, janela: number];
const consumir = (limite: Limite) => consumirTentativa(...limite);
const devolver = (...limites: Limite[]) => Promise.all(limites.map(([chave, maximo, janela]) => consumirTentativa(chave, maximo, janela, -1)));

/**
 * Teto por identificador no mesmo IP, e um teto por identificador bem mais alto contra ataque vindo
 * de muitos IPs. Sem o IP na chave, qualquer pessoa trancaria a entrada de outra só sabendo o nome.
 */
async function dentroDoLimiteDaEntrada(identificador: string, ip: string) {
  return (
    (await consumir([`entrar:ip:${ip}`, 30, 15 * MINUTO])) &&
    (await consumir([`entrar:id:${identificador}:ip:${ip}`, 8, 15 * MINUTO])) &&
    (await consumir([`entrar:id:${identificador}`, 50, 15 * MINUTO]))
  );
}

/** Só caminhos internos: um "para=https://site-falso" não pode virar redirecionamento. */
function destinoSeguro(para: unknown): string {
  return typeof para === 'string' && /^\/(?!\/)[\w\-/?=&%.]*$/.test(para) ? para : '/painel';
}

const codigoDoErro = (erro: unknown) => (erro instanceof APIError ? (erro.body as { code?: string } | undefined)?.code : undefined);

function mensagemDaSenhaRecusada(codigo: string | undefined): string | null {
  if (codigo === 'PASSWORD_COMPROMISED') return SENHA_VAZADA;
  if (codigo === 'PASSWORD_TOO_SHORT') return 'A senha precisa de pelo menos 10 caracteres.';
  if (codigo === 'PASSWORD_TOO_LONG') return 'A senha pode ter no máximo 128 caracteres.';
  return null;
}

export async function entrar(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const campos = lerFormulario(dados);
  const preenchido = { usuario: campos.usuario, lembrar: campos.lembrar === 'on' };
  // Com "@", é o e-mail de uma conta antiga, que ainda não escolheu o nome de usuário.
  const porEmail = campos.usuario?.includes('@') ?? false;
  const resultado = z
    .object({
      usuario: porEmail ? z.email('Informe um e-mail válido.').trim().toLowerCase().max(254) : zNomeExistente,
      senha: z.string().min(1, 'Informe a senha.').max(128),
    })
    .safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error), ...preenchido };
  const { usuario, senha } = resultado.data;

  const ip = await ipDaRequisicao();
  if (!(await dentroDoLimiteDaEntrada(usuario, ip))) return { erro: MUITAS_TENTATIVAS, ...preenchido };
  // Toda entrada faz um hash, mesmo com nome inexistente.
  if (!(await consumir(cotaDeHashes(ip)))) return { erro: COTA_DE_HASHES_ESGOTADA, ...preenchido };

  let resposta: unknown;
  try {
    const cabecalhos = await headers();
    const api = autenticacao().api;
    resposta = porEmail
      ? await api.signInEmail({ body: { email: usuario, password: senha, rememberMe: preenchido.lembrar }, headers: cabecalhos })
      : await api.signInUsername({ body: { username: usuario, password: senha, rememberMe: preenchido.lembrar }, headers: cabecalhos });
  } catch (erro) {
    const codigo = codigoDoErro(erro);
    if (['INVALID_USERNAME_OR_PASSWORD', 'INVALID_EMAIL_OR_PASSWORD', 'INVALID_USERNAME', 'USERNAME_TOO_SHORT', 'USERNAME_TOO_LONG'].includes(codigo ?? '')) {
      return { erro: porEmail ? ENTRADA_POR_EMAIL_RECUSADA : ENTRADA_RECUSADA, ...preenchido };
    }
    registrarFalha('autenticacao', erro);
    return { erro: 'Não foi possível entrar agora. Tente de novo mais tarde.', ...preenchido };
  }

  if (resposta && typeof resposta === 'object' && 'twoFactorRedirect' in resposta) {
    redirect(`/entrar/verificacao?para=${encodeURIComponent(destinoSeguro(campos.para))}` as never);
  }
  // Conta antiga vai para "Escolha seu nome de usuário" pelo obterContexto, a partir de qualquer página.
  redirect(destinoSeguro(campos.para) as never);
}

export async function criarConta(_: EstadoComCodigos, dados: FormData): Promise<EstadoComCodigos> {
  const campos = lerFormulario(dados);
  const preenchido = { usuario: campos.usuario };
  const resultado = z
    .object({ usuario: zNomeNovo, senha: zSenhaNova, confirmacao: z.string() })
    .refine(zConfirmacao, SENHAS_DIFERENTES)
    .safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error), ...preenchido };
  const { usuario, senha } = resultado.data;

  // Tudo consumido antes e devolvido conforme o resultado. Por IP: 3 contas por hora e 10 por dia;
  // 10 nomes já usados por hora (dizer que o nome existe é inevitável, então isso tem teto próprio).
  // No app inteiro: 300 contas por dia, para robôs com muitos IPs não esgotarem as cotas gratuitas.
  // E 20 tentativas por IP por hora que nunca voltam: a senha vazada devolve as outras vagas, e cada
  // uma custa uma consulta ao Have I Been Pwned.
  const ip = await ipDaRequisicao();
  const tentativas: Limite = [`cadastro:tentativa:ip:${ip}`, 20, HORA];
  const porHora: Limite = [`cadastro:ip:${ip}`, 3, HORA];
  const porDia: Limite = [`cadastro:ip-dia:${ip}`, 10, DIA];
  const nomesUsados: Limite = [`cadastro:nome-em-uso:ip:${ip}`, 10, HORA];
  const doApp: Limite = [`cadastro:app:${hojeNoFuso('America/Sao_Paulo')}`, 300, DIA];
  if (!(await consumir(tentativas)) || !(await consumir(porHora)) || !(await consumir(porDia))) {
    return { erro: 'Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.', ...preenchido };
  }
  if (!(await consumir(nomesUsados))) {
    await devolver(porHora, porDia);
    return { erro: 'Muitas tentativas com nomes que já existem. Espere uma hora e tente de novo.', ...preenchido };
  }
  if (!(await consumir(doApp))) {
    await devolver(porHora, porDia, nomesUsados);
    return {
      erro: 'A MiNetworth chegou ao limite de contas novas de hoje, que existe para o app continuar gratuito. Tente de novo amanhã.',
      ...preenchido,
    };
  }
  const hashes = cotaDeHashes(ip);
  if (!(await consumir(hashes))) {
    await devolver(porHora, porDia, nomesUsados, doApp);
    return { erro: COTA_DE_HASHES_ESGOTADA, ...preenchido };
  }

  try {
    const { codigos } = await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: usuario, senha }, headers: await headers() });
    await devolver(nomesUsados);
    // O nome como ele entra e aparece no Perfil, e não como foi digitado ("Ana.Lima" vira "ana.lima").
    return { codigos, usuario: normalizarNomeDeUsuario(usuario) };
  } catch (erro) {
    const codigo = codigoDoErro(erro);
    // Nome em uso e senha recusada param antes do hash.
    if (codigo === 'USERNAME_IS_ALREADY_TAKEN') {
      await devolver(porHora, porDia, doApp, hashes);
      return { campos: { usuario: NOME_EM_USO }, ...preenchido };
    }
    const senhaRecusada = mensagemDaSenhaRecusada(codigo);
    if (senhaRecusada) {
      // Nenhuma conta foi criada: quem ainda escolhe a senha não fica uma hora sem conseguir se cadastrar.
      await devolver(porHora, porDia, nomesUsados, doApp, hashes);
      return { campos: { senha: senhaRecusada }, ...preenchido };
    }
    registrarFalha('autenticacao', erro);
    return { erro: 'Não foi possível criar a conta agora. Tente de novo mais tarde.', ...preenchido };
  }
}

/**
 * Nova senha com um código de recuperação. O campo do segundo fator aparece sempre e só conta para
 * quem ativou a verificação em duas etapas. Sucesso: todas as sessões encerradas, nenhuma aberta.
 */
export async function recuperarConta(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const campos = lerFormulario(dados);
  const preenchido = { usuario: campos.usuario };
  const resultado = z
    .object({
      usuario: zNomeExistente,
      codigo: z
        .string()
        .refine((c) => normalizarCodigo(c) !== null, 'Confira o código: são 16 letras e números, em quatro grupos de quatro.'),
      senha: zSenhaNova,
      confirmacao: z.string(),
      segundoFator: z
        .string()
        .optional()
        .transform((c) => c?.trim() || undefined)
        .pipe(zCodigoDeVerificacao.optional()),
    })
    .refine(zConfirmacao, SENHAS_DIFERENTES)
    .safeParse(campos);
  if (!resultado.success) {
    const erros = errosPorCampo(resultado.error);
    // Aqui "código de recuperação" já é o da senha: o do 2FA precisa de outro nome.
    if (erros.segundoFator) erros.segundoFator = 'Digite os 6 números do app autenticador ou um dos códigos guardados ao ativar a verificação em duas etapas.';
    return { campos: erros, ...preenchido };
  }
  const { usuario, codigo, senha, segundoFator } = resultado.data;

  // Por IP, toda tentativa: 10 por hora e 30 por dia. Por nome, 5 por hora e 10 por dia, só das falhas do
  // segundo fator com o código de recuperação certo: código inventado (80 bits) não gasta a cota do dono,
  // e o código de 6 números do 2FA ganha um teto que vale de qualquer IP. A cota por nome é consumida
  // antes, para pedidos simultâneos não passarem do teto, e devolvida quando a falha foi outra.
  const ip = await ipDaRequisicao();
  for (const limite of [[`recuperar:ip:${ip}`, 10, HORA], [`recuperar:ip-dia:${ip}`, 30, DIA]] as const) {
    if (!(await consumir(limite))) return { erro: MUITAS_RECUPERACOES, ...preenchido };
  }
  const porNome: Limite[] = [
    [`recuperar:nome:${usuario}`, 5, HORA],
    [`recuperar:nome-dia:${usuario}`, 10, DIA],
  ];
  let nomeLivre = true;
  for (const limite of porNome) nomeLivre = (await consumir(limite)) && nomeLivre;
  if (!nomeLivre) {
    await devolver(...porNome);
    // Só falhas do 2FA com o código certo enchem esse teto: "muitas tentativas" diria a qualquer um que a conta existe e tem 2FA.
    return { erro: RECUPERACAO_RECUSADA, ...preenchido };
  }
  const hashes = cotaDeHashes(ip);
  if (!(await consumir(hashes))) {
    await devolver(...porNome);
    return { erro: COTA_DE_HASHES_ESGOTADA, ...preenchido };
  }

  let restantes: number;
  try {
    ({ restantes } = await autenticacao().api.redefinirSenhaComCodigo({
      body: { nomeDeUsuario: usuario, codigo, senha, segundoFator },
      headers: await headers(),
    }));
  } catch (erro) {
    const codigoDoProblema = codigoDoErro(erro);
    // As recusas vêm antes do hash, salvo a de quem perdeu a corrida para outro pedido com o mesmo código.
    await devolver(
      ...(codigoDoProblema === 'RECUSADA_DEPOIS_DO_HASH' ? [] : [hashes]),
      ...(codigoDoProblema === 'SEGUNDO_FATOR_RECUSADO' ? [] : porNome),
    );
    if (['RECUPERACAO_RECUSADA', 'SEGUNDO_FATOR_RECUSADO', 'RECUSADA_DEPOIS_DO_HASH'].includes(codigoDoProblema ?? '')) return { erro: RECUPERACAO_RECUSADA, ...preenchido };
    const senhaRecusada = mensagemDaSenhaRecusada(codigoDoProblema);
    if (senhaRecusada) return { campos: { senha: senhaRecusada }, ...preenchido };
    registrarFalha('autenticacao', erro);
    return { erro: 'Não foi possível trocar a senha agora. Tente de novo mais tarde.', ...preenchido };
  }
  await devolver(...porNome);
  redirect(`/entrar?senha=redefinida&restantes=${restantes}`);
}

/** Conta antiga escolhe o nome de usuário; o e-mail sai da conta e os códigos de recuperação aparecem uma vez. */
export async function escolherNomeDeUsuario(_: EstadoComCodigos, dados: FormData): Promise<EstadoComCodigos> {
  const campos = lerFormulario(dados);
  const preenchido = { usuario: campos.usuario };
  const resultado = z.object({ usuario: zNomeNovo }).safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error), ...preenchido };

  const sessao = await obterSessao();
  if (!sessao) redirect('/entrar');
  // Cada tentativa pode revelar um nome já usado: 10 por hora por conta.
  if (!(await consumir([`escolher-nome:usuario:${sessao.user.id}`, 10, HORA]))) return { erro: MUITAS_TENTATIVAS, ...preenchido };

  try {
    const { codigos } = await autenticacao().api.escolherNomeDeUsuario({ body: { nomeDeUsuario: resultado.data.usuario }, headers: await headers() });
    return { codigos, usuario: normalizarNomeDeUsuario(resultado.data.usuario) };
  } catch (erro) {
    const codigo = codigoDoErro(erro);
    if (codigo === 'USERNAME_IS_ALREADY_TAKEN') return { campos: { usuario: NOME_EM_USO }, ...preenchido };
    if (codigo === 'SESSION_NOT_FRESH') return { erro: 'Por segurança, saia e entre de novo com seu e-mail e senha para escolher o nome.', ...preenchido };
    if (codigo === 'CONTA_JA_TEM_NOME') redirect('/painel');
    registrarFalha('autenticacao', erro);
    return { erro: 'Não foi possível salvar o nome agora. Tente de novo mais tarde.', ...preenchido };
  }
}

export async function verificarCodigo(_: EstadoDaAutenticacao, dados: FormData): Promise<EstadoDaAutenticacao> {
  const campos = lerFormulario(dados);
  const resultado = z.object({ codigo: zCodigoDeVerificacao }).safeParse(campos);
  if (!resultado.success) return { campos: errosPorCampo(resultado.error) };
  const { codigo } = resultado.data;
  // Com sessão aberta, o Better Auth trataria o código como confirmação de um segredo de 2FA
  // pendente e ativaria a verificação sem pedir a senha.
  if (await obterSessao()) redirect(destinoSeguro(campos.para) as never);

  if (!(await consumir([`2fa:ip:${await ipDaRequisicao()}`, 10, 15 * MINUTO]))) return { erro: MUITAS_TENTATIVAS };
  try {
    const api = autenticacao().api;
    if (/^\d{6}$/.test(codigo)) {
      await api.verifyTOTP({ body: { code: codigo }, headers: await headers() });
    } else {
      await api.verifyBackupCode({ body: { code: codigo }, headers: await headers() });
    }
  } catch (erro) {
    const codigoDoProblema = codigoDoErro(erro);
    // O desafio acabou (prazo ou códigos errados demais): só a senha abre outro.
    if (codigoDoProblema === 'INVALID_TWO_FACTOR_COOKIE' || codigoDoProblema === 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE') {
      return { erro: 'Esta verificação não vale mais. Entre de novo com a senha.' };
    }
    if (erro instanceof APIError && erro.status === 'TOO_MANY_REQUESTS') return { erro: MUITAS_TENTATIVAS };
    return { erro: 'Código incorreto ou expirado.' };
  }
  redirect(destinoSeguro(campos.para) as never);
}
