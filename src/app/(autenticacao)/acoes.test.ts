import { APIError } from 'better-auth/api';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBancoDeTeste } from '@/servidor/banco/banco-de-teste';
import type { Banco } from '@/servidor/banco/transacao';
import type { ResultadoDoEnvio } from '@/servidor/email';
import { consumirTentativa } from '@/servidor/limite-de-taxa';
import { criarConta, entrar, pedirNovaSenha, verificarCodigo } from './acoes';

// As ações de entrar e criar conta com os limites reais (consumirTentativa contra um PGlite) e o
// Better Auth simulado: o que importa aqui é o texto que a tela recebe e quantos envios saem.
const simulado = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('RESEND_API_KEY', 're_chave_falsa');
  vi.stubEnv('EMAIL_REMETENTE', 'MiNetworth <nao-responda@avisos.exemplo.com.br>');
  return {
    banco: undefined as unknown,
    ip: '10.0.0.1',
    envio: 'aceito' as ResultadoDoEnvio | null,
    signInEmail: vi.fn(),
    signUpEmail: vi.fn(),
    sendVerificationEmail: vi.fn(),
    requestPasswordReset: vi.fn(),
    verifyTOTP: vi.fn(),
    verifyBackupCode: vi.fn(),
    sessao: null as object | null,
  };
});

vi.mock('@/servidor/banco/cliente', () => ({ banco: () => simulado.banco }));
vi.mock('@/servidor/sessao', () => ({ obterSessao: async () => simulado.sessao }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': simulado.ip }) }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));
vi.mock('@/servidor/autenticacao', () => ({
  autenticacao: () => ({
    api: {
      signInEmail: simulado.signInEmail,
      signUpEmail: simulado.signUpEmail,
      sendVerificationEmail: simulado.sendVerificationEmail,
      requestPasswordReset: simulado.requestPasswordReset,
      verifyTOTP: simulado.verifyTOTP,
      verifyBackupCode: simulado.verifyBackupCode,
    },
  }),
  // Como o real: roda a operação e devolve o resultado do e-mail que ela mandou.
  acompanharEnvio: async (operacao: () => Promise<unknown>) => {
    await operacao();
    return simulado.envio;
  },
}));

let banco: Banco;
let encerrar: () => Promise<void>;
let n = 0;
const endereco = () => `pessoa-${n++}@exemplo.test`;
const SENHA = 'lampada verde no corredor';

const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
};
const tentarEntrar = (email: string) => entrar(null, formulario({ email, senha: SENHA }));
const cadastrar = (email: string) => criarConta(null, formulario({ nome: 'Pessoa', email, senha: SENHA, termos: 'on' }));
const naoConfirmado = () => new APIError('FORBIDDEN', { code: 'EMAIL_NOT_VERIFIED', message: 'Email not verified' });

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  simulado.banco = banco;
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await encerrar();
});
beforeEach(async () => {
  await banco.execute(sql`delete from limite_de_taxa`);
  simulado.ip = `10.0.0.${n % 250}`;
  simulado.envio = 'aceito';
  simulado.signInEmail.mockReset().mockRejectedValue(naoConfirmado());
  simulado.signUpEmail.mockReset().mockResolvedValue({});
  simulado.sendVerificationEmail.mockReset().mockResolvedValue({ status: true });
  simulado.requestPasswordReset.mockReset().mockResolvedValue({ status: true });
  simulado.verifyTOTP.mockReset();
  simulado.verifyBackupCode.mockReset();
  simulado.sessao = null;
});

