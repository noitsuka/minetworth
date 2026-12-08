import { base32 } from '@better-auth/utils/base32';
import { createOTP } from '@better-auth/utils/otp';
import { APIError } from 'better-auth/api';
import { createHmac } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hojeNoFuso } from '@/dominio/datas';
import { autenticacao } from '@/servidor/autenticacao';
import { criarBancoDeTeste } from '@/servidor/banco/banco-de-teste';
import { limiteDeTaxa, user } from '@/servidor/banco/esquema';
import type { Banco } from '@/servidor/banco/transacao';
import { contarCodigosRestantes } from '@/servidor/codigos-de-recuperacao';
import { consumirTentativa, DIA, HASHES_POR_DIA, HASHES_SEM_DESAFIO, HASHES_SEM_DESAFIO_NEM_PROVA } from '@/servidor/limite-de-taxa';
import { criarConta, entrar, recuperarConta, verificarCodigo } from './acoes';

// As ações com o Better Auth real e os limites reais, contra um PGlite: o que importa aqui é o
// texto que a tela recebe, quando cada limite corta e que a tela não revela quem tem conta.
const simulado = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('VERIFICAR_SENHA_VAZADA', 'nao');
  // As chaves de teste publicadas pela Cloudflare: o Siteverify aprova só o token fictício que o widget delas gera.
  vi.stubEnv('TURNSTILE_SITE_KEY', '1x00000000000000000000AA');
  vi.stubEnv('TURNSTILE_SECRET_KEY', '1x0000000000000000000000000000000AA');
  // `guardados`: os cookies que as ações leem e gravam por cookies(), como o do navegador reconhecido.
  // `extras`: outros cabeçalhos do pedido, como o x-action-forwarded.
  // `cloudflareForaDoAr` e `aoConferir`: o Siteverify simulado (siteverifySimulado) falha ou avisa quando é chamado.
  return {
    banco: undefined as unknown,
    ip: '10.0.0.1',
    cookie: '',
    guardados: new Map<string, string>(),
    extras: {} as Record<string, string>,
    cloudflareForaDoAr: false,
    aoConferir: undefined as (() => Promise<void>) | undefined,
  };
});

vi.mock('@/servidor/banco/cliente', async () => {
  const { emTransacaoDoUsuario } = await import('@/servidor/banco/transacao');
  return {
    banco: () => simulado.banco,
    comUsuario: (usuarioId: string, operacao: Parameters<typeof emTransacaoDoUsuario>[2]) => emTransacaoDoUsuario(simulado.banco as Banco, usuarioId, operacao),
  };
});
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': simulado.ip, ...(simulado.cookie ? { cookie: simulado.cookie } : {}), ...simulado.extras }),
  cookies: async () => ({
    get: (nome: string) => (simulado.guardados.has(nome) ? { name: nome, value: simulado.guardados.get(nome)! } : undefined),
    set: (nome: string, valor: string) => simulado.guardados.set(nome, valor),
  }),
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
const ENTRADA_RECUSADA = 'Nome de usuário ou senha incorretos.';
const ESPERA_NO_NOME =
  'Muitas senhas erradas para este nome de usuário. Tente de novo mais tarde ou troque a senha com um código de recuperação.';
const CONEXAO_NO_LIMITE = 'Muitas senhas erradas a partir desta conexão. Tente de novo mais tarde.';
const MUITAS_ENTRADAS = 'Muitas entradas com este nome de usuário hoje. Tente de novo amanhã.';
const ORCAMENTO_ESGOTADO =
  'A MiNetworth chegou ao limite de verificações de senha de hoje, que existe para o app continuar gratuito. Tente de novo depois da meia-noite, no horário de Brasília.';
const RECUSADA =
  'Não deu para trocar a senha com esses dados. Confira o nome de usuário, o código de recuperação e, se você ativou a verificação em duas etapas, o código do app autenticador.';

const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
};
const cookieDaSessao = (cabecalhos: Headers) => cabecalhos.get('set-cookie')?.match(/minetworth\.(session_token|two_factor)=[^;]+/)?.[0] ?? '';

