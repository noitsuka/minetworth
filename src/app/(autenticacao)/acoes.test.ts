import { base32 } from '@better-auth/utils/base32';
import { createOTP } from '@better-auth/utils/otp';
import { APIError } from 'better-auth/api';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hojeNoFuso } from '@/dominio/datas';
import { autenticacao } from '@/servidor/autenticacao';
import { criarBancoDeTeste } from '@/servidor/banco/banco-de-teste';
import { account, user } from '@/servidor/banco/esquema';
import type { Banco } from '@/servidor/banco/transacao';
import { contarCodigosRestantes } from '@/servidor/codigos-de-recuperacao';
import { consumirTentativa } from '@/servidor/limite-de-taxa';
import { gerarHashDeSenha } from '@/servidor/senha';
import { obterContexto } from '@/servidor/sessao';
import { criarConta, entrar, escolherNomeDeUsuario, recuperarConta, verificarCodigo } from './acoes';

// As ações com o Better Auth real e os limites reais, contra um PGlite: o que importa aqui é o
// texto que a tela recebe, quando cada limite corta e que a tela não revela quem tem conta.
const simulado = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('VERIFICAR_SENHA_VAZADA', 'nao');
  return { banco: undefined as unknown, ip: '10.0.0.1', cookie: '' };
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
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

let banco: Banco;
let encerrar: () => Promise<void>;
let n = 0;
const novoNome = (prefixo = 'pessoa') => `${prefixo}${Date.now().toString(36)}${n++}`;
const SENHA = 'lampada verde no corredor';
const NOVA = 'janela azul sobre a ponte';
const MUITAS_TENTATIVAS = 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
const RECUSADA =
  'Não deu para trocar a senha com esses dados. Confira o nome de usuário, o código de recuperação e, se você ativou a verificação em duas etapas, o código do app autenticador.';

const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
};
const cookieDaSessao = (cabecalhos: Headers) => cabecalhos.get('set-cookie')?.match(/minetworth\.(session_token|two_factor)=[^;]+/)?.[0] ?? '';

const tentarEntrar = (usuario: string, senha = SENHA, extra: Record<string, string> = {}) => entrar(null, formulario({ usuario, senha, ...extra }));
const cadastrar = (usuario: string, senha = SENHA, confirmacao = senha) => criarConta(null, formulario({ usuario, senha, confirmacao }));
const recuperar = (campos: Record<string, string>) => recuperarConta(null, formulario({ senha: NOVA, confirmacao: NOVA, ...campos }));

async function contaComCodigos(nome = novoNome()) {
  const { codigos } = await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: SENHA } });
  return { nome, codigos };
}