describe('entrar com o e-mail ainda não confirmado', () => {
  it('manda um link, sem o cookie da requisição, e não manda outro nos 5 minutos seguintes', async () => {
    const email = endereco();
    expect((await tentarEntrar(email))?.erro).toBe(
      `Falta confirmar o seu e-mail. O serviço de e-mail aceitou agora um novo link para ${email}. Costuma chegar em poucos minutos; olhe também o spam.`,
    );
    // Com os cabeçalhos, o cookie de outra conta aberta no navegador daria EMAIL_MISMATCH.
    expect(simulado.sendVerificationEmail).toHaveBeenCalledWith({ body: { email, callbackURL: '/entrar?email=confirmado&para=/boas-vindas' } });

    expect((await tentarEntrar(email))?.erro).toMatch(/^Falta confirmar o seu e-mail\. Já mandamos uma mensagem para este endereço há menos de 5 minutos/);
    expect(simulado.sendVerificationEmail).toHaveBeenCalledTimes(1);
  });

  it('o intervalo volta depois de 5 minutos', async () => {
    const email = endereco();
    await tentarEntrar(email);
    await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '6 minutes'`);
    await tentarEntrar(email);
    expect(simulado.sendVerificationEmail).toHaveBeenCalledTimes(2);
  });

  it.each(['recusado', 'descartado', null] as const)('envio "%s": diz que não saiu e deixa tentar de novo logo', async (envio) => {
    simulado.envio = envio;
    const email = endereco();
    expect((await tentarEntrar(email))?.erro).toBe(
      'Falta confirmar o seu e-mail, e não conseguimos mandar um novo link agora. Tente entrar de novo mais tarde.',
    );
    // Sem a vaga devolvida, a próxima entrada diria que um link foi mandado há menos de 5 minutos.
    simulado.envio = 'aceito';
    expect((await tentarEntrar(email))?.erro).toMatch(/aceitou agora um novo link/);
    expect(simulado.sendVerificationEmail).toHaveBeenCalledTimes(2);
  });

  it('10 reenvios por IP por dia, mesmo para endereços diferentes', async () => {
    for (let i = 0; i < 10; i++) expect((await tentarEntrar(endereco()))?.erro).toMatch(/aceitou agora um novo link/);
    const email = endereco();
    expect((await tentarEntrar(email))?.erro).toBe('Falta confirmar o seu e-mail, e não conseguimos mandar um novo link agora. Tente entrar de novo mais tarde.');
    expect(simulado.sendVerificationEmail).toHaveBeenCalledTimes(10);
    // De outra conexão, o mesmo endereço recebe o link: a vaga dos 5 minutos foi devolvida.
    simulado.ip = '10.0.1.1';
    expect((await tentarEntrar(email))?.erro).toMatch(/aceitou agora um novo link/);
  });

  it('senha errada não manda e-mail nem diz que a conta existe', async () => {
    simulado.signInEmail.mockRejectedValue(new APIError('UNAUTHORIZED', { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' }));
    expect((await tentarEntrar(endereco()))?.erro).toBe('E-mail ou senha incorretos.');
    expect(simulado.sendVerificationEmail).not.toHaveBeenCalled();
  });
});

describe('criar conta', () => {
  it('aceito: a tela recebe o endereço e o resultado, e entrar logo depois não manda outro link', async () => {
    const email = endereco();
    expect(await cadastrar(email)).toEqual({ enviadoPara: email, envio: 'aceito' });
    expect((await tentarEntrar(email))?.erro).toMatch(/Já mandamos uma mensagem para este endereço há menos de 5 minutos/);
    expect(simulado.sendVerificationEmail).not.toHaveBeenCalled();
  });

  it.each(['recusado', 'descartado', null] as const)('envio "%s": a tela diz que falhou, e entrar pede um link na hora', async (envio) => {
    simulado.envio = envio;
    const email = endereco();
    expect(await cadastrar(email)).toEqual({ enviadoPara: email, envio: 'falhou' });
    simulado.envio = 'aceito';
    expect((await tentarEntrar(email))?.erro).toMatch(/aceitou agora um novo link/);
  });

  it('3 cadastros por IP por hora', async () => {
    for (let i = 0; i < 3; i++) expect((await cadastrar(endereco()))?.enviadoPara).toBeDefined();
    expect((await cadastrar(endereco()))?.erro).toBe('Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.');
    expect(simulado.signUpEmail).toHaveBeenCalledTimes(3);
  });

  it('senha recusada pelo Better Auth não gasta os cadastros da conexão', async () => {
    simulado.signUpEmail.mockRejectedValue(new APIError('BAD_REQUEST', { code: 'PASSWORD_COMPROMISED', message: 'Password compromised' }));
    for (let i = 0; i < 5; i++) {
      expect((await cadastrar(endereco()))?.erro).toBe('Essa senha já apareceu em vazamentos de dados públicos. Escolha outra.');
    }
    simulado.signUpEmail.mockResolvedValue({});
    for (let i = 0; i < 3; i++) expect((await cadastrar(endereco()))?.enviadoPara).toBeDefined();
    expect((await cadastrar(endereco()))?.erro).toBe('Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.');
  });

  it('falha sem código conhecido (a consulta de senhas vazadas fora do ar) dá texto em português e fica no log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    simulado.signUpEmail.mockRejectedValue(new APIError('INTERNAL_SERVER_ERROR', { message: 'Failed to check password. Please try again later.' }));
    expect((await cadastrar(endereco()))?.erro).toBe('Não foi possível criar a conta agora. Tente de novo mais tarde.');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Failed to check password'));
    log.mockRestore();
  });

  it('com os e-mails do dia esgotados, recusa antes de gastar os cadastros da conexão', async () => {
    const dia = `email:dia:${new Date().toISOString().slice(0, 10)}`;
    await consumirTentativa(dia, 90, 24 * 60 * 60, 90);
    for (let i = 0; i < 4; i++) expect((await cadastrar(endereco()))?.erro).toMatch(/^Hoje o app já mandou todos os e-mails que pode\./);
    expect(simulado.signUpEmail).not.toHaveBeenCalled();
    await consumirTentativa(dia, 90, 24 * 60 * 60, -90);
    for (let i = 0; i < 3; i++) expect((await cadastrar(endereco()))?.enviadoPara).toBeDefined();
  });

  it('a cota do dia zera às 21h de Brasília: esgotada às 22h, volta amanhã; às 10h, ainda hoje', async () => {
    for (const [agora, quando] of [
      ['2026-12-08T01:30:00Z', 'amanhã'],
      ['2026-12-08T13:00:00Z', 'hoje'],
    ] as const) {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(agora) });
      await consumirTentativa(`email:dia:${agora.slice(0, 10)}`, 90, 24 * 60 * 60, 90);
      expect((await cadastrar(endereco()))?.erro).toBe(`Hoje o app já mandou todos os e-mails que pode. Crie a conta ${quando} depois das 21h, horário de Brasília.`);
      vi.useRealTimers();
      await banco.execute(sql`delete from limite_de_taxa`);
    }
  });

  it('10 cadastros por IP por dia, mesmo espaçados ao longo das horas', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await cadastrar(endereco()))?.enviadoPara).toBeDefined();
      // Abre uma janela nova de 1 hora a cada cadastro, sem mexer na de 24 horas.
      if (i % 3 === 2) await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '61 minutes' where contagem <= 3`);
    }
    await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '61 minutes' where contagem <= 3`);
    expect((await cadastrar(endereco()))?.erro).toBe('Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.');
  });
});

describe('pedir nova senha', () => {
  const pedir = (email: string) => pedirNovaSenha(null, formulario({ email }));

  it('10 pedidos por IP por dia, mesmo para endereços diferentes e passada uma hora', async () => {
    for (let i = 0; i < 10; i++) expect((await pedir(endereco()))?.enviadoPara).toBeDefined();
    await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '61 minutes'`);
    expect((await pedir(endereco()))?.erro).toBe('Muitos pedidos de nova senha desta conexão. Tente de novo mais tarde.');
    expect(simulado.requestPasswordReset).toHaveBeenCalledTimes(10);
  });

  it('3 pedidos por hora para o mesmo endereço na mesma conexão', async () => {
    const email = endereco();
    for (let i = 0; i < 3; i++) expect((await pedir(email))?.enviadoPara).toBe(email);
    expect((await pedir(email))?.erro).toBe('Muitas tentativas seguidas. Espere alguns minutos e tente de novo.');
  });
});

