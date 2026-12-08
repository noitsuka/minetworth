import 'server-only';
import { base32 } from '@better-auth/utils/base32';
import { createOTP } from '@better-auth/utils/otp';
import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint, freshSessionMiddleware, sessionMiddleware } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto';
import { USERNAME_ERROR_CODES } from 'better-auth/plugins';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { banco } from './banco/cliente';
import { account, session, twoFactor, user, verification } from './banco/esquema';
import type { Banco } from './banco/transacao';
import { codigoDisponivel, contarCodigosRestantes, gastarCodigo, normalizarCodigo, substituirCodigos, verificadorDoCodigo } from './codigos-de-recuperacao';
import { nomeDeExibicao, normalizarNomeDeUsuario, validarNomeDeUsuario } from './nome-de-usuario';

/*
 * Cadastro por nome de usuário e recuperação por código, sem e-mail. O Better Auth só cadastra pela
 * rota de e-mail (/sign-up/email exige z.email()) e não tem recuperação por código; o resto vem dele:
 * hash da senha (com o haveIBeenPwned, que reconhece estes caminhos), criação do usuário com os
 * hooks, sessão e cookie. Os endpoints são SERVER_ONLY: só as Server Actions chegam a eles, por
 * auth.api, e o roteador HTTP do Better Auth não os registra.
 */

export const CAMINHO_DO_CADASTRO = '/conta-por-usuario/criar';
export const CAMINHO_DA_REDEFINICAO = '/conta-por-usuario/redefinir';

/** Data de vigência dos textos em /termos e /privacidade. Mudou o texto de forma relevante, muda a data. */
export const VERSAO_DOS_TERMOS = '2026-12-08';
export const VERSAO_DA_POLITICA = '2026-12-08';

const ERROS = {
  // Uma resposta só para conta inexistente e código errado ou gasto: o tempo e o texto não dizem se o nome existe.
  RECUPERACAO_RECUSADA: { code: 'RECUPERACAO_RECUSADA', message: 'Recovery data did not match' },
  // Código de recuperação certo e segundo fator ausente ou errado. Só a ação vê a diferença: ela conta
  // essas falhas por nome de usuário e mostra a mesma mensagem da recusa acima.
  SEGUNDO_FATOR_RECUSADO: { code: 'SEGUNDO_FATOR_RECUSADO', message: 'Recovery data did not match' },
  // Tudo conferiu, o hash foi feito, e outro pedido simultâneo gastou o código antes. A ação não
  // devolve a vaga da cota de hashes: senão pedidos em paralelo fariam hashes de graça.
  RECUSADA_DEPOIS_DO_HASH: { code: 'RECUSADA_DEPOIS_DO_HASH', message: 'Recovery data did not match' },
  // Dois cadastros simultâneos com o mesmo nome passaram pela checagem e fizeram o hash; o hook do plugin
  // username ou o UNIQUE barrou o segundo. Mesma mensagem do nome em uso; a ação não devolve a vaga dos hashes.
  NOME_EM_USO_DEPOIS_DO_HASH: { code: 'NOME_EM_USO_DEPOIS_DO_HASH', message: 'Username is already taken. Please try another.' },
  CONTA_JA_TEM_NOME: { code: 'CONTA_JA_TEM_NOME', message: 'Account already has a username' },
} as const;

const bancoDaAplicacao = () => banco() as unknown as Banco;

/** Mesmo limite e mesmos códigos de erro do Better Auth (assertPasswordNotTooShort, que ele não exporta). */
function conferirTamanhoDaSenha({ minPasswordLength, maxPasswordLength }: { minPasswordLength: number; maxPasswordLength: number }, senha: string) {
  if (senha.length < minPasswordLength) throw APIError.from('BAD_REQUEST', { code: 'PASSWORD_TOO_SHORT', message: 'Password too short' });
  if (senha.length > maxPasswordLength) throw APIError.from('BAD_REQUEST', { code: 'PASSWORD_TOO_LONG', message: 'Password too long' });
}

/** Nome já usado por outra conta, também quando dois cadastros simultâneos passam pela checagem e só o UNIQUE barra. */
function nomeEmUso(erro: unknown): boolean {
  const causa = (erro as { cause?: { code?: string; constraint?: string } } | null)?.cause ?? (erro as { code?: string; constraint?: string } | null);
  return causa?.code === '23505' && causa.constraint === 'user_username_unique';
}

const nomeJaUsado = () => APIError.from('BAD_REQUEST', USERNAME_ERROR_CODES.USERNAME_IS_ALREADY_TAKEN);

function conferirNomeNovo(texto: string): { nome: string; exibicao: string } {
  const nome = normalizarNomeDeUsuario(texto);
  if (validarNomeDeUsuario(nome)) throw APIError.from('BAD_REQUEST', USERNAME_ERROR_CODES.INVALID_USERNAME);
  return { nome, exibicao: nomeDeExibicao(texto) };
}

type TrocaDosCodigosDoDoisFatores = { id: string; antes: string; depois: string };

