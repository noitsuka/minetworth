import { base32 } from '@better-auth/utils/base32';
import { createOTP } from '@better-auth/utils/otp';
import { APIError } from 'better-auth/api';
import { symmetricEncrypt } from 'better-auth/crypto';
import { and, eq, isNotNull } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { autenticacao } from './autenticacao';
import { comoUsuario, criarBancoDeTeste } from './banco/banco-de-teste';
import { account, categoria, codigoDeRecuperacao, conta as contaFinanceira, session, twoFactor, user, verification } from './banco/esquema';
import type { Banco } from './banco/transacao';
import { criarConta } from './casos-de-uso/contas';
import { VERSAO_DA_POLITICA, VERSAO_DOS_TERMOS } from './conta-por-usuario';
import { gerarHashDeSenha } from './senha';

// A configuração real do Better Auth (autenticacao.ts), com o plugin de conta por nome de usuário,
// contra um PGlite com as migrações. Cada cadastro e cada entrada fazem um scrypt de ~0,3 s.
const bd = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('VERIFICAR_SENHA_VAZADA', 'nao');
  return { atual: undefined as unknown };
});
vi.mock('./banco/cliente', async () => {
  const { emTransacaoDoUsuario } = await import('./banco/transacao');
  return {
    banco: () => bd.atual,
    comUsuario: (usuarioId: string, operacao: Parameters<typeof emTransacaoDoUsuario>[2]) => emTransacaoDoUsuario(bd.atual as Banco, usuarioId, operacao),
  };
});

let banco: Banco;
let encerrar: () => Promise<void>;
let n = 0;
const novoNome = (prefixo = 'pessoa') => `${prefixo}${Date.now().toString(36)}${n++}`;
const SENHA = 'lampada verde no corredor';
const NOVA_SENHA = 'janela azul sobre a ponte';
const api = () => autenticacao().api;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  bd.atual = banco;
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await encerrar();
});
afterEach(() => vi.restoreAllMocks());

const cookieDaSessao = (cabecalhos: Headers) => cabecalhos.get('set-cookie')?.match(/minetworth\.session_token=[^;]+/)?.[0];
const comCookie = (cookie: string) => new Headers({ cookie });

async function cadastrar(nomeDeUsuario: string, senha = SENHA) {
  const { headers, response } = await api().criarContaPorUsuario({ body: { nomeDeUsuario, senha }, returnHeaders: true });
  return { codigos: response.codigos, cookie: cookieDaSessao(headers)! };
}

async function idDe(nomeDeUsuario: string) {
  const [linha] = await banco.select({ id: user.id }).from(user).where(eq(user.username, nomeDeUsuario.toLowerCase()));
  return linha!.id;
}

async function entrar(nomeDeUsuario: string, senha: string) {
  const { headers, response } = await api().signInUsername({ body: { username: nomeDeUsuario, password: senha }, returnHeaders: true });
  return { resposta: response as Record<string, unknown>, cookie: cookieDaSessao(headers) };
}

const redefinir = (body: { nomeDeUsuario: string; codigo: string; senha?: string; segundoFator?: string }) =>
  api().redefinirSenhaComCodigo({ body: { senha: NOVA_SENHA, ...body } });

/** O erro como a ação o recebe: status, código e mensagem. */
async function erroDe(promessa: Promise<unknown>) {
  const erro = await promessa.then(
    () => null,
    (e: unknown) => e,
  );
  expect(erro).toBeInstanceOf(APIError);
  const { status, body } = erro as APIError;
  return { status, code: body?.code, message: body?.message };
}

const restantes = async (usuarioId: string) =>
  (await banco.select().from(codigoDeRecuperacao).where(eq(codigoDeRecuperacao.usuarioId, usuarioId))).filter((c) => c.usadoEm === null).length;

