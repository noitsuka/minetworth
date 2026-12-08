'use server';

import { APIError } from 'better-auth/api';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { hojeNoFuso } from '@/dominio/datas';
import { autenticacao } from '@/servidor/autenticacao';
import { normalizarCodigo } from '@/servidor/codigos-de-recuperacao';
import {
  consumir,
  consumirComEspera,
  devolver,
  ipDaRequisicao,
  type Limite,
  navegadorReconhecido,
  ORCAMENTO_ESGOTADO,
  orcamentoDeHashes,
  reconhecerNavegador,
  zerarTentativas,
} from '@/servidor/limite-de-taxa';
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

const SENHAS_ERRADAS_NO_NOME =
  'Muitas senhas erradas para este nome de usuário. Tente de novo mais tarde ou troque a senha com um código de recuperação.';
const SENHAS_ERRADAS_NA_CONEXAO = 'Muitas senhas erradas a partir desta conexão. Tente de novo mais tarde.';
const MUITAS_ENTRADAS = 'Muitas entradas com este nome de usuário hoje. Tente de novo amanhã.';

const MINUTO = 60;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/**
 * Entrada sem navegador reconhecido: falhas por conexão em três janelas, e a senha certa devolve a vaga.
 * Muita gente atrás do mesmo IP (CGNAT, empresa) entra à vontade; só os erros enchem estas contagens.
 */