/**
 * Confere o código do app autenticador ou um código de recuperação do 2FA, com as funções e o
 * formato de armazenamento do plugin twoFactor (segredo e códigos cifrados com symmetricEncrypt).
 * Não grava nada: o código do 2FA usado só é gasto na transação da troca de senha.
 */
async function conferirSegundoFator(
  chave: Parameters<typeof symmetricDecrypt>[0]['key'],
  usuarioId: string,
  informado: string | undefined,
): Promise<{ troca?: TrocaDosCodigosDoDoisFatores } | null> {
  if (!informado) return null;
  const [registro] = await bancoDaAplicacao().select().from(twoFactor).where(eq(twoFactor.userId, usuarioId));
  if (!registro || registro.verified === false) return null;

  if (/^\d{6}$/.test(informado)) {
    const guardado = await symmetricDecrypt({ key: chave, data: registro.secret });
    // Mesma leitura do decryptTOTPSecret do Better Auth, que não é exportado: segredo importado vem como "base32:...".
    const segredo = guardado.startsWith('base32:') ? base32.decode(guardado.slice(7).toUpperCase()) : guardado;
    return (await createOTP(segredo, { digits: 6, period: 30 }).verify(informado)) ? {} : null;
  }

  const codigos = JSON.parse(await symmetricDecrypt({ key: chave, data: registro.backupCodes })) as string[];
  if (!codigos.includes(informado)) return null;
  const depois = await symmetricEncrypt({ key: chave, data: JSON.stringify(codigos.filter((c) => c !== informado)) });
  return { troca: { id: registro.id, antes: registro.backupCodes, depois } };
}

