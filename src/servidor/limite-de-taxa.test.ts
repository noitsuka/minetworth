import { createHmac, randomInt } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hojeNoFuso } from '@/dominio/datas';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from './banco/banco-de-teste';
import { limiteDeTaxa } from './banco/esquema';
import type { Banco } from './banco/transacao';
import { categoriaPeloNome } from './casos-de-uso/categorias';
import { criarConta } from './casos-de-uso/contas';
import { garantirDadosIniciais } from './casos-de-uso/novo-usuario';
import {
  BYTES_LIDOS_POR_DIA,
  chaveDoIp,
  consumirComEspera,
  consumirTentativa,
  DIA,
  ipDaRequisicao,
  LINHAS_DO_APP_ESGOTADAS,
  LINHAS_DO_USUARIO_ESGOTADAS,
  LINHAS_POR_DIA,
  LINHAS_POR_USUARIO_POR_DIA,
  limitarBytesLidos,
  limitarEscritas,
  limitarLeitura,
  zerarTentativas,
} from './limite-de-taxa';

const cabecalho = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  return { valores: {} as Record<string, string>, banco: undefined as unknown };
});
vi.mock('next/headers', () => ({ headers: async () => new Headers(cabecalho.valores) }));
vi.mock('./banco/cliente', () => ({ banco: () => cabecalho.banco }));

let banco: Banco;
let encerrar: () => Promise<void>;
beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  cabecalho.banco = banco;
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await encerrar();
});