/** Erro de redirect que a ação lançou, como "redirect /painel". */
const redirecionou = async (promessa: Promise<unknown>) => ((await promessa.catch((e: unknown) => e)) as Error).message;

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
  simulado.ip = `10.0.${n % 250}.${(n * 7) % 250}`;
  simulado.cookie = '';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('entrar', () => {
  it('com nome e senha certos, vai para o destino interno pedido, nunca para fora', async () => {
    const { nome } = await contaComCodigos();
    expect(await redirecionou(tentarEntrar(nome.toUpperCase()))).toBe('redirect /painel');
    expect(await redirecionou(tentarEntrar(nome, SENHA, { para: '/contas' }))).toBe('redirect /contas');
    expect(await redirecionou(tentarEntrar(nome, SENHA, { para: '//site-falso.com' }))).toBe('redirect /painel');
  });

  it('senha errada e nome inexistente recebem a mesma mensagem', async () => {
    const { nome } = await contaComCodigos();
    const senhaErrada = await tentarEntrar(nome, 'outra senha qualquer');
    const semConta = await tentarEntrar(novoNome('ninguem'));
    expect(senhaErrada?.erro).toBe('Nome de usuário ou senha incorretos.');
    expect(semConta?.erro).toBe(senhaErrada?.erro);
  });

  it('campo vazio e nome malformado são apontados no campo, sem consultar o banco', async () => {
    expect((await tentarEntrar(''))?.campos?.usuario).toBe('Informe seu nome de usuário.');
    expect((await tentarEntrar('ana paula'))?.campos?.usuario).toBe('Use só letras sem acento, números, ponto e sublinhado.');
    expect((await tentarEntrar('ana', ''))?.campos?.senha).toBe('Informe a senha.');
  });

  it('8 tentativas por nome no mesmo IP a cada 15 minutos; de outro IP o dono ainda entra', async () => {
    const { nome } = await contaComCodigos();
    for (let i = 0; i < 8; i++) expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe('Nome de usuário ou senha incorretos.');
    expect((await tentarEntrar(nome))?.erro).toBe(MUITAS_TENTATIVAS);
    simulado.ip = '10.200.0.1';
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
  }, 30_000);

  it('conta com verificação em duas etapas vai para o código, com o destino preservado', async () => {
    const { nome } = await contaComCodigos();
    await ativarDoisFatores(nome);
    expect(await redirecionou(tentarEntrar(nome, SENHA, { para: '/contas' }))).toBe('redirect /entrar/verificacao?para=%2Fcontas');
  });

  it('conta antiga entra pelo e-mail, sem e-mail confirmado, e qualquer tela a manda escolher o nome', async () => {
    const { email } = await contaAntiga();
    expect((await tentarEntrar(email, 'senha errada aqui'))?.erro).toBe('E-mail ou senha incorretos.');
    expect(await redirecionou(tentarEntrar(email))).toBe('redirect /painel');

    simulado.cookie = await cookieDaContaAntiga(email);
    expect(await redirecionou(obterContexto())).toBe('redirect /escolher-nome');
  });
});

