import 'server-only';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { haveIBeenPwned, twoFactor, username } from 'better-auth/plugins';
import { and, eq, gt } from 'drizzle-orm';
import { ambiente } from './ambiente';
import { banco } from './banco/cliente';
import * as esquema from './banco/esquema';
import { prepararNovoUsuario } from './casos-de-uso/novo-usuario';
import { CAMINHO_DA_REDEFINICAO, CAMINHO_DO_CADASTRO, contaPorUsuario } from './conta-por-usuario';
import { erroDeFormato, nomeDeExibicao, normalizarNomeDeUsuario, TAMANHO_MAXIMO_DO_NOME, TAMANHO_MINIMO_DO_NOME } from './nome-de-usuario';
import { registrarFalha } from './registro';
import { gerarHashDeSenha, verificarSenha } from './senha';

const MINUTO = 60;
const DIA = 24 * 60 * MINUTO;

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
      },
    }),
    emailAndPassword: {
      // Ligado só para a entrada das contas antigas por e-mail e para a troca de senha logado.
      // Ninguém cadastra por e-mail: o cadastro é o endpoint de conta-por-usuario.ts.
      enabled: true,
      disableSignUp: true,
      // O app não manda e-mail: não há como confirmar endereço, e a conta antiga entra sem isso.
      requireEmailVerification: false,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      password: { hash: gerarHashDeSenha, verify: verificarSenha },
    },
    // Registros do 2FA gravados com hash: quem lê a tabela não recebe um identificador válido.
    verification: { storeIdentifier: 'hashed' },
    session: {
      expiresIn: 14 * DIA,
      updateAge: DIA,
      // Só a escolha de nome da conta antiga exige login recente (freshSessionMiddleware). Trocar a senha,
      // desativar o 2FA e excluir a conta pedem a senha atual: o Better Auth confere o freshAge na exclusão só sem senha.
      freshAge: 15 * MINUTO,
    },
    // Nenhuma rota HTTP do Better Auth fica exposta (não há /api/auth): todo pedido chega por Server
    // Action, com os limites de limite-de-taxa.ts. O limitador dele só vale para essas rotas.
    rateLimit: { enabled: false },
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
    // O logger padrão imprime o erro inteiro, e o do Drizzle traz os parâmetros da consulta
    // (hash de senha, verificador, nome).
    logger: {
      log: (nivel, mensagem, ...detalhes) => {
        // String(): há chamadas do Better Auth que passam o próprio erro como mensagem.
        console.error(`[better-auth] ${nivel}: ${String(mensagem).split('\nparams:')[0]}`);
        for (const detalhe of detalhes) if (detalhe instanceof Error) registrarFalha('better-auth', detalhe);
      },
    },
    plugins: [
      // Entrada por /sign-in/username. O validador olha só o formato: um nome que entrar depois na lista
      // de proibidos não tranca a conta que já o usa. As listas valem no cadastro (conta-por-usuario.ts).
      username({
        minUsernameLength: TAMANHO_MINIMO_DO_NOME,
        maxUsernameLength: TAMANHO_MAXIMO_DO_NOME,
        usernameNormalization: normalizarNomeDeUsuario,
        displayUsernameNormalization: nomeDeExibicao,
        usernameValidator: (nome) => erroDeFormato(nome) === null,
        validationOrder: { username: 'post-normalization', displayUsername: 'post-normalization' },
      }),
      twoFactor({ issuer: 'MiNetworth' }),
      contaPorUsuario(),
      ...(process.env.VERIFICAR_SENHA_VAZADA === 'nao'
        ? []
        : [
            haveIBeenPwned({
              // O plugin confere a senha no hash, só nos caminhos listados: os do cadastro e da recuperação
              // por código, e a troca de senha logado.
              paths: [CAMINHO_DO_CADASTRO, CAMINHO_DA_REDEFINICAO, '/change-password'],
              customPasswordCompromisedMessage: 'Essa senha já apareceu em vazamentos de dados públicos. Escolha outra.',
            }),
          ]),
      nextCookies(),
    ],
  });
}

type Autenticacao = ReturnType<typeof criarAutenticacao>;

// Por módulo, e não no globalThis: em desenvolvimento a recarga do módulo traz a configuração nova.
let instancia: Autenticacao | undefined;

/** Instância criada no primeiro uso, depois que o ambiente já pode ser validado. */
export function autenticacao(): Autenticacao {
  instancia ??= criarAutenticacao();
  return instancia;
}

/**
 * O Better Auth põe o e-mail da conta no rótulo que o app autenticador mostra; a MiNetworth não guarda
 * e-mail e usa o nome de usuário. Só o rótulo muda: o segredo e os parâmetros seguem como vieram.
 */
export function rotularUriDoAutenticador(totpURI: string, nomeDeUsuario: string): string {
  const { search } = new URL(totpURI);
  return `otpauth://totp/${encodeURIComponent('MiNetworth')}:${encodeURIComponent(nomeDeUsuario)}${search}`;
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
