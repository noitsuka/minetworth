import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { autenticacao } from '@/servidor/autenticacao';
import { criarBancoDeTeste } from '@/servidor/banco/banco-de-teste';
import { user } from '@/servidor/banco/esquema';
import type { Banco } from '@/servidor/banco/transacao';
import { hojeNoFuso } from '@/dominio/datas';
import { consumirTentativa, DIA, HASHES_SEM_DESAFIO, HASHES_SEM_DESAFIO_NEM_PROVA, navegadorReconhecido, reconhecerNavegador } from '@/servidor/limite-de-taxa';
import { gerarNovosCodigos, trocarSenha } from './acoes';

// As ações de senha das configurações com o Better Auth real e os limites reais, contra um PGlite.
// Cada senha conferida é um scrypt de ~0,3 s.
const simulado = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('VERIFICAR_SENHA_VAZADA', 'nao');
  // `guardados`: os cookies que as ações leem e gravam por cookies(), como o do navegador reconhecido.
  return { banco: undefined as unknown, ip: '10.0.0.1', cookie: '', guardados: new Map<string, string>() };
});

vi.mock('@/servidor/banco/cliente', async () => {
  const { emTransacaoDoUsuario } = await import('@/servidor/banco/transacao');
  return {
    banco: () => simulado.banco,
    comUsuario: (usuarioId: string, operacao: Parameters<typeof emTransacaoDoUsuario>[2]) => emTransacaoDoUsuario(simulado.banco as Banco, usuarioId, operacao),
  };
});
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': simulado.ip, ...(simulado.cookie ? { cookie: simulado.cookie } : {}) }),
  cookies: async () => ({
    get: (nome: string) => (simulado.guardados.has(nome) ? { name: nome, value: simulado.guardados.get(nome)! } : undefined),
    set: (nome: string, valor: string) => simulado.guardados.set(nome, valor),
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

let banco: Banco;
let encerrar: () => Promise<void>;
let n = 0;
const SENHA = 'lampada verde no corredor';
const MUITAS_TENTATIVAS = 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';

const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
};
const gerar = (senha: string) => gerarNovosCodigos(null, formulario({ senha }));

/** Cria a conta e deixa a sessão dela nos cabeçalhos das próximas ações. */
async function entrarComContaNova() {
  const nome = `config${Date.now().toString(36)}${n++}`;
  const { headers, response } = await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: SENHA }, returnHeaders: true });
  simulado.cookie = headers.get('set-cookie')?.match(/minetworth\.session_token=[^;]+/)?.[0] ?? '';
  const [conta] = await banco.select({ id: user.id }).from(user).where(eq(user.username, nome));
  return { nome, codigos: response.codigos, usuarioId: conta!.id };
}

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
  simulado.ip = `10.9.${n % 250}.${(n * 7) % 250}`;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('gerar novos códigos de recuperação', () => {
  it('com a senha certa, troca os códigos: os novos valem e os antigos não', async () => {
    const { nome, codigos: antigos } = await entrarComContaNova();
    const estado = await gerar(SENHA);
    expect(estado?.codigos).toHaveLength(10);
    expect(estado?.codigos?.some((c) => antigos.includes(c))).toBe(false);
    const redefinir = (codigo: string) => autenticacao().api.redefinirSenhaComCodigo({ body: { nomeDeUsuario: nome, codigo, senha: 'janela azul sobre a ponte' } });
    await expect(redefinir(antigos[0]!)).rejects.toMatchObject({ body: { code: 'RECUPERACAO_RECUSADA' } });
    await expect(redefinir(estado!.codigos![0]!)).resolves.toEqual({ restantes: 9 });
  });

  it('senha vazia aponta o campo; senha errada não mostra códigos', async () => {
    await entrarComContaNova();
    expect(await gerar('')).toEqual({ campos: { senha: 'Informe sua senha.' } });
    expect(await gerar('outra senha qualquer')).toEqual({ erro: 'Senha atual incorreta.' });
  });

  it('5 senhas erradas por usuário a cada 15 minutos; na 6ª, nem a senha certa passa', async () => {
    await entrarComContaNova();
    for (let i = 0; i < 5; i++) expect((await gerar('senha errada de novo'))?.erro).toBe('Senha atual incorreta.');
    expect(await gerar(SENHA)).toEqual({ erro: MUITAS_TENTATIVAS });
  }, 30_000);

  it('20 por IP a cada 15 minutos, somando contas diferentes', async () => {
    for (let conta = 0; conta < 4; conta++) {
      await entrarComContaNova();
      for (let i = 0; i < 5; i++) expect((await gerar('senha errada de novo'))?.erro).toBe('Senha atual incorreta.');
    }
    await entrarComContaNova();
    expect(await gerar(SENHA)).toEqual({ erro: MUITAS_TENTATIVAS });
  }, 60_000);
});