describe('código da verificação em duas etapas', () => {
  const verificar = (codigo: string) => verificarCodigo(null, formulario({ codigo }));

  it('código errado não aparece em inglês', async () => {
    simulado.verifyTOTP.mockRejectedValue(new APIError('UNAUTHORIZED', { code: 'INVALID_CODE', message: 'Invalid code' }));
    expect((await verificar('123456'))?.erro).toBe('Código incorreto ou expirado.');
  });

  it.each(['INVALID_TWO_FACTOR_COOKIE', 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE'])('%s: manda entrar de novo, porque outro código não adiantaria', async (code) => {
    simulado.verifyTOTP.mockRejectedValue(new APIError('UNAUTHORIZED', { code, message: 'Invalid two factor cookie' }));
    expect((await verificar('123456'))?.erro).toBe('Esta verificação não vale mais. Entre de novo com seu e-mail e senha.');
  });

  it('com sessão aberta, sai para o painel sem conferir o código: senão o Better Auth ativaria um 2FA pendente sem a senha', async () => {
    simulado.sessao = { user: { id: 'u1' } };
    await expect(verificar('123456')).rejects.toThrow('redirect /painel');
    await expect(verificar('abcd-efgh-ij')).rejects.toThrow('redirect /painel');
    expect(simulado.verifyTOTP).not.toHaveBeenCalled();
    expect(simulado.verifyBackupCode).not.toHaveBeenCalled();
  });
});