export const contaPorUsuario = () =>
  ({
    id: 'conta-por-usuario',
    endpoints: {
      /** Cria a conta sem e-mail, abre a sessão e devolve os códigos de recuperação, que só aparecem aqui. */
      criarContaPorUsuario: createAuthEndpoint(
        CAMINHO_DO_CADASTRO,
        { method: 'POST', body: z.object({ nomeDeUsuario: z.string(), senha: z.string() }), metadata: { SERVER_ONLY: true } },
        async (ctx) => {
          const { nome, exibicao } = conferirNomeNovo(ctx.body.nomeDeUsuario);
          conferirTamanhoDaSenha(ctx.context.password.config, ctx.body.senha);
          // Antes do hash: nome usado não gasta um scrypt de 128 MiB nem uma consulta ao Have I Been Pwned.
          const [existente] = await bancoDaAplicacao().select({ id: user.id }).from(user).where(eq(user.username, nome));
          if (existente) throw nomeJaUsado();
          const hash = await ctx.context.password.hash(ctx.body.senha);

          let criado;
          try {
            // O tipo do Better Auth pede e-mail; na MiNetworth ele fica vazio (migração 0006). O hook
            // do plugin username confere o nome de novo e normaliza; o databaseHooks prepara categorias.
            criado = await ctx.context.internalAdapter.createUser(
              { name: exibicao, username: nome, displayUsername: exibicao } as unknown as Parameters<typeof ctx.context.internalAdapter.createUser>[0],
              { method: 'nome-de-usuario-e-senha' },
            );
          } catch (erro) {
            const codigo = erro instanceof APIError ? (erro.body as { code?: string } | undefined)?.code : undefined;
            if (nomeEmUso(erro) || codigo === 'USERNAME_IS_ALREADY_TAKEN') throw APIError.from('BAD_REQUEST', ERROS.NOME_EM_USO_DEPOIS_DO_HASH);
            throw erro;
          }
          try {
            await ctx.context.internalAdapter.linkAccount({ userId: criado.id, providerId: 'credential', accountId: criado.id, password: hash });
            // Registro do aceite dos termos: qual versão de cada texto valia quando a pessoa criou a conta.
            await bancoDaAplicacao()
              .update(user)
              .set({ versaoDosTermos: VERSAO_DOS_TERMOS, versaoDaPolitica: VERSAO_DA_POLITICA, termosAceitosEm: new Date() })
              .where(eq(user.id, criado.id));
            const codigos = await substituirCodigos(criado.id);
            const sessao = await ctx.context.internalAdapter.createSession(criado.id);
            await setSessionCookie(ctx, { session: sessao, user: criado });
            return ctx.json({ codigos });
          } catch (erro) {
            // O adaptador roda sem transação: sem senha, aceite, códigos ou sessão, a conta não serviria e prenderia o nome.
            await ctx.context.internalAdapter.deleteUser(criado.id).catch(() => {});
            throw erro;
          }
        },
      ),

      /** Troca todos os códigos de recuperação; exige a senha atual. */
      gerarCodigosDeRecuperacao: createAuthEndpoint(
        '/conta-por-usuario/gerar-codigos',
        { method: 'POST', body: z.object({ password: z.string() }), use: [sessionMiddleware], metadata: { SERVER_ONLY: true } },
        async (ctx) => {
          await ctx.context.password.checkPassword(ctx.context.session.user.id, ctx);
          return ctx.json({ codigos: await substituirCodigos(ctx.context.session.user.id) });
        },
      ),

      /**
       * Conta antiga, de e-mail, escolhe o nome de usuário. A sessão precisa ser recente (freshAge):
       * quem chega aqui acabou de provar a senha e, se houver, o 2FA. O e-mail sai da conta na mesma
       * gravação, e os códigos de recuperação nascem com o nome.
       */
      escolherNomeDeUsuario: createAuthEndpoint(
        '/conta-por-usuario/escolher-nome',
        { method: 'POST', body: z.object({ nomeDeUsuario: z.string() }), use: [freshSessionMiddleware], metadata: { SERVER_ONLY: true } },
        async (ctx) => {
          const { nome, exibicao } = conferirNomeNovo(ctx.body.nomeDeUsuario);
          const usuarioId = ctx.context.session.user.id;
          try {
            const codigos = await bancoDaAplicacao().transaction(async (tx) => {
              const atualizados = await tx
                .update(user)
                .set({ username: nome, displayUsername: exibicao, email: null, emailVerified: false, updatedAt: new Date() })
                .where(and(eq(user.id, usuarioId), isNull(user.username)))
                .returning({ id: user.id });
              if (atualizados.length === 0) throw APIError.from('BAD_REQUEST', ERROS.CONTA_JA_TEM_NOME);
              return substituirCodigos(usuarioId, tx);
            });
            return ctx.json({ codigos });
          } catch (erro) {
            if (nomeEmUso(erro)) throw nomeJaUsado();
            throw erro;
          }
        },
      ),

      /**
       * Nova senha com um código de recuperação. Com 2FA ativo, exige também o código do app ou um
       * código de recuperação do 2FA, conferido antes de gastar qualquer coisa. Na mesma transação:
       * gasta o código, troca a senha, encerra todas as sessões e esquece os aparelhos confiáveis do
       * 2FA. O 2FA continua ligado, e nenhuma sessão é aberta.
       */
      redefinirSenhaComCodigo: createAuthEndpoint(
        CAMINHO_DA_REDEFINICAO,
        {
          method: 'POST',
          body: z.object({ nomeDeUsuario: z.string(), codigo: z.string(), senha: z.string(), segundoFator: z.string().optional() }),
          metadata: { SERVER_ONLY: true },
        },
        async (ctx) => {
          const recusada = () => APIError.from('UNAUTHORIZED', ERROS.RECUPERACAO_RECUSADA);
          conferirTamanhoDaSenha(ctx.context.password.config, ctx.body.senha);
          const codigo = normalizarCodigo(ctx.body.codigo);
          const [conta] = await bancoDaAplicacao()
            .select({ id: user.id, doisFatores: user.twoFactorEnabled })
            .from(user)
            .where(eq(user.username, normalizarNomeDeUsuario(ctx.body.nomeDeUsuario)));
          // Com ou sem conta, o mesmo trabalho: um HMAC e uma consulta. O tempo não diz se o nome existe.
          const usuarioId = conta?.id ?? 'conta-inexistente';
          const verificador = verificadorDoCodigo(usuarioId, codigo ?? '');
          const disponivel = await codigoDisponivel(usuarioId, verificador);
          if (!conta || !codigo || !disponivel) throw recusada();

          let troca: TrocaDosCodigosDoDoisFatores | undefined;
          if (conta.doisFatores) {
            const segundo = await conferirSegundoFator(ctx.context.secretConfig, conta.id, ctx.body.segundoFator);
            if (!segundo) throw APIError.from('UNAUTHORIZED', ERROS.SEGUNDO_FATOR_RECUSADO);
            troca = segundo.troca;
          }
          // Senha vazada é recusada aqui, antes de gastar o código.
          const hash = await ctx.context.password.hash(ctx.body.senha);

          const recusadaDepoisDoHash = () => APIError.from('UNAUTHORIZED', ERROS.RECUSADA_DEPOIS_DO_HASH);
          const restantes = await bancoDaAplicacao().transaction(async (tx) => {
            if (!(await gastarCodigo(tx, conta.id, verificador))) throw recusadaDepoisDoHash();
            if (troca) {
              const trocados = await tx
                .update(twoFactor)
                .set({ backupCodes: troca.depois })
                .where(and(eq(twoFactor.id, troca.id), eq(twoFactor.backupCodes, troca.antes)))
                .returning({ id: twoFactor.id });
              // Outro pedido gastou o mesmo código do 2FA no meio do caminho.
              if (trocados.length === 0) throw recusadaDepoisDoHash();
            }
            const contas = await tx
              .update(account)
              .set({ password: hash, updatedAt: new Date() })
              .where(and(eq(account.userId, conta.id), eq(account.providerId, 'credential')))
              .returning({ id: account.id });
            if (contas.length === 0) throw recusadaDepoisDoHash();
            await tx.delete(session).where(eq(session.userId, conta.id));
            // Aparelhos confiáveis e desafios de 2FA em andamento: no Better Auth, value é o id do usuário.
            await tx.delete(verification).where(eq(verification.value, conta.id));
            return contarCodigosRestantes(conta.id, tx);
          });
          return ctx.json({ restantes });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