/** O token que o widget gera com as chaves de teste da Cloudflare: quem o manda resolveu a verificação contra robôs. */
const TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const comDesafio = { desafio: TOKEN };
const SEM_DESAFIO =
  'Não deu para concluir a verificação contra robôs, e hoje ela é necessária. Recarregue a página e tente de novo. Se a mensagem voltar, libere challenges.cloudflare.com no bloqueador de conteúdo ou use outro navegador.';

const tentarEntrar = (usuario: string, senha = SENHA, extra: Record<string, string> = {}) => entrar(null, formulario({ usuario, senha, ...extra }));
const cadastrar = (usuario: string, extra: Record<string, string> = {}) => criarConta(null, formulario({ usuario, senha: SENHA, confirmacao: SENHA, ...extra }));
const recuperar = (campos: Record<string, string>) => recuperarConta(null, formulario({ senha: NOVA, confirmacao: NOVA, ...campos }));

/**
 * O Siteverify da Cloudflare como a documentação descreve a chave secreta de teste que aprova: success só para o
 * token fictício, com example.com e sem ação. Qualquer outro endereço é rede de verdade, e o teste falha.
 */
async function siteverifySimulado(url: string | URL | Request, init?: RequestInit): Promise<Response> {
  if (String(url) !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify') throw new Error(`Rede nos testes: ${String(url)}`);
  await simulado.aoConferir?.();
  if (simulado.cloudflareForaDoAr) throw new TypeError('fetch failed');
  const token = (init?.body as URLSearchParams).get('response');
  return Response.json(token === TOKEN ? { success: true, hostname: 'example.com', 'error-codes': [] } : { success: false, 'error-codes': ['invalid-input-response'] });
}

async function contaComCodigos(nome = novoNome()) {
  const { codigos } = await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario: nome, senha: SENHA } });
  return { nome, codigos };
}

