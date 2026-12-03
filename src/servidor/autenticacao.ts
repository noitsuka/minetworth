import 'server-only';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { haveIBeenPwned, twoFactor } from 'better-auth/plugins';
import { ambiente } from './ambiente';
import { banco } from './banco/cliente';
import * as esquema from './banco/esquema';
import { prepararNovoUsuario } from './casos-de-uso/novo-usuario';
import { emailDeCadastroRepetido, emailDeConfirmacao, emailDeRedefinicao, enviarEmail } from './email';
import { gerarHashDeSenha, verificarSenha } from './senha';

const MINUTO = 60;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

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
        await enviarEmail(emailDeRedefinicao(user.email, user.name, url));
      },
      onExistingUserSignUp: async ({ user }) => {
        await enviarEmail(emailDeCadastroRepetido(user.email, user.name, `${env.BETTER_AUTH_URL}/entrar`));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: DIA,
      sendVerificationEmail: async ({ user, url }) => {
        await enviarEmail(emailDeConfirmacao(user.email, user.name, url));
      },
    },
    session: {
      expiresIn: 14 * DIA,
      updateAge: DIA,
      // Trocar senha, desativar 2FA e excluir a conta exigem login recente.
      freshAge: 15 * MINUTO,
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: MINUTO,
      max: 60,
      customRules: {
        '/sign-in/email': { window: MINUTO, max: 5 },
        '/sign-up/email': { window: HORA, max: 5 },
        '/request-password-reset': { window: HORA, max: 5 },
        '/reset-password': { window: HORA, max: 10 },
        '/send-verification-email': { window: HORA, max: 5 },
        '/two-factor/verify-totp': { window: MINUTO, max: 5 },
        '/two-factor/verify-backup-code': { window: MINUTO, max: 5 },
      },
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

const global = globalThis as typeof globalThis & { autenticacaoMiNetworth?: Autenticacao };

/** Instância criada no primeiro uso, depois que o ambiente já pode ser validado. */
export function autenticacao(): Autenticacao {
  global.autenticacaoMiNetworth ??= criarAutenticacao();
  return global.autenticacaoMiNetworth;
}