describe('chave do IP nos limites', () => {
  it('IPv4 fica como veio', () => {
    expect(chaveDoIp('10.140.212.43')).toBe('10.140.212.43');
  });

  it('IPv6 conta pelo /64: endereços do mesmo prefixo dão a mesma chave, em qualquer grafia', () => {
    const chave = chaveDoIp('2001:db8:8e18:7db3::1');
    expect(chave).toBe('2001:db8:8e18:7db3::/64');
    expect(chaveDoIp('2001:0db8:8E18:7db3:0000:0000:0000:ffff')).toBe(chave);
    expect(chaveDoIp('2001:db8:8e18:7db3:a1b2:c3d4:e5f6:789')).toBe(chave);
    expect(chaveDoIp('2001:db8:8e18:7db4::1')).not.toBe(chave);
  });

  it('o "::" pode estar no começo, no meio ou no fim', () => {
    expect(chaveDoIp('::1')).toBe('0:0:0:0::/64');
    expect(chaveDoIp('fe80::')).toBe('fe80:0:0:0::/64');
    expect(chaveDoIp('2001:db8::7db3:1:2:3')).toBe('2001:db8:0:0::/64');
  });

  it('IPv4 mapeado em IPv6 volta a ser o IPv4, nas duas grafias', () => {
    expect(chaveDoIp('::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(chaveDoIp('::FFFF:a00:1')).toBe('10.0.0.1');
  });

  it('valor que não é IP fica como veio', () => {
    expect(chaveDoIp('desconhecido')).toBe('desconhecido');
    expect(chaveDoIp('2001:db8::zz')).toBe('2001:db8::zz');
  });

  it('ipDaRequisicao usa o primeiro endereço de x-forwarded-for, já como chave', async () => {
    cabecalho.valores = { 'x-forwarded-for': '2001:db8:8e18:7db3::abcd, 10.0.0.9' };
    expect(await ipDaRequisicao()).toBe('2001:db8:8e18:7db3::/64');
    cabecalho.valores = {};
    expect(await ipDaRequisicao()).toBe('desconhecido');
  });

  it('ação reenviada (x-action-forwarded) é recusada, venha de onde vier: o Next aceita o cabeçalho vindo do cliente', async () => {
    cabecalho.valores = { 'x-forwarded-for': '10.0.0.9', 'x-action-forwarded': '1' };
    await expect(ipDaRequisicao()).rejects.toThrow('Ação reenviada recusada.');
    cabecalho.valores = { 'x-action-forwarded': '' };
    await expect(ipDaRequisicao()).rejects.toThrow('Ação reenviada recusada.');
  });
});

describe('contagens no banco', () => {
  const voltar = (segundos: number) => banco.execute(sql`update limite_de_taxa set janela_iniciada_em = janela_iniciada_em - make_interval(secs => ${segundos})`);

  it('janela fixa: soma o peso, recusa acima do máximo, aceita devolução e recomeça quando a janela passa', async () => {
    const chave = `teste:janela:${crypto.randomUUID()}`;
    expect(await consumirTentativa(chave, 3, 60, 2)).toBe(true);
    expect(await consumirTentativa(chave, 3, 60)).toBe(true);
    expect(await consumirTentativa(chave, 3, 60)).toBe(false);
    expect(await consumirTentativa(chave, 3, 60, -2)).toBe(true);
    await voltar(61);
    expect(await consumirTentativa(chave, 3, 60, 3)).toBe(true);
  });

  it('o banco guarda HMAC da chave, nunca o IP ou o nome', async () => {
    await consumirTentativa('teste:ip:10.9.8.7', 5, 60);
    const chaves = await banco.select({ chave: limiteDeTaxa.chave }).from(limiteDeTaxa);
    expect(chaves.length).toBeGreaterThan(0);
    expect(chaves.some((r) => r.chave.includes('10.9.8.7'))).toBe(false);
  });

  it('espera crescente: pedidos simultâneos não passam juntos pelas 5 tentativas livres', async () => {
    const chave = `teste:espera:${crypto.randomUUID()}`;
    const resultados = await Promise.all(Array.from({ length: 12 }, () => consumirComEspera(chave)));
    expect(resultados.filter(Boolean)).toHaveLength(5);
  });

  it('espera crescente: 30 s, 60 s, 120 s…, no máximo 1 hora; zerar recomeça das livres; um dia parado também', async () => {
    const chave = `teste:espera:${crypto.randomUUID()}`;
    for (let i = 0; i < 5; i++) expect(await consumirComEspera(chave)).toBe(true);
    for (const espera of [30, 60, 120, 240]) {
      await voltar(espera - 2);
      expect(await consumirComEspera(chave)).toBe(false);
      await voltar(2);
      expect(await consumirComEspera(chave)).toBe(true);
    }
    await zerarTentativas(chave);
    for (let i = 0; i < 5; i++) expect(await consumirComEspera(chave)).toBe(true);
    expect(await consumirComEspera(chave)).toBe(false);
    await voltar(24 * 60 * 60 + 1);
    for (let i = 0; i < 5; i++) expect(await consumirComEspera(chave)).toBe(true);
  });
});


describe('teto de gravações', () => {
  const dia = hojeNoFuso('America/Sao_Paulo');
  const novoUsuario = () => `usuario-${crypto.randomUUID()}`;
  const doUsuario = (usuarioId: string) => `linhas:usuario:${usuarioId}:${dia}`;
  const DO_APP = `linhas:app:${dia}`;
  /** Contagem guardada, lida pela chave em HMAC com o segredo dos testes; 0 sem linha. */
  const contagem = async (chave: string) => {
    const guardada = createHmac('sha256', 'segredo-dos-testes-de-unidade-0123456789').update(chave).digest('base64url');
    const [linha] = await banco.select({ contagem: limiteDeTaxa.contagem }).from(limiteDeTaxa).where(eq(limiteDeTaxa.chave, guardada));
    return linha?.contagem ?? 0;
  };

  it('60 pedidos por minuto por usuário', async () => {
    const usuario = novoUsuario();
    await limitarEscritas(usuario, 60);
    await expect(limitarEscritas(usuario)).rejects.toThrow('Muitas gravações seguidas. Espere um minuto e tente de novo.');
  });

  it('um parcelamento de 480 conta 480 linhas no dia; passar de 10 mil é recusado antes de gravar, sem gastar nada', async () => {
    const usuario = novoUsuario();
    await limitarEscritas(usuario, 1, 480);
    expect(await contagem(doUsuario(usuario))).toBe(480);
    // Faltando 1 linha para as 10 mil: um pedido de 2 linhas é recusado e devolve o que contou.
    await consumirTentativa(doUsuario(usuario), LINHAS_POR_USUARIO_POR_DIA, DIA, LINHAS_POR_USUARIO_POR_DIA - 480 - 1);
    await expect(limitarEscritas(usuario, 1, 2)).rejects.toThrow(LINHAS_DO_USUARIO_ESGOTADAS);
    expect(await contagem(doUsuario(usuario))).toBe(LINHAS_POR_USUARIO_POR_DIA - 1);
    await limitarEscritas(usuario);
    await expect(limitarEscritas(usuario)).rejects.toThrow(LINHAS_DO_USUARIO_ESGOTADAS);
    // Outra pessoa continua gravando.
    await limitarEscritas(novoUsuario(), 1, 480);
  });

  it('com 15 mil linhas no app, ninguém grava até a meia-noite, e o recusado não gasta as próprias linhas', async () => {
    const usuario = novoUsuario();
    await consumirTentativa(DO_APP, LINHAS_POR_DIA, DIA, LINHAS_POR_DIA - (await contagem(DO_APP)) - 480);
    await limitarEscritas(usuario, 1, 480);
    expect(await contagem(DO_APP)).toBe(LINHAS_POR_DIA);
    await expect(limitarEscritas(usuario)).rejects.toThrow(LINHAS_DO_APP_ESGOTADAS);
    const outro = novoUsuario();
    await expect(limitarEscritas(outro)).rejects.toThrow(LINHAS_DO_APP_ESGOTADAS);
    expect(await contagem(doUsuario(usuario))).toBe(480);
    expect(await contagem(doUsuario(outro))).toBe(0);
    expect(await contagem(DO_APP)).toBe(LINHAS_POR_DIA);
    await consumirTentativa(DO_APP, LINHAS_POR_DIA, DIA, -LINHAS_POR_DIA);
  });

  it('a função devolvida devolve as linhas de quem descobriu depois que nada foi gravado', async () => {
    const usuario = novoUsuario();
    const antes = await contagem(DO_APP);
    const devolverLinhas = await limitarEscritas(usuario, 10, 5000);
    expect(await contagem(doUsuario(usuario))).toBe(5000);
    expect(await contagem(DO_APP)).toBe(antes + 5000);
    await devolverLinhas();
    expect(await contagem(doUsuario(usuario))).toBe(0);
    expect(await contagem(DO_APP)).toBe(antes);
  });

  it('com o pior lançamento que a validação aceita, 15 mil linhas por dia levam mais de 10 dias para encher o 1 GB do Neon Free', async () => {
    const usuarioId = await criarUsuarioDeTeste(banco, 'armazenamento');
    const como = comoUsuario(banco, usuarioId);
    await como('2026-12-08', (e) => garantirDadosIniciais(e.tx, usuarioId));
    const contaId = await como('2026-12-08', (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
    const categoriaId = await como('2026-12-08', (e) => categoriaPeloNome(e, 'Outras despesas', 'despesa'));
    // Caracteres sorteados, que não comprimem: de 3 bytes nos campos do formulário, que contam unidades UTF-16, e de
    // 4 bytes na descrição importada, que conta caracteres.
    const texto = (n: number, primeiro = 0x4e00) => Array.from({ length: n }, () => String.fromCodePoint(primeiro + randomInt(20_000))).join('');
    const cliente = (banco as unknown as { $client: PGlite }).$client;
    const tamanho = async () => (await cliente.query<{ bytes: number }>(`select pg_total_relation_size('lancamento')::int as bytes`)).rows[0]!.bytes;
    const antes = await tamanho();
    const linhas = 500;
    for (let i = 0; i < linhas; i++) {
      await banco.execute(sql`
        insert into lancamento (usuario_id, conta_id, tipo, descricao, valor, data, efetivado, categoria_id, forma_de_pagamento, fatura,
          parcelamento_id, parcela, total_de_parcelas, observacoes, etiquetas, id_externo, lote_de_importacao, importado_data, importado_valor)
        values (${usuarioId}, ${contaId}, 'despesa', ${texto(120, 0x20000)}, -99999999999, '2026-12-08', true, ${categoriaId},
          'debito_automatico', '2027-01-01', gen_random_uuid(), 480, 480, ${texto(500)}, ${`{${Array.from({ length: 10 }, () => texto(30)).join(',')}}`}::text[],
          ${texto(255)}, gen_random_uuid(), '2026-12-08', -99999999999)`);
    }
    const porLinha = ((await tamanho()) - antes) / linhas;
    expect(porLinha).toBeGreaterThan(5_500);
    expect(LINHAS_POR_DIA * porLinha * 10).toBeLessThanOrEqual(1e9);
  });
});

describe('teto de leituras pesadas', () => {
  const dia = hojeNoFuso('America/Sao_Paulo');
  const DO_APP = `leitura:app:${dia}`;
  const contagem = async (chave: string) => {
    const guardada = createHmac('sha256', 'segredo-dos-testes-de-unidade-0123456789').update(chave).digest('base64url');
    const [linha] = await banco.select({ contagem: limiteDeTaxa.contagem }).from(limiteDeTaxa).where(eq(limiteDeTaxa.chave, guardada));
    return linha?.contagem ?? 0;
  };

  it('metade dos 5 GB de transferência do mês do Neon Free, em bytes, numa janela que encosta em 31 datas', () => {
    expect(BYTES_LIDOS_POR_DIA).toBe(80_645_161);
    expect(BYTES_LIDOS_POR_DIA * 31).toBeLessThanOrEqual(5e9 / 2);
  });

  it('bytes lidos no app, contados antes de ler; a leitura recusada não gasta nada', async () => {
    const antes = await contagem(DO_APP);
    expect(await limitarBytesLidos(10_000)).toBe(true);
    expect(await contagem(DO_APP)).toBe(antes + 10_000);
    // Faltando 1 para o teto: uma leitura de 2 é recusada e devolve o que contou; a de 1 passa.
    await consumirTentativa(DO_APP, BYTES_LIDOS_POR_DIA, DIA, BYTES_LIDOS_POR_DIA - antes - 10_000 - 1);
    expect(await limitarBytesLidos(2)).toBe(false);
    expect(await contagem(DO_APP)).toBe(BYTES_LIDOS_POR_DIA - 1);
    expect(await limitarBytesLidos(1)).toBe(true);
    expect(await limitarBytesLidos(1)).toBe(false);
    await consumirTentativa(DO_APP, BYTES_LIDOS_POR_DIA, DIA, -BYTES_LIDOS_POR_DIA);
  });

  it('uma leitura maior que o integer da contagem é recusada sem erro e sem gastar nada', async () => {
    const antes = await contagem(DO_APP);
    expect(await limitarBytesLidos(40e9)).toBe(false);
    expect(await contagem(DO_APP)).toBe(antes);
    expect(await limitarBytesLidos(1_000)).toBe(true);
  });

  it('o teto do usuário vem antes da contagem; recusada pelo app, a leitura devolve a vaga do usuário', async () => {
    const usuario = `usuario-${crypto.randomUUID()}`;
    const doUsuario = `exportacao:usuario:${usuario}:${dia}`;
    const medir = vi.fn(async () => 300);
    for (let i = 0; i < 2; i++) expect(await limitarLeitura('exportacao', usuario, 2, medir)).toBeNull();
    expect(await limitarLeitura('exportacao', usuario, 2, medir)).toBe('usuario');
    expect(medir).toHaveBeenCalledTimes(2);

    const outro = `usuario-${crypto.randomUUID()}`;
    await consumirTentativa(DO_APP, BYTES_LIDOS_POR_DIA, DIA, BYTES_LIDOS_POR_DIA - (await contagem(DO_APP)));
    expect(await limitarLeitura('exportacao', outro, 2, medir)).toBe('app');
    expect(await contagem(`exportacao:usuario:${outro}:${dia}`)).toBe(0);
    expect(await contagem(DO_APP)).toBe(BYTES_LIDOS_POR_DIA);
    expect(await contagem(doUsuario)).toBe(3);
    await consumirTentativa(DO_APP, BYTES_LIDOS_POR_DIA, DIA, -BYTES_LIDOS_POR_DIA);
  });
});