/** Erro de redirect que a ação lançou, como "redirect /painel". */
const redirecionou = async (promessa: Promise<unknown>) => ((await promessa.catch((e: unknown) => e)) as Error).message;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  simulado.banco = banco;
  vi.stubGlobal('fetch', siteverifySimulado);
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await encerrar();
});
beforeEach(async () => {
  await banco.execute(sql`delete from limite_de_taxa`);
  simulado.ip = `10.0.${n % 250}.${(n * 7) % 250}`;
  simulado.cookie = '';
  simulado.guardados.clear();
  simulado.extras = {};
  simulado.cloudflareForaDoAr = false;
  simulado.aoConferir = undefined;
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
    // Não há entrada por e-mail: um endereço é só um nome malformado.
    expect((await tentarEntrar('ana@exemplo.test'))?.campos?.usuario).toBe('Use só letras sem acento, números, ponto e sublinhado.');
    expect((await tentarEntrar('ana', ''))?.campos?.senha).toBe('Informe a senha.');
  });

  it('conta com verificação em duas etapas vai para o código, com o destino preservado', async () => {
    const { nome } = await contaComCodigos();
    await ativarDoisFatores(nome);
    expect(await redirecionou(tentarEntrar(nome, SENHA, { para: '/contas' }))).toBe('redirect /entrar/verificacao?para=%2Fcontas');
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

  it('teto de contas novas por dia no app: 50 sem a verificação contra robôs e 100 com ela; avisa com franqueza e não gasta os cadastros da conexão', async () => {
    const doDia = `cadastro:app:${hojeNoFuso('America/Sao_Paulo')}`;
    await consumirTentativa(doDia, 100, DIA, 50);
    // Robôs sem a verificação fecham a metade deles, mas não a outra.
    expect((await cadastrar(novoNome()))?.erro).toBe(SEM_DESAFIO);
    await consumirTentativa(doDia, 100, DIA, 49);
    expect((await cadastrar(novoNome(), comDesafio))?.codigos).toHaveLength(10);
    const nome = novoNome();
    expect((await cadastrar(nome, comDesafio))?.erro).toBe(
      'A MiNetworth chegou ao limite de contas novas de hoje, que existe para o app continuar gratuito. Tente de novo amanhã.',
    );
    expect(await banco.select().from(user).where(eq(user.username, nome))).toHaveLength(0);
    // As recusas devolveram a própria vaga: a contagem ficou nas 100, sem passar do teto.
    expect(await consumirTentativa(doDia, 100, DIA, 0)).toBe(true);
    await consumirTentativa(doDia, 100, DIA, -100);
    // As recusadas não gastaram vaga da conexão: 1 + 2 completam as 3 da hora.
    for (let i = 0; i < 2; i++) expect((await cadastrar(novoNome()))?.codigos).toBeDefined();
    expect((await cadastrar(novoNome()))?.erro).toBe('Muitos cadastros seguidos desta conexão. Tente de novo mais tarde.');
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

describe('limites da entrada', () => {
  /** Chave como o banco a guarda (HMAC com o segredo dos testes), para mexer numa contagem só. */
  const guardada = (chave: string) => createHmac('sha256', 'segredo-dos-testes-de-unidade-0123456789').update(chave).digest('base64url');
  const voltarNoTempo = (segundos: number) =>
    banco.execute(sql`update limite_de_taxa set janela_iniciada_em = janela_iniciada_em - make_interval(secs => ${segundos})`);
  /** Entra e devolve o cookie do navegador reconhecido que a entrada gravou. */
  async function entrarEGuardarNavegador(nome: string) {
    simulado.guardados.clear();
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    const guardados = new Map(simulado.guardados);
    expect(guardados.size).toBe(1);
    simulado.guardados.clear();
    return guardados;
  }

  it('5 senhas erradas livres por nome, de qualquer IP; depois, espera de 30 s que dobra a cada erro, até para a senha certa', async () => {
    const { nome } = await contaComCodigos();
    for (let i = 0; i < 5; i++) {
      simulado.ip = `10.20.${i}.1`;
      expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    }
    simulado.ip = '10.20.9.9';
    const espiao = vi.spyOn(autenticacao().api, 'signInUsername');
    expect((await tentarEntrar(nome))?.erro).toBe(ESPERA_NO_NOME);
    // Na espera, a senha nem é conferida: não há hash.
    expect(espiao).not.toHaveBeenCalled();
    espiao.mockRestore();
    await voltarNoTempo(31);
    expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    // Depois do 6º erro, a espera passa a 60 s.
    await voltarNoTempo(31);
    expect((await tentarEntrar(nome))?.erro).toBe(ESPERA_NO_NOME);
    await voltarNoTempo(30);
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    // A senha certa zerou as falhas: outras 5 livres.
    simulado.guardados.clear();
    for (let i = 0; i < 5; i++) expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
  }, 30_000);

  it('nome que não existe passa pela mesma espera, com as mesmas mensagens', async () => {
    const inexistente = novoNome('ninguem');
    for (let i = 0; i < 5; i++) expect((await tentarEntrar(inexistente, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    expect((await tentarEntrar(inexistente))?.erro).toBe(ESPERA_NO_NOME);
  });

  it('a espera chega a 1 hora; com 100 erros seguidos, para até a senha certa num navegador reconhecido ou um código de recuperação', async () => {
    const { nome, codigos } = await contaComCodigos();
    const doDono = await entrarEGuardarNavegador(nome);
    const falhas = guardada(`entrar:falhas:${nome}`);
    await banco.execute(sql`insert into limite_de_taxa values (${falhas}, 20, now() - interval '59 minutes')`);
    expect((await tentarEntrar(nome))?.erro).toBe(ESPERA_NO_NOME);
    await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '61 minutes' where chave = ${falhas}`);
    expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);

    await banco.execute(sql`update limite_de_taxa set contagem = 100, janela_iniciada_em = now() - interval '23 hours' where chave = ${falhas}`);
    expect((await tentarEntrar(nome))?.erro).toBe(ESPERA_NO_NOME);
    // O dono, no navegador de sempre, entra; e a entrada dele zera a contagem do nome.
    simulado.guardados = new Map(doDono);
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    simulado.guardados.clear();
    expect(await banco.execute(sql`select 1 from limite_de_taxa where chave = ${falhas}`)).toMatchObject({ rows: [] });

    // Sem navegador reconhecido: o código de recuperação troca a senha e acaba com a espera.
    await banco.execute(sql`insert into limite_de_taxa values (${falhas}, 100, now())`);
    expect((await tentarEntrar(nome))?.erro).toBe(ESPERA_NO_NOME);
    expect(await redirecionou(recuperar({ usuario: nome, codigo: codigos[0]! }))).toBe('redirect /entrar?senha=redefinida&restantes=9');
    expect(await redirecionou(tentarEntrar(nome, NOVA))).toBe('redirect /painel');
  }, 30_000);

  it('o navegador reconhecido entra com o nome em espera; conta só as próprias falhas e vale só para aquele nome', async () => {
    const { nome } = await contaComCodigos();
    const outro = (await contaComCodigos()).nome;
    const doDono = await entrarEGuardarNavegador(nome);
    for (let i = 0; i < 5; i++) expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    expect((await tentarEntrar(nome))?.erro).toBe(ESPERA_NO_NOME);

    simulado.guardados = new Map(doDono);
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    // O cookie é de outra conta: para esta, o navegador é desconhecido.
    simulado.guardados = new Map(doDono);
    for (let i = 0; i < 5; i++) expect((await tentarEntrar(outro, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    expect((await tentarEntrar(outro))?.erro).toBe(ESPERA_NO_NOME);
    // Cookie adulterado também não vale.
    const [nomeDoCookie, valor] = [...doDono][0]!;
    simulado.guardados = new Map([[nomeDoCookie!, `${valor!.split('.')[0]}.assinatura-falsa`]]);
    expect((await tentarEntrar(outro))?.erro).toBe(ESPERA_NO_NOME);
    // Erros vindos do próprio navegador reconhecido também esperam, contados à parte.
    simulado.guardados = new Map(doDono);
    for (let i = 0; i < 5; i++) expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    expect((await tentarEntrar(nome))?.erro).toBe(ESPERA_NO_NOME);
  }, 40_000);

  it('trocar a senha com um código de recuperação invalida o navegador reconhecido de quem entrou com a senha antiga', async () => {
    const { nome, codigos } = await contaComCodigos();
    const comSenhaAntiga = await entrarEGuardarNavegador(nome);
    expect(await redirecionou(recuperar({ usuario: nome, codigo: codigos[0]! }))).toBe('redirect /entrar?senha=redefinida&restantes=9');
    for (let i = 0; i < 5; i++) expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    // O cookie antigo não pula mais a espera do nome, nem com a senha nova.
    simulado.guardados = new Map(comSenhaAntiga);
    expect((await tentarEntrar(nome, NOVA))?.erro).toBe(ESPERA_NO_NOME);
  }, 30_000);

  it('CGNAT: muita gente atrás do mesmo IP entra; um atacante no IP só esgota as falhas, e quem já entrou no navegador continua entrando', async () => {
    simulado.ip = '10.77.0.1';
    const contas: { nome: string; navegador: Map<string, string> }[] = [];
    // 25 entradas certas seguidas passam das 20 falhas por conexão a cada 15 minutos: as certas não contam.
    for (let i = 0; i < 25; i++) {
      const { nome } = await contaComCodigos();
      contas.push({ nome, navegador: await entrarEGuardarNavegador(nome) });
    }
    for (let i = 0; i < 20; i++) expect((await tentarEntrar(novoNome('robo'), 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    expect((await tentarEntrar(contas[0]!.nome))?.erro).toBe(CONEXAO_NO_LIMITE);
    for (const { nome, navegador } of contas.slice(0, 5)) {
      simulado.guardados = new Map(navegador);
      expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    }
    // De outra conexão, todo mundo entra.
    simulado.guardados.clear();
    simulado.ip = '10.78.0.1';
    expect(await redirecionou(tentarEntrar(contas[0]!.nome))).toBe('redirect /painel');
  }, 90_000);

  it.each([
    ['entrar:ip', 20, 15 * 60],
    ['entrar:ip-hora', 40, 60 * 60],
    ['entrar:ip-dia', 80, 24 * 60 * 60],
  ] as const)('falhas por conexão: %s aceita %i; a recusada não conta e não confere a senha', async (prefixo, maximo, janela) => {
    const { nome } = await contaComCodigos();
    await consumirTentativa(`${prefixo}:${simulado.ip}`, maximo, janela, maximo - 1);
    expect((await tentarEntrar(novoNome('robo'), 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    const espiao = vi.spyOn(autenticacao().api, 'signInUsername');
    expect((await tentarEntrar(nome))?.erro).toBe(CONEXAO_NO_LIMITE);
    expect((await tentarEntrar(nome))?.erro).toBe(CONEXAO_NO_LIMITE);
    expect(espiao).not.toHaveBeenCalled();
    espiao.mockRestore();
    // A falha a mais de antes devolvida libera exatamente uma vaga.
    await consumirTentativa(`${prefixo}:${simulado.ip}`, maximo, janela, -1);
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
  });

  it('navegador reconhecido: 20 senhas erradas por nome por dia, somando os cookies; a 21ª para antes do hash, sem gastar o orçamento', async () => {
    const { nome } = await contaComCodigos();
    const navegadores = [];
    for (let i = 0; i < 5; i++) navegadores.push(await entrarEGuardarNavegador(nome));
    // Cada cookie tem 5 erros livres antes da própria espera: 4 cookies dão os 20 erros do dia, todos conferidos.
    for (const navegador of navegadores.slice(0, 4)) {
      simulado.guardados = new Map(navegador);
      for (let i = 0; i < 5; i++) expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    }
    const orcamento = guardada(`hash:dia:${hojeNoFuso('America/Sao_Paulo')}`);
    const gastos = async () => (await banco.select({ contagem: limiteDeTaxa.contagem }).from(limiteDeTaxa).where(eq(limiteDeTaxa.chave, orcamento)))[0]?.contagem;
    const antes = await gastos();
    const espiao = vi.spyOn(autenticacao().api, 'signInUsername');
    simulado.guardados = new Map(navegadores[4]);
    expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ESPERA_NO_NOME);
    // Com o teto do dia cheio, nem a senha certa é conferida por esse caminho.
    expect((await tentarEntrar(nome))?.erro).toBe(ESPERA_NO_NOME);
    expect(espiao).not.toHaveBeenCalled();
    expect(await gastos()).toBe(antes);
    // Sem o cookie, o caminho comum continua valendo para o dono.
    espiao.mockRestore();
    simulado.guardados.clear();
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
  }, 60_000);

  it('ação reenviada (x-action-forwarded) é recusada antes de qualquer contagem e de qualquer hash', async () => {
    const { nome, codigos } = await contaComCodigos();
    simulado.extras = { 'x-action-forwarded': '1' };
    const espiao = vi.spyOn(autenticacao().api, 'signInUsername');
    await expect(tentarEntrar(nome, 'senha errada de novo')).rejects.toThrow('Ação reenviada recusada.');
    await expect(cadastrar(novoNome())).rejects.toThrow('Ação reenviada recusada.');
    await expect(recuperar({ usuario: nome, codigo: codigos[0]! })).rejects.toThrow('Ação reenviada recusada.');
    await expect(verificarCodigo(null, formulario({ codigo: '123456' }))).rejects.toThrow('Ação reenviada recusada.');
    expect(espiao).not.toHaveBeenCalled();
    expect(await banco.select().from(limiteDeTaxa)).toHaveLength(0);
  });

  it('10 entradas certas por nome por dia; senha errada não gasta essa vaga', async () => {
    const { nome } = await contaComCodigos();
    await consumirTentativa(`entrar:sucessos:${nome}`, 10, DIA, 9);
    expect((await tentarEntrar(nome, 'senha errada de novo'))?.erro).toBe(ENTRADA_RECUSADA);
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    simulado.guardados.clear();
    expect((await tentarEntrar(nome))?.erro).toBe(MUITAS_ENTRADAS);
  });
});

describe('orçamento de hashes do app e verificação contra robôs', () => {
  const doDia = () => `hash:dia:${hojeNoFuso('America/Sao_Paulo')}`;
  const gastar = (quantos: number) => consumirTentativa(doDia(), HASHES_POR_DIA, DIA, quantos);
  /** A contagem do dia é exatamente `quantos` (peso 0 só confere). */
  const gastos = async (quantos: number) =>
    (await consumirTentativa(doDia(), quantos, DIA, 0)) && !(await consumirTentativa(doDia(), quantos - 1, DIA, 0));
  async function contaComNavegador() {
    const { nome, codigos } = await contaComCodigos();
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    const navegador = new Map(simulado.guardados);
    simulado.guardados.clear();
    await banco.execute(sql`delete from limite_de_taxa`);
    return { nome, codigos, navegador };
  }

  it('a conta de docs/SEGURANCA.md: 351 hashes por dia; sem a verificação, 234 para quem provou algo além do nome e 117 para quem não', () => {
    expect(HASHES_POR_DIA).toBe(351);
    expect(HASHES_SEM_DESAFIO).toBe(234);
    expect(HASHES_SEM_DESAFIO_NEM_PROVA).toBe(117);
  });

  it('robôs com muitos IPs e contas próprias levam a contagem até onde alcançam sem a verificação, e quem a resolve ainda entra, cria conta e recupera a conta', async () => {
    const { nome, codigos, navegador } = await contaComNavegador();
    await gastar(HASHES_SEM_DESAFIO);

    expect((await tentarEntrar(nome))?.erro).toBe(SEM_DESAFIO);
    expect((await cadastrar(novoNome()))?.erro).toBe(SEM_DESAFIO);
    expect((await recuperar({ usuario: nome, codigo: codigos[0]! }))?.erro).toBe(SEM_DESAFIO);
    simulado.guardados = new Map(navegador);
    expect((await tentarEntrar(nome))?.erro).toBe(SEM_DESAFIO);

    simulado.guardados.clear();
    expect(await redirecionou(tentarEntrar(nome, SENHA, comDesafio))).toBe('redirect /painel');
    simulado.guardados.clear();
    expect((await cadastrar(novoNome(), comDesafio))?.codigos).toHaveLength(10);
    expect(await redirecionou(recuperar({ usuario: nome, codigo: codigos[0]!, ...comDesafio }))).toBe('redirect /entrar?senha=redefinida&restantes=9');
  }, 30_000);

  it('sem a verificação: navegador desconhecido e cadastro param em 117; navegador reconhecido e recuperação, em 234', async () => {
    const { nome, codigos, navegador } = await contaComNavegador();
    await gastar(HASHES_SEM_DESAFIO_NEM_PROVA);
    expect((await tentarEntrar(nome))?.erro).toBe(SEM_DESAFIO);
    expect((await cadastrar(novoNome()))?.erro).toBe(SEM_DESAFIO);
    simulado.guardados = new Map(navegador);
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    expect(await redirecionou(recuperar({ usuario: nome, codigo: codigos[0]! }))).toBe('redirect /entrar?senha=redefinida&restantes=9');

    await gastar(HASHES_SEM_DESAFIO - HASHES_SEM_DESAFIO_NEM_PROVA - 2);
    expect((await recuperar({ usuario: nome, codigo: codigos[1]! }))?.erro).toBe(SEM_DESAFIO);
    expect(await gastos(HASHES_SEM_DESAFIO)).toBe(true);
  }, 30_000);

  it('com a verificação, o orçamento vai até 351 e então para com a mensagem do limite do dia', async () => {
    const { nome } = await contaComCodigos();
    await gastar(HASHES_POR_DIA - 1);
    expect(await redirecionou(tentarEntrar(nome, SENHA, comDesafio))).toBe('redirect /painel');
    simulado.guardados.clear();
    expect((await tentarEntrar(nome, SENHA, comDesafio))?.erro).toBe(ORCAMENTO_ESGOTADO);
    expect((await cadastrar(novoNome(), comDesafio))?.erro).toBe(ORCAMENTO_ESGOTADO);
  });

  it('robôs insistindo sem a verificação não empurram a contagem para dentro da reserva: cada recusa devolve o que contou', async () => {
    const { nome, codigos } = await contaComCodigos();
    await gastar(HASHES_SEM_DESAFIO_NEM_PROVA);
    for (let i = 0; i < 5; i++) {
      simulado.ip = `10.9.${n++ % 250}.1`;
      expect((await tentarEntrar(novoNome('robo'), 'senha errada de novo'))?.erro).toBe(SEM_DESAFIO);
      expect((await cadastrar(novoNome('robo')))?.erro).toBe(SEM_DESAFIO);
    }
    await gastar(HASHES_SEM_DESAFIO - HASHES_SEM_DESAFIO_NEM_PROVA);
    for (let i = 0; i < 5; i++) {
      simulado.ip = `10.9.${n++ % 250}.2`;
      expect((await recuperar({ usuario: nome, codigo: codigos[0]! }))?.erro).toBe(SEM_DESAFIO);
    }
    expect(await gastos(HASHES_SEM_DESAFIO)).toBe(true);
  }, 30_000);

  it('a verificação é conferida antes de qualquer contagem e de qualquer hash', async () => {
    const { nome, codigos } = await contaComCodigos();
    const hashes = vi.spyOn(autenticacao().api, 'signInUsername');
    const cadastros = vi.spyOn(autenticacao().api, 'criarContaPorUsuario');
    const recuperacoes = vi.spyOn(autenticacao().api, 'redefinirSenhaComCodigo');
    const vistos: { contagens: number; chamadas: number }[] = [];
    simulado.aoConferir = async () => {
      const chamadas = hashes.mock.calls.length + cadastros.mock.calls.length + recuperacoes.mock.calls.length;
      vistos.push({ contagens: (await banco.select().from(limiteDeTaxa)).length, chamadas });
    };
    for (const pedido of [
      () => tentarEntrar(nome, SENHA, comDesafio),
      () => cadastrar(novoNome(), comDesafio),
      () => recuperar({ usuario: nome, codigo: codigos[0]!, ...comDesafio }),
    ]) {
      await banco.execute(sql`delete from limite_de_taxa`);
      await pedido().catch(() => {});
      expect(vistos.at(-1)).toEqual({ contagens: 0, chamadas: vistos.length - 1 });
    }
    expect(vistos).toHaveLength(3);
  }, 30_000);

  it.each([
    ['sem token', {}, false],
    ['token recusado pela Cloudflare (inválido, vencido ou já usado)', { desafio: 'token-que-a-cloudflare-recusa' }, false],
    ['token grande demais, recusado sem consultar a Cloudflare', { desafio: 'x'.repeat(2049) }, false],
    ['Cloudflare fora do ar', comDesafio, true],
  ] as const)('%s: o pedido segue na parte aberta e, com ela esgotada, para sem hash', async (_, extra, foraDoAr) => {
    const { nome } = await contaComCodigos();
    simulado.cloudflareForaDoAr = foraDoAr;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await redirecionou(tentarEntrar(nome, SENHA, extra))).toBe('redirect /painel');
    simulado.guardados.clear();
    await gastar(HASHES_SEM_DESAFIO_NEM_PROVA);
    const hashes = vi.spyOn(autenticacao().api, 'signInUsername');
    expect((await tentarEntrar(nome, SENHA, extra))?.erro).toBe(SEM_DESAFIO);
    expect(hashes).not.toHaveBeenCalled();
    // A Cloudflare fora do ar vai para o log; o visitante sem token, não.
    expect(log).toHaveBeenCalledTimes(foraDoAr ? 2 : 0);
  });

  it('o cadastro barrado pelo orçamento não gasta os 3 cadastros da conexão', async () => {
    await gastar(HASHES_SEM_DESAFIO_NEM_PROVA);
    expect((await cadastrar(novoNome()))?.erro).toBe(SEM_DESAFIO);
    await gastar(-HASHES_SEM_DESAFIO_NEM_PROVA);
    for (let i = 0; i < 3; i++) expect((await cadastrar(novoNome()))?.codigos).toHaveLength(10);
  }, 30_000);

  it('recusa sem hash devolve a vaga: código errado na recuperação e nome já usado no cadastro', async () => {
    const { nome } = await contaComCodigos();
    await gastar(HASHES_SEM_DESAFIO_NEM_PROVA - 1);
    expect((await recuperar({ usuario: nome, codigo: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' }))?.erro).toBe(RECUSADA);
    expect((await cadastrar(nome))?.campos?.usuario).toBe('Esse nome de usuário já está em uso. Escolha outro.');
    // A última vaga aberta continua livre.
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /painel');
    simulado.guardados.clear();
    expect((await tentarEntrar(nome))?.erro).toBe(SEM_DESAFIO);
  });

  it('dois cadastros simultâneos com o mesmo nome: quem perde vê o nome em uso, e os dois hashes ficam no orçamento', async () => {
    const nome = novoNome('dupla');
    const resultados = await Promise.all([cadastrar(nome), cadastrar(nome.toUpperCase())]);
    expect(resultados.filter((r) => r?.codigos)).toHaveLength(1);
    expect(resultados.filter((r) => r?.campos?.usuario === 'Esse nome de usuário já está em uso. Escolha outro.')).toHaveLength(1);
    // 2 hashes + 115 = 117: a próxima entrada sem verificação nem navegador reconhecido já passa da parte aberta.
    await gastar(HASHES_SEM_DESAFIO_NEM_PROVA - 2);
    simulado.guardados.clear();
    expect((await tentarEntrar(nome))?.erro).toBe(SEM_DESAFIO);
  }, 20_000);

  it('dois pedidos simultâneos com o mesmo código: quem perde a corrida já fez o hash e não devolve a vaga', async () => {
    const { nome, codigos } = await contaComCodigos();
    const resultados = await Promise.all([0, 1].map(() => recuperar({ usuario: nome, codigo: codigos[0]! }).catch((e: Error) => e.message)));
    expect(resultados).toContain('redirect /entrar?senha=redefinida&restantes=9');
    expect(resultados).toContainEqual({ erro: RECUSADA, usuario: nome });
    // 2 hashes + 115 = 117: a próxima entrada sem verificação nem navegador reconhecido já passa da parte aberta.
    await gastar(HASHES_SEM_DESAFIO_NEM_PROVA - 2);
    expect((await tentarEntrar(nome, NOVA))?.erro).toBe(SEM_DESAFIO);
  }, 20_000);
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

  it('o navegador só é reconhecido depois do código certo, não com a senha sozinha', async () => {
    const { nome } = await contaComCodigos();
    const segredo = await ativarDoisFatores(nome);
    expect(await redirecionou(tentarEntrar(nome))).toBe('redirect /entrar/verificacao?para=%2Fpainel');
    expect(simulado.guardados.size).toBe(0);
    const { headers } = await autenticacao().api.signInUsername({ body: { username: nome, password: SENHA }, returnHeaders: true });
    simulado.cookie = cookieDaSessao(headers);
    expect(await redirecionou(verificar(await createOTP(segredo).totp()))).toBe('redirect /painel');
    expect(simulado.guardados.size).toBe(1);
  });

  it('30 códigos por IP a cada 15 minutos', async () => {
    for (let i = 0; i < 30; i++) expect((await verificar('123456'))?.erro).toBe('Esta verificação não vale mais. Entre de novo com a senha.');
    expect((await verificar('123456'))?.erro).toBe(MUITAS_TENTATIVAS);
  });

  it('o código certo devolve a vaga do IP: atrás de um IP compartilhado, só os erros somam', async () => {
    await consumirTentativa(`2fa:ip:${simulado.ip}`, 30, 15 * 60, 29);
    const { nome } = await contaComCodigos();
    const segredo = await ativarDoisFatores(nome);
    const { headers } = await autenticacao().api.signInUsername({ body: { username: nome, password: SENHA }, returnHeaders: true });
    simulado.cookie = cookieDaSessao(headers);
    expect(await redirecionou(verificar(await createOTP(segredo).totp()))).toBe('redirect /painel');
    // A 30ª vaga continua livre para um erro; a 31ª tentativa para.
    simulado.cookie = '';
    expect((await verificar('123456'))?.erro).toBe('Esta verificação não vale mais. Entre de novo com a senha.');
    expect((await verificar('123456'))?.erro).toBe(MUITAS_TENTATIVAS);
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