const falhasPorConexao = (ip: string): Limite[] => [
  [`entrar:ip:${ip}`, 20, 15 * MINUTO],
  [`entrar:ip-hora:${ip}`, 40, HORA],
  [`entrar:ip-dia:${ip}`, 80, DIA],
];
/** Falhas seguidas do nome, de qualquer IP, com espera crescente (consumirComEspera). */
const falhasDoNome = (usuario: string) => `entrar:falhas:${usuario}`;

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

  // Toda entrada faz um hash, mesmo com nome inexistente. Tudo é contado antes dele e devolvido se a
  // tentativa parar aqui. Navegador reconhecido: 20 falhas por nome por dia, a espera do próprio cookie e o
  // orçamento reservado. Os outros: as falhas da conexão, a espera crescente do nome e a parte aberta do
  // orçamento. Todos: 10 entradas certas por nome por dia. Com isso, uma conta própria gasta no máximo
  // 30 hashes por dia pelo navegador reconhecido, entrando ou errando a senha de propósito.
  const ip = await ipDaRequisicao();
  const navegador = porEmail ? null : await navegadorReconhecido(usuario);
  // Só quem já entrou naquele nome tem o cookie: as falhas dele contam por nome, e não travam o dono num IP compartilhado.
  const falhas: Limite[] = navegador ? [[`entrar:falhas-reconhecidas:${usuario}`, 20, DIA]] : falhasPorConexao(ip);
  const entradasDoDia: Limite = [`entrar:sucessos:${usuario}`, 10, DIA];
  const consumidos: Limite[] = [];
  const parar = async (erro: string) => {
    await devolver(...consumidos);
    return { erro, ...preenchido };
  };
  for (const limite of falhas) {
    consumidos.push(limite);
    if (!(await consumir(limite))) return parar(navegador ? SENHAS_ERRADAS_NO_NOME : SENHAS_ERRADAS_NA_CONEXAO);
  }
  consumidos.push(entradasDoDia);
  if (!(await consumir(entradasDoDia))) return parar(MUITAS_ENTRADAS);
  const orcamento = orcamentoDeHashes(navegador !== null);
  consumidos.push(orcamento);
  if (!(await consumir(orcamento))) return parar(ORCAMENTO_ESGOTADO);
  const espera = navegador ? `entrar:navegador:${navegador}` : falhasDoNome(usuario);
  if (!(await consumirComEspera(espera))) return parar(SENHAS_ERRADAS_NO_NOME);

  let resposta: unknown;
  try {
    const cabecalhos = await headers();
    const api = autenticacao().api;
    resposta = porEmail
      ? await api.signInEmail({ body: { email: usuario, password: senha, rememberMe: preenchido.lembrar }, headers: cabecalhos })
      : await api.signInUsername({ body: { username: usuario, password: senha, rememberMe: preenchido.lembrar }, headers: cabecalhos });
  } catch (erro) {
    // Senha não conferiu: a falha fica nas contagens; só a vaga das entradas certas volta.
    await devolver(entradasDoDia);
    const codigo = codigoDoErro(erro);
    if (['INVALID_USERNAME_OR_PASSWORD', 'INVALID_EMAIL_OR_PASSWORD', 'INVALID_USERNAME', 'USERNAME_TOO_SHORT', 'USERNAME_TOO_LONG'].includes(codigo ?? '')) {
      return { erro: porEmail ? ENTRADA_POR_EMAIL_RECUSADA : ENTRADA_RECUSADA, ...preenchido };
    }
    registrarFalha('autenticacao', erro);
    return { erro: 'Não foi possível entrar agora. Tente de novo mais tarde.', ...preenchido };
  }

  // Senha certa: a vaga desta tentativa volta, e as esperas do nome e deste navegador são esquecidas. As
  // falhas reconhecidas de antes ficam no dia: zerá-las daria mais 20 a cada uma das 10 entradas certas.
  await devolver(...falhas);
  await zerarTentativas(...new Set([espera, falhasDoNome(usuario)]));
  if (resposta && typeof resposta === 'object' && 'twoFactorRedirect' in resposta) {
    // O navegador só é reconhecido depois do segundo fator (verificarCodigo).
    redirect(`/entrar/verificacao?para=${encodeURIComponent(destinoSeguro(campos.para))}` as never);
  }
  if (!porEmail) await reconhecerNavegador(usuario);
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
  // No app inteiro: 100 contas por dia, menos da metade da parte aberta do orçamento de hashes, para uma
  // onda de cadastros não tirar a vez de quem só quer entrar. E 20 tentativas por IP por hora que nunca
  // voltam: a senha vazada devolve as outras vagas, e cada uma custa uma consulta ao Have I Been Pwned.
  const ip = await ipDaRequisicao();
  const tentativas: Limite = [`cadastro:tentativa:ip:${ip}`, 20, HORA];
  const porHora: Limite = [`cadastro:ip:${ip}`, 3, HORA];
  const porDia: Limite = [`cadastro:ip-dia:${ip}`, 10, DIA];
  const nomesUsados: Limite = [`cadastro:nome-em-uso:ip:${ip}`, 10, HORA];
  const doApp: Limite = [`cadastro:app:${hojeNoFuso('America/Sao_Paulo')}`, 100, DIA];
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
  const hashes = orcamentoDeHashes(false);
  if (!(await consumir(hashes))) {
    await devolver(porHora, porDia, nomesUsados, doApp);
    return { erro: ORCAMENTO_ESGOTADO, ...preenchido };
  }

  try {
    const { codigos } = await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: usuario, senha }, headers: await headers() });
    await devolver(nomesUsados);
    // O nome como ele entra e aparece no Perfil, e não como foi digitado ("Ana.Lima" vira "ana.lima").
    const nome = normalizarNomeDeUsuario(usuario);
    await reconhecerNavegador(nome);
    return { codigos, usuario: nome };
  } catch (erro) {
    const codigo = codigoDoErro(erro);
    // Nome em uso para antes do hash, salvo quando outro cadastro simultâneo com o mesmo nome venceu
    // depois que os dois fizeram o hash: aí a vaga do orçamento fica gasta, senão pedidos em paralelo
    // fariam hashes de graça. Senha recusada também para antes do hash.
    if (codigo === 'USERNAME_IS_ALREADY_TAKEN' || codigo === 'NOME_EM_USO_DEPOIS_DO_HASH') {
      await devolver(porHora, porDia, doApp, ...(codigo === 'USERNAME_IS_ALREADY_TAKEN' ? [hashes] : []));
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
  // Quem chega ao hash já mostrou um código de recuperação válido: conta no orçamento reservado.
  const hashes = orcamentoDeHashes(true);
  if (!(await consumir(hashes))) {
    await devolver(...porNome);
    return { erro: ORCAMENTO_ESGOTADO, ...preenchido };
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
  // Senha nova: as esperas por senhas erradas naquele nome acabam, e o dono entra de qualquer navegador.
  await zerarTentativas(falhasDoNome(usuario));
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

  // O que protege o código é o bloqueio por conta do Better Auth (10 erros seguidos, 15 minutos) e o limite
  // de 5 por desafio; este, por IP, só atrasa quem tem as senhas de muitas contas. O código certo devolve a
  // vaga: atrás de um IP compartilhado, só os erros somam.
  const porConexao: Limite = [`2fa:ip:${await ipDaRequisicao()}`, 30, 15 * MINUTO];
  if (!(await consumir(porConexao))) return { erro: MUITAS_TENTATIVAS };
  let nomeDeUsuario: string | null | undefined;
  try {
    const api = autenticacao().api;
    const corpo = { body: { code: codigo }, headers: await headers() };
    const resposta = /^\d{6}$/.test(codigo) ? await api.verifyTOTP(corpo) : await api.verifyBackupCode(corpo);
    nomeDeUsuario = (resposta.user as { username?: string | null }).username;
  } catch (erro) {
    const codigoDoProblema = codigoDoErro(erro);
    // O desafio acabou (prazo ou códigos errados demais): só a senha abre outro.
    if (codigoDoProblema === 'INVALID_TWO_FACTOR_COOKIE' || codigoDoProblema === 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE') {
      return { erro: 'Esta verificação não vale mais. Entre de novo com a senha.' };
    }
    if (erro instanceof APIError && erro.status === 'TOO_MANY_REQUESTS') return { erro: MUITAS_TENTATIVAS };
    return { erro: 'Código incorreto ou expirado.' };
  }
  await devolver(porConexao);
  if (nomeDeUsuario) await reconhecerNavegador(nomeDeUsuario);
  redirect(destinoSeguro(campos.para) as never);
}