describe('cadastro por nome de usuário', () => {
  it('cria a conta sem e-mail, com senha em scrypt, abre a sessão e devolve 10 códigos que o banco não guarda', async () => {
    const digitado = novoNome('Marina.');
    const { codigos, cookie } = await cadastrar(`  ${digitado} `);

    const [conta] = await banco.select().from(user).where(eq(user.username, digitado.toLowerCase()));
    expect(conta).toMatchObject({ email: null, emailVerified: false, displayUsername: digitado, name: digitado });
    const [credencial] = await banco.select().from(account).where(eq(account.userId, conta!.id));
    expect(credencial).toMatchObject({ providerId: 'credential', accountId: conta!.id });
    expect(credencial!.password).toMatch(/^scrypt\$/);

    expect(codigos).toHaveLength(10);
    for (const c of codigos) expect(c).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    expect(new Set(codigos).size).toBe(10);
    const guardados = await banco.select().from(codigoDeRecuperacao).where(eq(codigoDeRecuperacao.usuarioId, conta!.id));
    expect(guardados).toHaveLength(10);
    const tudoGuardado = JSON.stringify(guardados);
    for (const c of codigos) {
      expect(tudoGuardado).not.toContain(c);
      expect(tudoGuardado).not.toContain(c.replace(/-/g, ''));
    }

    const sessao = await api().getSession({ headers: comCookie(cookie) });
    expect(sessao?.user).toMatchObject({ id: conta!.id, username: digitado.toLowerCase() });
    // O databaseHooks preparou as categorias, como no cadastro antigo.
    expect(await banco.select().from(categoria).where(eq(categoria.usuarioId, conta!.id))).not.toHaveLength(0);
  });

  it('registra na conta a versão dos termos e da política em vigor e a hora do cadastro, sem que a sessão os exponha', async () => {
    const antes = Date.now();
    const nome = novoNome('termos');
    const { cookie } = await cadastrar(nome);
    const [conta] = await banco.select().from(user).where(eq(user.username, nome));
    expect(conta).toMatchObject({ versaoDosTermos: VERSAO_DOS_TERMOS, versaoDaPolitica: VERSAO_DA_POLITICA });
    expect(VERSAO_DOS_TERMOS).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(conta!.termosAceitosEm!.getTime()).toBeGreaterThanOrEqual(antes - 1000);
    expect(conta!.termosAceitosEm!.getTime()).toBeLessThanOrEqual(Date.now());
    // O Better Auth só devolve as colunas que conhece.
    expect(Object.keys((await api().getSession({ headers: comCookie(cookie) }))!.user)).not.toContain('versaoDosTermos');
  });

  it('se o cadastro falha depois de criar o usuário, não sobra conta sem aceite registrado', async () => {
    const nome = novoNome('falha');
    const { internalAdapter } = await autenticacao().$context;
    vi.spyOn(internalAdapter, 'createSession').mockRejectedValueOnce(new Error('banco caiu'));
    await expect(api().criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: SENHA } })).rejects.toThrow();
    expect(await banco.select().from(user).where(eq(user.username, nome))).toHaveLength(0);
  });

  it('nome já usado, em qualquer caixa, é recusado sem criar outra conta', async () => {
    const nome = novoNome('bruna');
    await cadastrar(nome);
    expect(await erroDe(cadastrar(nome.toUpperCase()))).toMatchObject({ code: 'USERNAME_IS_ALREADY_TAKEN' });
    const contas = await banco.select().from(user).where(eq(user.username, nome));
    expect(contas).toHaveLength(1);
  });

  it('dois cadastros simultâneos com o mesmo nome: um cria, o outro recebe nome em uso com o código de quem já fez o hash', async () => {
    const nome = novoNome('dupla');
    const resultados = await Promise.allSettled([cadastrar(nome), cadastrar(nome.toUpperCase())]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const recusa = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    // Os dois passaram pela checagem antes do hash; quem perde não pode devolver a vaga do orçamento de hashes.
    expect((recusa.reason as APIError).body).toMatchObject({ code: 'NOME_EM_USO_DEPOIS_DO_HASH', message: 'Username is already taken. Please try another.' });
    expect(await banco.select().from(user).where(eq(user.username, nome))).toHaveLength(1);
  }, 20_000);

  it('na corrida que passa pela checagem, o UNIQUE do banco barra o segundo, com o erro que o plugin traduz para nome em uso', async () => {
    const nome = novoNome('corrida');
    await cadastrar(nome);
    // O mesmo create do adaptador que o createUser usa, sem a checagem do hook do plugin username.
    const { adapter } = await autenticacao().$context;
    const erro = await adapter.create({ model: 'user', data: { name: 'x', username: nome, emailVerified: false } }).catch((e: unknown) => e);
    const causa = ((erro as { cause?: unknown }).cause ?? erro) as { code?: string; constraint?: string };
    expect(causa).toMatchObject({ code: '23505', constraint: 'user_username_unique' });
  });

  it('o servidor confere o nome e a senha de novo, mesmo chamado sem a ação', async () => {
    for (const nome of ['admin', 'ab', 'joão', 'minetworth.oficial']) {
      expect(await erroDe(cadastrar(nome))).toMatchObject({ code: 'INVALID_USERNAME' });
    }
    expect(await erroDe(cadastrar(novoNome(), 'curta'))).toMatchObject({ code: 'PASSWORD_TOO_SHORT' });
    expect(await erroDe(cadastrar(novoNome(), 'x'.repeat(129)))).toMatchObject({ code: 'PASSWORD_TOO_LONG' });
  });

  it('não tem rota HTTP: o roteador do Better Auth não conhece os caminhos do plugin', async () => {
    const pedir = (caminho: string) =>
      autenticacao().handler(
        new Request(`http://localhost:3000/api/auth${caminho}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
          body: JSON.stringify({ nomeDeUsuario: novoNome(), senha: SENHA, username: novoNome(), password: SENHA }),
        }),
      );
    // Controle: uma rota do Better Auth existe no mesmo endereço base e responde outra coisa.
    expect((await pedir('/sign-in/username')).status).not.toBe(404);
    for (const caminho of ['criar', 'redefinir', 'gerar-codigos', 'escolher-nome']) {
      expect((await pedir(`/conta-por-usuario/${caminho}`)).status).toBe(404);
    }
  });
});

describe('entrada, saída e sessão', () => {
  it('entra com o nome em qualquer caixa; senha errada e nome inexistente dão a mesma resposta', async () => {
    const nome = novoNome('carla');
    await cadastrar(nome);
    expect((await entrar(nome.toUpperCase(), SENHA)).cookie).toBeDefined();

    const senhaErrada = await erroDe(entrar(nome, 'outra senha qualquer'));
    const semConta = await erroDe(entrar(novoNome('ninguem'), SENHA));
    expect(senhaErrada).toEqual(semConta);
    expect(senhaErrada.code).toBe('INVALID_USERNAME_OR_PASSWORD');
  });

  it('sair apaga a sessão, e a sessão vencida não vale', async () => {
    const nome = novoNome('davi');
    const { cookie } = await cadastrar(nome);
    await api().signOut({ headers: comCookie(cookie) });
    expect(await api().getSession({ headers: comCookie(cookie) })).toBeNull();

    const outra = (await entrar(nome, SENHA)).cookie!;
    expect(await api().getSession({ headers: comCookie(outra) })).not.toBeNull();
    await banco.update(session).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(session.userId, await idDe(nome)));
    expect(await api().getSession({ headers: comCookie(outra) })).toBeNull();
  });
});

describe('rotas do Better Auth que o app usa, com o e-mail vazio', () => {
  it('troca de senha, encerrar outras sessões, desativar 2FA e excluir a conta funcionam', async () => {
    const nome = novoNome('rotas');
    const { cookie: primeira } = await cadastrar(nome);
    const segunda = (await entrar(nome, SENHA)).cookie!;
    const usuarioId = await idDe(nome);

    await api().revokeOtherSessions({ headers: comCookie(segunda) });
    expect(await api().getSession({ headers: comCookie(primeira) })).toBeNull();

    const { headers } = await api().changePassword({
      body: { currentPassword: SENHA, newPassword: NOVA_SENHA, revokeOtherSessions: true },
      headers: comCookie(segunda),
      returnHeaders: true,
    });
    const depoisDaTroca = cookieDaSessao(headers)!;

    const ativacao = await api().enableTwoFactor({ body: { password: NOVA_SENHA }, headers: comCookie(depoisDaTroca) });
    if (ativacao.method !== 'totp') throw new Error('Sem TOTP.');
    const totp = createOTP(base32.decode(new URL(ativacao.totpURI).searchParams.get('secret')!), { digits: 6, period: 30 });
    // Ativar o 2FA troca a sessão por outra (replaceSession do plugin): o cookie novo vem nesta resposta.
    const ativado = await api().verifyTOTP({ body: { code: await totp.totp() }, headers: comCookie(depoisDaTroca), returnHeaders: true });
    const comDoisFatores = cookieDaSessao(ativado.headers)!;
    const desativado = await api().disableTwoFactor({ body: { password: NOVA_SENHA }, headers: comCookie(comDoisFatores), returnHeaders: true });
    expect(desativado.response).toEqual({ status: true });

    await api().deleteUser({ body: { password: NOVA_SENHA }, headers: comCookie(cookieDaSessao(desativado.headers)!) });
    expect(await banco.select().from(user).where(eq(user.id, usuarioId))).toHaveLength(0);
    expect(await banco.select().from(codigoDeRecuperacao).where(eq(codigoDeRecuperacao.usuarioId, usuarioId))).toHaveLength(0);
  }, 20_000);
});

describe('recuperação por código', () => {
  it('troca a senha, gasta só aquele código, encerra todas as sessões, esquece aparelhos confiáveis e não abre sessão', async () => {
    const nome = novoNome('elisa');
    const { codigos, cookie } = await cadastrar(nome);
    const usuarioId = await idDe(nome);
    await entrar(nome, SENHA);
    await banco.insert(verification).values({ id: crypto.randomUUID(), identifier: 'trust-device-qualquer', value: usuarioId, expiresAt: new Date(Date.now() + 86_400_000) });

    // Minúsculas, espaços e hífens no lugar errado: tudo vale.
    const digitado = codigos[0]!.toLowerCase().replace(/-/g, ' ');
    const { headers, response } = await api().redefinirSenhaComCodigo({ body: { nomeDeUsuario: nome.toUpperCase(), codigo: digitado, senha: NOVA_SENHA }, returnHeaders: true });
    expect(response).toEqual({ restantes: 9 });
    expect(headers.get('set-cookie')).toBeNull();

    expect(await banco.select().from(session).where(eq(session.userId, usuarioId))).toHaveLength(0);
    expect(await banco.select().from(verification).where(eq(verification.value, usuarioId))).toHaveLength(0);
    expect(await api().getSession({ headers: comCookie(cookie) })).toBeNull();
    expect((await erroDe(entrar(nome, SENHA))).code).toBe('INVALID_USERNAME_OR_PASSWORD');
    expect((await entrar(nome, NOVA_SENHA)).cookie).toBeDefined();
    expect(await restantes(usuarioId)).toBe(9);
  });

  it('código usado, código errado, código malformado e nome inexistente dão exatamente a mesma resposta', async () => {
    const nome = novoNome('fabio');
    const { codigos } = await cadastrar(nome);
    await redefinir({ nomeDeUsuario: nome, codigo: codigos[0]! });

    const usado = await erroDe(redefinir({ nomeDeUsuario: nome, codigo: codigos[0]! }));
    const errado = await erroDe(redefinir({ nomeDeUsuario: nome, codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }));
    const malformado = await erroDe(redefinir({ nomeDeUsuario: nome, codigo: 'abc' }));
    const semConta = await erroDe(redefinir({ nomeDeUsuario: novoNome('ninguem'), codigo: codigos[1]! }));
    expect(usado).toEqual({ status: 'UNAUTHORIZED', code: 'RECUPERACAO_RECUSADA', message: 'Recovery data did not match' });
    for (const outro of [errado, malformado, semConta]) expect(outro).toEqual(usado);
    expect(await restantes(await idDe(nome))).toBe(9);
  });

  it('o código de uma conta não vale para outra', async () => {
    const ana = novoNome('ana');
    const bia = novoNome('bia');
    const { codigos } = await cadastrar(ana);
    await cadastrar(bia);
    expect((await erroDe(redefinir({ nomeDeUsuario: bia, codigo: codigos[0]! }))).code).toBe('RECUPERACAO_RECUSADA');
    expect(await restantes(await idDe(ana))).toBe(10);
  });

  it('dois pedidos simultâneos com o mesmo código: só um troca a senha', async () => {
    const nome = novoNome('gil');
    const { codigos } = await cadastrar(nome);
    const resultados = await Promise.allSettled([
      redefinir({ nomeDeUsuario: nome, codigo: codigos[0]!, senha: 'primeira frase bem longa' }),
      redefinir({ nomeDeUsuario: nome, codigo: codigos[0]!, senha: 'segunda frase bem longa' }),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    // Os dois passam pela conferência e fazem o hash; o UPDATE condicional barra o segundo, com um código que a ação reconhece.
    const recusa = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect((recusa.reason as APIError).body).toEqual({ code: 'RECUSADA_DEPOIS_DO_HASH', message: 'Recovery data did not match' });
    const usados = await banco
      .select()
      .from(codigoDeRecuperacao)
      .where(and(eq(codigoDeRecuperacao.usuarioId, await idDe(nome)), isNotNull(codigoDeRecuperacao.usadoEm)));
    expect(usados).toHaveLength(1);
  }, 20_000);

  it('senha nova curta é recusada antes de gastar o código', async () => {
    const nome = novoNome('hugo');
    const { codigos } = await cadastrar(nome);
    expect((await erroDe(redefinir({ nomeDeUsuario: nome, codigo: codigos[0]!, senha: 'curta' }))).code).toBe('PASSWORD_TOO_SHORT');
    expect(await restantes(await idDe(nome))).toBe(10);
  });
});

describe('gerar códigos de novo', () => {
  it('só com a senha atual; os antigos deixam de valer e os novos valem', async () => {
    const nome = novoNome('iara');
    const { codigos: antigos, cookie } = await cadastrar(nome);
    const gerar = (password: string) => api().gerarCodigosDeRecuperacao({ body: { password }, headers: comCookie(cookie) });

    expect((await erroDe(gerar('senha errada qualquer'))).code).toBe('INVALID_PASSWORD');
    expect(await restantes(await idDe(nome))).toBe(10);
    expect((await erroDe(api().gerarCodigosDeRecuperacao({ body: { password: SENHA } }))).status).toBe('UNAUTHORIZED');

    const { codigos: novos } = await gerar(SENHA);
    expect(novos).toHaveLength(10);
    expect(novos.some((c) => antigos.includes(c))).toBe(false);
    expect((await erroDe(redefinir({ nomeDeUsuario: nome, codigo: antigos[0]! }))).code).toBe('RECUPERACAO_RECUSADA');
    await expect(redefinir({ nomeDeUsuario: nome, codigo: novos[0]! })).resolves.toEqual({ restantes: 9 });
  });
});

describe('recuperação de conta com verificação em duas etapas', () => {
  async function contaComDoisFatores() {
    const nome = novoNome('joana');
    const { codigos, cookie } = await cadastrar(nome);
    const ativacao = await api().enableTwoFactor({ body: { password: SENHA }, headers: comCookie(cookie) });
    if (ativacao.method !== 'totp') throw new Error('Sem TOTP.');
    // O app autenticador lê o segredo em base32 do URI.
    const totp = createOTP(base32.decode(new URL(ativacao.totpURI).searchParams.get('secret')!), { digits: 6, period: 30 });
    await api().verifyTOTP({ body: { code: await totp.totp() }, headers: comCookie(cookie) });
    return { nome, codigos, reserva: ativacao.backupCodes, totp, usuarioId: await idDe(nome) };
  }

  it('sem o segundo fator, ou com ele errado, recusa igual e não gasta o código nem troca a senha', async () => {
    const { nome, codigos, usuarioId, totp } = await contaComDoisFatores();
    const certo = await totp.totp();
    const errado = String((Number(certo) + 1) % 1_000_000).padStart(6, '0');
    const semSegundo = await erroDe(redefinir({ nomeDeUsuario: nome, codigo: codigos[0]! }));
    // Código próprio só para a ação contar a falha por nome; o status e o texto são os da recusa comum.
    expect(semSegundo).toEqual({ status: 'UNAUTHORIZED', code: 'SEGUNDO_FATOR_RECUSADO', message: 'Recovery data did not match' });
    for (const segundoFator of [errado, 'abcde-FGHIJ']) {
      expect(await erroDe(redefinir({ nomeDeUsuario: nome, codigo: codigos[0]!, segundoFator }))).toEqual(semSegundo);
    }
    expect(await restantes(usuarioId)).toBe(10);
    // A senha antiga ainda confere: a entrada para no pedido do código do app.
    expect((await entrar(nome, SENHA)).resposta).toMatchObject({ twoFactorRedirect: true });
  });

  it('com o código do app, troca a senha e mantém o 2FA ligado', async () => {
    const { nome, codigos, usuarioId, totp } = await contaComDoisFatores();
    await expect(redefinir({ nomeDeUsuario: nome, codigo: codigos[0]!, segundoFator: await totp.totp() })).resolves.toEqual({ restantes: 9 });
    const [conta] = await banco.select({ doisFatores: user.twoFactorEnabled }).from(user).where(eq(user.id, usuarioId));
    expect(conta!.doisFatores).toBe(true);
    expect(await banco.select().from(twoFactor).where(eq(twoFactor.userId, usuarioId))).toHaveLength(1);
    expect((await entrar(nome, NOVA_SENHA)).resposta).toMatchObject({ twoFactorRedirect: true });
  });

  it('com um código de reserva do 2FA, troca a senha e gasta esse código, que não vale de novo', async () => {
    const { nome, codigos, reserva } = await contaComDoisFatores();
    await expect(redefinir({ nomeDeUsuario: nome, codigo: codigos[0]!, segundoFator: reserva[0]! })).resolves.toEqual({ restantes: 9 });
    expect((await erroDe(redefinir({ nomeDeUsuario: nome, codigo: codigos[1]!, segundoFator: reserva[0]! }))).code).toBe('SEGUNDO_FATOR_RECUSADO');
    await expect(redefinir({ nomeDeUsuario: nome, codigo: codigos[1]!, segundoFator: reserva[1]!, senha: 'terceira frase bem longa' })).resolves.toEqual({ restantes: 8 });
  });
});

describe('conta antiga, de e-mail', () => {
  /** Conta criada antes do cadastro por nome: e-mail não confirmado, sem nome de usuário, com dados financeiros. */
  async function contaAntiga() {
    const id = `antiga-${crypto.randomUUID()}`;
    const email = `${id}@exemplo.test`;
    await banco.insert(user).values({ id, name: 'Lia', email, emailVerified: false });
    await banco.insert(account).values({ id: crypto.randomUUID(), userId: id, accountId: id, providerId: 'credential', password: await gerarHashDeSenha(SENHA) });
    await comoUsuario(banco, id)('2026-12-08', (e) => criarConta(e, { nome: 'Conta da Lia', tipo: 'corrente', cor: 'azul', saldoInicial: 10_000 }));
    return { id, email };
  }

  async function entrarPorEmail(email: string) {
    const { headers } = await api().signInEmail({ body: { email, password: SENHA }, returnHeaders: true });
    return cookieDaSessao(headers)!;
  }

  it('entra por e-mail sem e-mail confirmado, escolhe o nome, perde o e-mail e guarda id, sessão e dados', async () => {
    const { id, email } = await contaAntiga();
    const cookie = await entrarPorEmail(email);
    const nome = novoNome('Lia.');

    const { codigos } = await api().escolherNomeDeUsuario({ body: { nomeDeUsuario: nome }, headers: comCookie(cookie) });
    expect(codigos).toHaveLength(10);
    const [conta] = await banco.select().from(user).where(eq(user.id, id));
    expect(conta).toMatchObject({ username: nome.toLowerCase(), displayUsername: nome, email: null, emailVerified: false, name: 'Lia' });
    expect(await api().getSession({ headers: comCookie(cookie) })).toMatchObject({ user: { id } });
    const contas = await banco.select().from(contaFinanceira).where(eq(contaFinanceira.usuarioId, id));
    expect(contas.map((c) => c.nome)).toEqual(['Conta da Lia']);

    expect((await entrar(nome, SENHA)).cookie).toBeDefined();
    expect((await erroDe(api().signInEmail({ body: { email, password: SENHA } }))).code).toBe('INVALID_EMAIL_OR_PASSWORD');
    await expect(redefinir({ nomeDeUsuario: nome, codigo: codigos[0]! })).resolves.toEqual({ restantes: 9 });
  });

  it('escolher de novo não troca o nome nem os códigos', async () => {
    const { id, email } = await contaAntiga();
    const cookie = await entrarPorEmail(email);
    const nome = novoNome('mia');
    await api().escolherNomeDeUsuario({ body: { nomeDeUsuario: nome }, headers: comCookie(cookie) });
    expect((await erroDe(api().escolherNomeDeUsuario({ body: { nomeDeUsuario: novoNome('outro') }, headers: comCookie(cookie) }))).code).toBe('CONTA_JA_TEM_NOME');
    const [conta] = await banco.select({ username: user.username }).from(user).where(eq(user.id, id));
    expect(conta!.username).toBe(nome);
    expect(await restantes(id)).toBe(10);
  });

  it('nome de outra conta não vincula nada: recusa e deixa a conta antiga como estava', async () => {
    const ocupado = novoNome('nina');
    await cadastrar(ocupado);
    const { id, email } = await contaAntiga();
    const cookie = await entrarPorEmail(email);
    expect((await erroDe(api().escolherNomeDeUsuario({ body: { nomeDeUsuario: ocupado }, headers: comCookie(cookie) }))).code).toBe('USERNAME_IS_ALREADY_TAKEN');
    const [conta] = await banco.select().from(user).where(eq(user.id, id));
    expect(conta).toMatchObject({ email, username: null });
    expect(await restantes(id)).toBe(0);
  });

  it('com 2FA, a entrada por e-mail para no código do app: sem ele não há sessão nem escolha de nome', async () => {
    const { id, email } = await contaAntiga();
    // Gravado como o plugin twoFactor grava: segredo e códigos de reserva cifrados com o segredo do Better Auth.
    const chave = 'segredo-dos-testes-de-unidade-0123456789';
    const segredo = 'segredo-totp-da-conta-antiga-0123';
    await banco.update(user).set({ twoFactorEnabled: true }).where(eq(user.id, id));
    await banco.insert(twoFactor).values({
      id: crypto.randomUUID(),
      userId: id,
      secret: await symmetricEncrypt({ key: chave, data: segredo }),
      backupCodes: await symmetricEncrypt({ key: chave, data: JSON.stringify(['AAAAA-BBBBB']) }),
      verified: true,
    });

    const entrada = await api().signInEmail({ body: { email, password: SENHA }, returnHeaders: true });
    expect(entrada.response).toMatchObject({ twoFactorRedirect: true });
    expect(cookieDaSessao(entrada.headers)).toBeUndefined();
    expect(await banco.select().from(session).where(eq(session.userId, id))).toHaveLength(0);
    const desafio = entrada.headers.get('set-cookie')?.match(/minetworth\.two_factor=[^;]+/)?.[0];
    expect(desafio).toBeDefined();
    expect((await erroDe(api().escolherNomeDeUsuario({ body: { nomeDeUsuario: novoNome('ivo') }, headers: comCookie(desafio!) }))).status).toBe('UNAUTHORIZED');
    expect(await restantes(id)).toBe(0);

    const codigo = await createOTP(segredo, { digits: 6, period: 30 }).totp();
    const { headers } = await api().verifyTOTP({ body: { code: codigo }, headers: comCookie(desafio!), returnHeaders: true });
    const nome = novoNome('ivo');
    await api().escolherNomeDeUsuario({ body: { nomeDeUsuario: nome }, headers: comCookie(cookieDaSessao(headers)!) });
    const [conta] = await banco.select().from(user).where(eq(user.id, id));
    expect(conta).toMatchObject({ username: nome, email: null, twoFactorEnabled: true });
    expect((await entrar(nome, SENHA)).resposta).toMatchObject({ twoFactorRedirect: true });
  });

  it('sessão aberta há mais de 15 minutos não escolhe o nome: é preciso entrar de novo', async () => {
    const { id, email } = await contaAntiga();
    const cookie = await entrarPorEmail(email);
    await banco.update(session).set({ createdAt: new Date(Date.now() - 16 * 60_000) }).where(eq(session.userId, id));
    expect((await erroDe(api().escolherNomeDeUsuario({ body: { nomeDeUsuario: novoNome('olga') }, headers: comCookie(cookie) }))).code).toBe('SESSION_NOT_FRESH');
  });
});
