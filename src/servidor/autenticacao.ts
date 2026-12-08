import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { haveIBeenPwned, twoFactor } from 'better-auth/plugins';
import { waitUntil } from '@vercel/functions';
import { and, eq, gt } from 'drizzle-orm';
import { ambiente } from './ambiente';
import { banco } from './banco/cliente';
import * as esquema from './banco/esquema';
import { prepararNovoUsuario } from './casos-de-uso/novo-usuario';
import { type Email, emailDeCadastroRepetido, emailDeConfirmacao, emailDeRedefinicao, enviarEmail, type ResultadoDoEnvio } from './email';
import { registrarFalha } from './registro';
import { gerarHashDeSenha, verificarSenha } from './senha';

const MINUTO = 60;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/**
 * O cadastro e o reenvio na entrada mostram o resultado do envio. O Better Auth chama o envio
 * em segundo plano e não devolve nada; a ação abre este contexto, e o próprio envio guarda
 * nele a promessa do resultado.
 */
const envios = new AsyncLocalStorage<{ resultado?: Promise<ResultadoDoEnvio> }>();

function enviarAcompanhado(email: Email): Promise<ResultadoDoEnvio> {
  const resultado = enviarEmail(email);
  const contexto = envios.getStore();
  if (contexto) contexto.resultado = resultado;
  return resultado;
}

/** Roda a operação e devolve o resultado do e-mail que ela mandou; null se não mandou nenhum ou se o envio falhou. */
export async function acompanharEnvio(operacao: () => Promise<unknown>): Promise<ResultadoDoEnvio | null> {
  const contexto: { resultado?: Promise<ResultadoDoEnvio> } = {};
  await envios.run(contexto, operacao);
  try {
    return (await contexto.resultado) ?? null;
  } catch (erro) {
    registrarFalha('e-mail', erro);
    return null;
  }
}

function criarAutenticacao() {
  const env = ambiente();
  return betterAuth({
    appName: 'MiNetworth',
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(banco(), {
      provider: 'pg',
      schema: {
        user: esquema.user,
        session: esquema.session,
        account: esquema.account,
        verification: esquema.verification,
        twoFactor: esquema.twoFactor,
        rateLimit: esquema.rateLimit,
      },
    }),
    emailAndPassword: {
      enabled: true,
      // Sem e-mail confirmado não há sessão. Com isso, o cadastro com e-mail já usado
      // responde igual a um cadastro novo e avisa o dono do e-mail, sem revelar a conta.
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      password: { hash: gerarHashDeSenha, verify: verificarSenha },
      resetPasswordTokenExpiresIn: HORA,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await enviarEmail(emailDeRedefinicao(user.email, url));
      },
      // Um link antigo, de um e-mail que outra pessoa leu, não troca a senha de novo. Apaga também
      // os registros de 2FA da entrada e de aparelho confiável, que a senha nova já invalida.
      onPasswordReset: async ({ user }) => {
        await banco().delete(esquema.verification).where(eq(esquema.verification.value, user.id));
      },
      onExistingUserSignUp: async ({ user }) => {
        await enviarAcompanhado(emailDeCadastroRepetido(user.email, `${env.BETTER_AUTH_URL}/entrar`));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      // O reenvio fica na ação de entrar, com intervalo de 5 minutos por e-mail.
      sendOnSignIn: false,
      // Quem abre o link não prova que sabe a senha: com sessão automática, um cadastro feito
      // por outra pessoa com o e-mail da vítima viraria uma conta que as duas usam.
      autoSignInAfterVerification: false,
      expiresIn: DIA,
      sendVerificationEmail: async ({ user, url }) => {
        await enviarAcompanhado(emailDeConfirmacao(user.email, url));
      },
    },
    // Tokens de redefinição e registros do 2FA gravados com hash: quem lê a tabela não recebe um
    // token válido. Links pedidos antes desta opção continuam valendo, porque o Better Auth também
    // procura o identificador sem hash.
    verification: { storeIdentifier: 'hashed' },
    session: {
      expiresIn: 14 * DIA,
      updateAge: DIA,
      // Trocar senha, desativar 2FA e excluir a conta exigem login recente.
      freshAge: 15 * MINUTO,
    },
    // Só os links dos e-mails (GET) chegam pela rota HTTP; os formulários são Server Actions,
    // limitadas em limite-de-taxa.ts.
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: MINUTO,
      max: 60,
    },
    user: {
      deleteUser: { enabled: true },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (usuario) => {
            await prepararNovoUsuario(usuario.id);
          },
        },
      },
    },
    advanced: {
      cookiePrefix: 'minetworth',
      useSecureCookies: env.NODE_ENV === 'production',
      // O e-mail sai depois da resposta: esperar a Resend só quando a conta existe revelaria,
      // pelo tempo, quem tem conta no pedido de nova senha. O cadastro espera pelo acompanharEnvio,
      // porque lá a conta nova e o e-mail já cadastrado mandam um e-mail cada.
      backgroundTasks: { handler: waitUntil },
    },
    // O logger padrão imprime o erro inteiro, e o do Drizzle traz os parâmetros da consulta
    // (token de redefinição, e-mail, nome).
    logger: {
      log: (nivel, mensagem, ...detalhes) => {
        // String(): há chamadas do Better Auth que passam o próprio erro como mensagem.
        console.error(`[better-auth] ${nivel}: ${String(mensagem).split('\nparams:')[0]}`);
        for (const detalhe of detalhes) if (detalhe instanceof Error) registrarFalha('better-auth', detalhe);
      },
    },
    plugins: [
      twoFactor({ issuer: 'MiNetworth' }),
      ...(process.env.VERIFICAR_SENHA_VAZADA === 'nao'
        ? []
        : [
            haveIBeenPwned({
              customPasswordCompromisedMessage:
                'Essa senha já apareceu em vazamentos de dados públicos. Escolha outra.',
            }),
          ]),
      nextCookies(),
    ],
  });
}