describe('trocar a senha', () => {
  const NOVA = 'janela azul sobre a ponte';

  it('este navegador ganha outro cookie de navegador reconhecido; o de antes, e o de qualquer outro navegador, deixa de valer', async () => {
    const { nome } = await entrarComContaNova();
    simulado.guardados.clear();
    await reconhecerNavegador(nome);
    const deAntes = new Map(simulado.guardados);
    expect(await navegadorReconhecido(nome)).not.toBeNull();

    expect(await trocarSenha(null, formulario({ atual: SENHA, nova: NOVA, confirmacao: NOVA }))).toEqual({
      ok: true,
      mensagem: 'Senha alterada. As outras sessões foram encerradas.',
    });
    expect(simulado.guardados).not.toEqual(deAntes);
    expect(await navegadorReconhecido(nome)).not.toBeNull();
    simulado.guardados = deAntes;
    expect(await navegadorReconhecido(nome)).toBeNull();
  });
});

describe('hashes do dia nas configurações', () => {
  const ORCAMENTO_ESGOTADO =
    'A MiNetworth chegou ao limite de verificações de senha de hoje, que existe para o app continuar gratuito. Tente de novo depois da meia-noite, no horário de Brasília.';
  const MUITAS_CONFIRMACOES = 'Muitas confirmações de senha hoje. Tente de novo amanhã.';
  const trocar = () => trocarSenha(null, formulario({ atual: 'senha atual errada', nova: 'janela azul sobre a ponte', confirmacao: 'janela azul sobre a ponte' }));

  it('20 por usuário por dia, somando as ações; trocar a senha conta dois', async () => {
    const { usuarioId } = await entrarComContaNova();
    await consumirTentativa(`senha:usuario-dia:${usuarioId}`, 20, DIA, 19);
    // Dois não cabem na última vaga; a recusa devolve o que consumiu, e um cabe.
    expect(await trocar()).toEqual({ ok: false, erro: MUITAS_CONFIRMACOES });
    expect((await gerar(SENHA))?.codigos).toHaveLength(10);
    expect(await gerar(SENHA)).toEqual({ erro: MUITAS_CONFIRMACOES });
  });

  it('40 por IP por dia, somando contas diferentes', async () => {
    await entrarComContaNova();
    await consumirTentativa(`senha:ip-dia:${simulado.ip}`, 40, DIA, 40);
    expect(await gerar(SENHA)).toEqual({ erro: MUITAS_CONFIRMACOES });
  });

  it('a sessão aberta é prova: passa da parte de quem não provou nada e para antes da reserva de quem resolveu a verificação contra robôs', async () => {
    await entrarComContaNova();
    const doDia = `hash:dia:${hojeNoFuso('America/Sao_Paulo')}`;
    await banco.execute(sql`delete from limite_de_taxa`);
    await consumirTentativa(doDia, HASHES_SEM_DESAFIO, DIA, HASHES_SEM_DESAFIO_NEM_PROVA);
    expect((await gerar(SENHA))?.codigos).toHaveLength(10);
    await consumirTentativa(doDia, HASHES_SEM_DESAFIO, DIA, HASHES_SEM_DESAFIO - HASHES_SEM_DESAFIO_NEM_PROVA - 1);
    expect(await gerar(SENHA)).toEqual({ erro: ORCAMENTO_ESGOTADO });
    expect(await gerar(SENHA)).toEqual({ erro: ORCAMENTO_ESGOTADO });
    // As recusas devolveram o que contaram: a contagem continua no teto, sem entrar na reserva.
    expect(await consumirTentativa(doDia, HASHES_SEM_DESAFIO, DIA, 0)).toBe(true);
  });
});