describe('criar conta', () => {
  it('sucesso: devolve os 10 códigos e o nome como ele entra, e só nesta resposta', async () => {
    const digitado = novoNome('Marina.');
    const estado = await cadastrar(digitado);
    expect(estado?.erro).toBeUndefined();
    expect(estado?.usuario).toBe(digitado.toLowerCase());
    expect(estado?.codigos).toHaveLength(10);
    const [conta] = await banco.select().from(user).where(eq(user.username, digitado.toLowerCase()));
    expect(conta?.email).toBeNull();
  });

  it.each([
    [{ usuario: 'admin' }, 'usuario', 'Esse nome não pode ser usado. Escolha outro.'],
    [{ usuario: 'joão' }, 'usuario', 'Use só letras sem acento, números, ponto e sublinhado.'],
    [{ usuario: '' }, 'usuario', 'Escolha um nome de usuário.'],
    [{ senha: 'curta', confirmacao: 'curta' }, 'senha', 'Use pelo menos 10 caracteres.'],
    [{ confirmacao: 'outra frase diferente' }, 'confirmacao', 'As senhas não são iguais.'],
  ])('recusa %o no campo %s', async (mudanca, campo, mensagem) => {
    const campos = { usuario: novoNome(), senha: SENHA, confirmacao: SENHA, ...mudanca };
    const estado = await criarConta(null, formulario(campos));
    expect(estado?.campos?.[campo]).toBe(mensagem);
    expect(estado?.codigos).toBeUndefined();
  });

  it('nome já usado aparece no campo e não gasta os 3 cadastros da conexão', async () => {
    const { nome } = await contaComCodigos();
    for (let i = 0; i < 4; i++) expect((await cadastrar(nome.toUpperCase()))?.campos?.usuario).toBe('Esse nome de usuário já está em uso. Escolha outro.');
    for (let i = 0; i < 3; i++) expect((await cadastrar(novoNome()))?.codigos).toHaveLength(10);
    expect((await cadastrar(novoNome()))?.erro).toBe('Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.');
  }, 30_000);

  it('10 nomes já usados por hora na mesma conexão', async () => {
    const { nome } = await contaComCodigos();
    for (let i = 0; i < 10; i++) expect((await cadastrar(nome))?.campos?.usuario).toBeDefined();
    expect((await cadastrar(nome))?.erro).toBe('Muitas tentativas com nomes que já existem. Espere uma hora e tente de novo.');
  });

  it('10 cadastros por IP por dia, mesmo espaçados ao longo das horas', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await cadastrar(novoNome()))?.codigos).toBeDefined();
      // Abre uma janela nova de 1 hora a cada 3 cadastros, sem mexer na de 24 horas.
      if (i % 3 === 2) await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '61 minutes' where contagem <= 3`);
    }
    await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '61 minutes' where contagem <= 3`);
    expect((await cadastrar(novoNome()))?.erro).toBe('Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.');
  }, 30_000);

  it('teto de 300 contas por dia no app inteiro: avisa com franqueza e não gasta os cadastros da conexão', async () => {
    const doDia = `cadastro:app:${hojeNoFuso('America/Sao_Paulo')}`;
    await consumirTentativa(doDia, 300, 24 * 60 * 60, 300);
    const nome = novoNome();
    expect((await cadastrar(nome))?.erro).toBe(
      'A MiNetworth chegou ao limite de contas novas de hoje, que existe para o app continuar gratuito. Tente de novo amanhã.',
    );
    expect(await banco.select().from(user).where(eq(user.username, nome))).toHaveLength(0);
    await consumirTentativa(doDia, 300, 24 * 60 * 60, -300);
    for (let i = 0; i < 3; i++) expect((await cadastrar(novoNome()))?.codigos).toBeDefined();
  }, 30_000);

  it('senha recusada pelo Better Auth (vazada) aparece no campo e não gasta os cadastros da conexão', async () => {
    const recusa = new APIError('BAD_REQUEST', { code: 'PASSWORD_COMPROMISED', message: 'Password compromised' });
    const espiao = vi.spyOn(autenticacao().api, 'criarContaPorUsuario').mockRejectedValue(recusa);
    for (let i = 0; i < 5; i++) expect((await cadastrar(novoNome()))?.campos?.senha).toBe('Essa senha já apareceu em vazamentos de dados públicos. Escolha outra.');
    espiao.mockRestore();
    for (let i = 0; i < 3; i++) expect((await cadastrar(novoNome()))?.codigos).toBeDefined();
    expect((await cadastrar(novoNome()))?.erro).toBe('Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.');
  }, 30_000);

  it('senhas vazadas seguidas têm teto: 20 tentativas por IP por hora, que não voltam', async () => {
    const recusa = new APIError('BAD_REQUEST', { code: 'PASSWORD_COMPROMISED', message: 'Password compromised' });
    const espiao = vi.spyOn(autenticacao().api, 'criarContaPorUsuario').mockRejectedValue(recusa);
    for (let i = 0; i < 20; i++) expect((await cadastrar(novoNome()))?.campos?.senha).toBeDefined();
    expect((await cadastrar(novoNome()))?.erro).toBe('Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.');
    expect(espiao).toHaveBeenCalledTimes(20);
  });

  it('falha sem código conhecido (a consulta de senhas vazadas fora do ar) dá texto em português e fica no log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(autenticacao().api, 'criarContaPorUsuario').mockRejectedValue(new APIError('INTERNAL_SERVER_ERROR', { message: 'Failed to check password. Please try again later.' }));
    expect((await cadastrar(novoNome()))?.erro).toBe('Não foi possível criar a conta agora. Tente de novo mais tarde.');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Failed to check password'));
  });
});