type Autenticacao = ReturnType<typeof criarAutenticacao>;

// Por módulo, e não no globalThis: em desenvolvimento a recarga do módulo traz a configuração
// nova, e o contexto de `envios` é sempre o da mesma cópia do módulo que criou a instância.
let instancia: Autenticacao | undefined;

/** Instância criada no primeiro uso, depois que o ambiente já pode ser validado. */
export function autenticacao(): Autenticacao {
  instancia ??= criarAutenticacao();
  return instancia;
}

const PRAZO_DA_ATIVACAO_DO_2FA = 10 * MINUTO;
const ativacaoPendente = (usuarioId: string) => `2fa-pendente:${usuarioId}`;

/**
 * O Better Auth ativa qualquer segredo de 2FA ainda não confirmado, sem olhar a idade. Esta marca
 * dá 10 minutos para confirmar; depois, é preciso gerar outro segredo, o que pede a senha.
 */
export async function registrarAtivacaoDoDoisFatores(usuarioId: string): Promise<void> {
  const identifier = ativacaoPendente(usuarioId);
  await banco().delete(esquema.verification).where(eq(esquema.verification.identifier, identifier));
  await banco()
    .insert(esquema.verification)
    .values({ id: crypto.randomUUID(), identifier, value: usuarioId, expiresAt: new Date(Date.now() + PRAZO_DA_ATIVACAO_DO_2FA * 1000) });
}

export async function ativacaoDoDoisFatoresNoPrazo(usuarioId: string): Promise<boolean> {
  const [linha] = await banco()
    .select({ id: esquema.verification.id })
    .from(esquema.verification)
    .where(and(eq(esquema.verification.identifier, ativacaoPendente(usuarioId)), gt(esquema.verification.expiresAt, new Date())));
  return Boolean(linha);
}

export async function encerrarAtivacaoDoDoisFatores(usuarioId: string): Promise<void> {
  await banco().delete(esquema.verification).where(eq(esquema.verification.identifier, ativacaoPendente(usuarioId)));
}