describe('recuperar a conta', () => {
  it('sucesso: leva para a entrada com o aviso e quantos códigos sobram', async () => {
    const { nome, codigos } = await contaComCodigos();
    expect(await redirecionou(recuperar({ usuario: nome, codigo: codigos[0]! }))).toBe('redirect /entrar?senha=redefinida&restantes=9');
    expect(await redirecionou(tentarEntrar(nome, NOVA))).toBe('redirect /painel');
  });

  it('código errado, código já usado e nome inexistente recebem exatamente a mesma resposta', async () => {
    const { nome, codigos } = await contaComCodigos();
    await recuperar({ usuario: nome, codigo: codigos[0]! }).catch(() => {});
    const usado = await recuperar({ usuario: nome, codigo: codigos[0]! });
    const errado = await recuperar({ usuario: nome, codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' });
    const semConta = await recuperar({ usuario: 'ninguem.mesmo', codigo: codigos[1]! });
    expect(usado).toEqual({ erro: RECUSADA, usuario: nome });
    expect(errado).toEqual({ erro: RECUSADA, usuario: nome });
    expect(semConta).toEqual({ erro: RECUSADA, usuario: 'ninguem.mesmo' });
  });

  it('com 2FA, faltar o código do app dá a mesma resposta genérica', async () => {
    const { nome, codigos } = await contaComCodigos();
    await ativarDoisFatores(nome);
    expect(await recuperar({ usuario: nome, codigo: codigos[0]! })).toEqual({ erro: RECUSADA, usuario: nome });
  });

  it('campos malformados são apontados antes de qualquer consulta', async () => {
    const estado = await recuperar({ usuario: 'ana', codigo: 'abc', segundoFator: '12', confirmacao: 'diferente' });
    expect(estado?.campos).toEqual({
      codigo: 'Confira o código: são 16 letras e números, em quatro grupos de quatro.',
      segundoFator: 'Digite os 6 números do app autenticador ou um dos códigos guardados ao ativar a verificação em duas etapas.',
      confirmacao: 'As senhas não são iguais.',
    });
  });

  it('código inventado, de qualquer IP, não trava a recuperação do dono', async () => {
    const { nome, codigos } = await contaComCodigos();
    for (let i = 0; i < 12; i++) {
      simulado.ip = `10.1.${n++ % 250}.1`;
      expect((await recuperar({ usuario: nome, codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe(RECUSADA);
    }
    simulado.ip = '10.2.2.2';
    expect(await redirecionou(recuperar({ usuario: nome, codigo: codigos[0]! }))).toBe('redirect /entrar?senha=redefinida&restantes=9');
  });

  it('com 2FA, 5 falhas do segundo fator por nome por hora e 10 por dia, de qualquer IP, sem gastar o código e sem dizer que o teto chegou', async () => {
    const { nome, codigos } = await contaComCodigos();
    const segredo = await ativarDoisFatores(nome);
    const certo = () => createOTP(segredo).totp();
    const errado = async () => String((Number(await certo()) + 1) % 1_000_000).padStart(6, '0');
    const falharCinco = async () => {
      for (let i = 0; i < 5; i++) {
        simulado.ip = `10.3.${n++ % 250}.1`;
        expect((await recuperar({ usuario: nome, codigo: codigos[0]!, segundoFator: await errado() }))?.erro).toBe(RECUSADA);
      }
    };
    const passarUmaHora = () => banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '61 minutes' where contagem <= 5`);

    // Com o código e o segundo fator certos, só o teto por nome recusa; a resposta é a mesma de qualquer recusa.
    await falharCinco();
    simulado.ip = '10.4.4.4';
    expect((await recuperar({ usuario: nome, codigo: codigos[0]!, segundoFator: await certo() }))?.erro).toBe(RECUSADA);
    await passarUmaHora();
    await falharCinco();
    await passarUmaHora();
    simulado.ip = '10.4.4.5';
    expect((await recuperar({ usuario: nome, codigo: codigos[0]!, segundoFator: await certo() }))?.erro).toBe(RECUSADA);
    const [conta] = await banco.select({ id: user.id }).from(user).where(eq(user.username, nome));
    expect(await contarCodigosRestantes(conta!.id)).toBe(10);
  }, 30_000);

  it('IPv6 conta pelo /64: trocar o fim do endereço não renova as tentativas', async () => {
    for (let i = 1; i <= 10; i++) {
      simulado.ip = `2001:db8:77:1::${i.toString(16)}`;
      expect((await recuperar({ usuario: novoNome(), codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe(RECUSADA);
    }
    simulado.ip = '2001:db8:77:1:ffff:1:2:3';
    expect((await recuperar({ usuario: novoNome(), codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe('Muitas tentativas de recuperação. Tente de novo mais tarde.');
    simulado.ip = '2001:db8:77:2::1';
    expect((await recuperar({ usuario: novoNome(), codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe(RECUSADA);
  });

  it('10 tentativas por IP por hora, com nomes diferentes', async () => {
    for (let i = 0; i < 10; i++) expect((await recuperar({ usuario: novoNome(), codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe(RECUSADA);
    expect((await recuperar({ usuario: novoNome(), codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe('Muitas tentativas de recuperação. Tente de novo mais tarde.');
  });

  it('30 tentativas por IP por dia, mesmo passada a hora', async () => {
    for (let i = 0; i < 30; i++) {
      expect((await recuperar({ usuario: novoNome(), codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe(RECUSADA);
      if (i % 10 === 9) await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '61 minutes' where contagem <= 10`);
    }
    expect((await recuperar({ usuario: novoNome(), codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe('Muitas tentativas de recuperação. Tente de novo mais tarde.');
  });
});

describe('cota de hashes de senha por IP', () => {
  const COTA_ESGOTADA = 'Muitas tentativas com senha nesta conexão. Tente de novo daqui a algumas horas.';
  const gastarCota = (quantos: number) => consumirTentativa(`hash:ip:${simulado.ip}`, 100, 24 * 60 * 60, quantos);

  it('100 por dia, somando entrada, cadastro e recuperação; de outro IP, tudo volta a funcionar', async () => {
    const { nome, codigos } = await contaComCodigos();
    await gastarCota(100);
    expect((await tentarEntrar(nome))?.erro).toBe(COTA_ESGOTADA);
    expect((await cadastrar(novoNome()))?.erro).toBe(COTA_ESGOTADA);
    expect((await recuperar({ usuario: nome, codigo: codigos[0]! }))?.erro).toBe(COTA_ESGOTADA);
    simulado.ip = '10.250.0.1';
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
  });

  it('o cadastro barrado pela cota não gasta os 3 cadastros da conexão', async () => {
    await gastarCota(100);
    expect((await cadastrar(novoNome()))?.erro).toBe(COTA_ESGOTADA);
    await gastarCota(-100);
    for (let i = 0; i < 3; i++) expect((await cadastrar(novoNome()))?.codigos).toHaveLength(10);
  }, 30_000);

  it('recusa sem hash devolve a vaga: código errado na recuperação e nome já usado no cadastro', async () => {
    const { nome } = await contaComCodigos();
    await gastarCota(99);
    expect((await recuperar({ usuario: nome, codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe(RECUSADA);
    expect((await cadastrar(nome))?.campos?.usuario).toBe('Esse nome de usuário já está em uso. Escolha outro.');
    // A centésima vaga continua livre.
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    expect((await tentarEntrar(nome))?.erro).toBe(COTA_ESGOTADA);
  });

  it('dois pedidos simultâneos com o mesmo código: quem perde a corrida já fez o hash e não devolve a vaga', async () => {
    const { nome, codigos } = await contaComCodigos();
    const resultados = await Promise.all([0, 1].map(() => recuperar({ usuario: nome, codigo: codigos[0]! }).catch((e: Error) => e.message)));
    expect(resultados).toContain('redirect /entrar?senha=redefinida&restantes=9');
    expect(resultados).toContainEqual({ erro: RECUSADA, usuario: nome });
    // 2 hashes + 98 = 100: a próxima entrada já passa do teto.
    await gastarCota(98);
    expect((await tentarEntrar(nome, NOVA))?.erro).toBe(COTA_ESGOTADA);
  }, 20_000);
});

describe('escolher o nome da conta antiga', () => {
  it('com a sessão recém-aberta, salva o nome, apaga o e-mail e devolve os códigos', async () => {
    const { id, email } = await contaAntiga();
    simulado.cookie = await cookieDaContaAntiga(email);
    const nome = novoNome('Lia.');
    const estado = await escolherNomeDeUsuario(null, formulario({ usuario: nome }));
    expect(estado).toMatchObject({ usuario: nome.toLowerCase(), codigos: expect.any(Array) });
    expect(estado?.codigos).toHaveLength(10);
    const [conta] = await banco.select().from(user).where(eq(user.id, id));
    expect(conta).toMatchObject({ username: nome.toLowerCase(), email: null });
  });

  it('sem sessão vai para a entrada; nome em uso aparece no campo', async () => {
    expect(await redirecionou(escolherNomeDeUsuario(null, formulario({ usuario: novoNome() })))).toBe('redirect /entrar');
    const { nome } = await contaComCodigos();
    const { email } = await contaAntiga();
    simulado.cookie = await cookieDaContaAntiga(email);
    expect((await escolherNomeDeUsuario(null, formulario({ usuario: nome })))?.campos?.usuario).toBe('Esse nome de usuário já está em uso. Escolha outro.');
  });

  it('10 tentativas por hora por conta', async () => {
    const { nome } = await contaComCodigos();
    const { email } = await contaAntiga();
    simulado.cookie = await cookieDaContaAntiga(email);
    for (let i = 0; i < 10; i++) expect((await escolherNomeDeUsuario(null, formulario({ usuario: nome })))?.campos?.usuario).toBeDefined();
    expect((await escolherNomeDeUsuario(null, formulario({ usuario: nome })))?.erro).toBe(MUITAS_TENTATIVAS);
  });
});

describe('código da verificação em duas etapas', () => {
  const verificar = (codigo: string) => verificarCodigo(null, formulario({ codigo }));

  async function desafioDeDoisFatores() {
    const { nome } = await contaComCodigos();
    await ativarDoisFatores(nome);
    const { headers } = await autenticacao().api.signInUsername({ body: { username: nome, password: SENHA }, returnHeaders: true });
    return cookieDaSessao(headers);
  }

  it('código errado não aparece em inglês', async () => {
    simulado.cookie = await desafioDeDoisFatores();
    expect((await verificar('123456'))?.erro).toBe('Código incorreto ou expirado.');
  });

  it('sem desafio ou depois de 5 códigos errados, manda entrar de novo, porque outro código não adiantaria', async () => {
    expect((await verificar('123456'))?.erro).toBe('Esta verificação não vale mais. Entre de novo com a senha.');
    simulado.cookie = await desafioDeDoisFatores();
    for (let i = 0; i < 5; i++) await verificar('123456');
    expect((await verificar('123456'))?.erro).toBe('Esta verificação não vale mais. Entre de novo com a senha.');
  });

  it('com sessão aberta, sai para o painel sem conferir o código: senão o Better Auth ativaria um 2FA pendente sem a senha', async () => {
    const { nome } = await contaComCodigos();
    const { headers } = await autenticacao().api.signInUsername({ body: { username: nome, password: SENHA }, returnHeaders: true });
    simulado.cookie = cookieDaSessao(headers);
    const espiao = vi.spyOn(autenticacao().api, 'verifyTOTP');
    expect(await redirecionou(verificar('123456'))).toBe('redirect /painel');
    expect(await redirecionou(verificar('abcde-fghij'))).toBe('redirect /painel');
    expect(espiao).not.toHaveBeenCalled();
  });
});

/** Ativa o 2FA pela API do Better Auth, como a tela de configurações faz. */
async function ativarDoisFatores(nome: string) {
  const { headers } = await autenticacao().api.signInUsername({ body: { username: nome, password: SENHA }, returnHeaders: true });
  const cabecalhos = new Headers({ cookie: cookieDaSessao(headers) });
  const ativacao = await autenticacao().api.enableTwoFactor({ body: { password: SENHA }, headers: cabecalhos });
  if (ativacao.method !== 'totp') throw new Error('Sem TOTP.');
  const segredo = base32.decode(new URL(ativacao.totpURI).searchParams.get('secret')!);
  await autenticacao().api.verifyTOTP({ body: { code: await createOTP(segredo).totp() }, headers: cabecalhos });
  return segredo;
}

/** Conta criada antes do cadastro por nome: só e-mail, não confirmado. */
async function contaAntiga() {
  const id = `antiga-${crypto.randomUUID()}`;
  const email = `${id}@exemplo.test`;
  await banco.insert(user).values({ id, name: 'Lia', email, emailVerified: false });
  await banco.insert(account).values({ id: crypto.randomUUID(), userId: id, accountId: id, providerId: 'credential', password: await gerarHashDeSenha(SENHA) });
  return { id, email };
}

async function cookieDaContaAntiga(email: string) {
  const { headers } = await autenticacao().api.signInEmail({ body: { email, password: SENHA }, returnHeaders: true });
  return cookieDaSessao(headers);
}
