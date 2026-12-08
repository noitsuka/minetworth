import { createHmac } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hojeNoFuso } from '@/dominio/datas';
import { criarBancoDeTeste } from '@/servidor/banco/banco-de-teste';
import { limiteDeTaxa } from '@/servidor/banco/esquema';
import type { Banco } from '@/servidor/banco/transacao';
import { ErroDeNegocio } from '@/servidor/erros';
import { BYTES_LIDOS_POR_DIA, LEITURAS_DO_APP_ESGOTADAS } from '@/servidor/limite-de-taxa';
import { importar, prepararPrevia } from './acoes';
import { GET } from './exportar/route';

// A ação, a rota e os limites reais, contra um PGlite; a sessão e os casos de uso são simulados. O que
// importa aqui é quantas leituras pesadas cada pessoa faz por dia e quantas linhas a importação conta.
const simulado = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  return {
    banco: undefined as unknown,
    usuarioId: 'u1',
    prepararImportacao: vi.fn(),
    confirmarImportacao: vi.fn(),
    exportarDados: vi.fn(),
    exportarLancamentosCsv: vi.fn(),
    bytesDaConferencia: vi.fn(),
    bytesDaExportacao: vi.fn(),
  };
});
vi.mock('@/servidor/banco/cliente', () => ({ banco: () => simulado.banco }));
vi.mock('@/servidor/sessao', () => ({
  obterSessao: async () => ({ user: { id: simulado.usuarioId } }),
  obterContexto: async () => ({ usuarioId: simulado.usuarioId }),
  noEscopoDoUsuario: (operacao: (e: object) => unknown) => operacao({ usuarioId: simulado.usuarioId, hoje: '2026-12-08' }),
}));
vi.mock('@/servidor/casos-de-uso/dados', () => ({
  prepararImportacao: simulado.prepararImportacao,
  confirmarImportacao: simulado.confirmarImportacao,
  desfazerImportacao: vi.fn(),
  exportarDados: simulado.exportarDados,
  exportarLancamentosCsv: simulado.exportarLancamentosCsv,
  bytesDaConferencia: simulado.bytesDaConferencia,
  bytesDaExportacao: simulado.bytesDaExportacao,
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));

let banco: Banco;
let encerrar: () => Promise<void>;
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
  simulado.usuarioId = `u-${crypto.randomUUID()}`;
  simulado.prepararImportacao.mockReset().mockResolvedValue([]);
  simulado.confirmarImportacao.mockReset().mockResolvedValue({ loteId: crypto.randomUUID(), importadas: 3, efetivadas: 0 });
  simulado.exportarDados.mockReset().mockResolvedValue({ lancamentos: [] });
  simulado.exportarLancamentosCsv.mockReset().mockResolvedValue('data;valor\n');
  simulado.bytesDaConferencia.mockReset().mockResolvedValue(0);
  simulado.bytesDaExportacao.mockReset().mockResolvedValue(0);
});

const extrato = (quantas: number) =>
  JSON.stringify(Array.from({ length: quantas }, (_, i) => ({ data: '2026-12-01', valor: -1000 - i, descricao: `Compra ${i}`, idExterno: null })));

/** Contagem de hoje, lida pela chave em HMAC com o segredo dos testes; 0 sem linha. */
async function contagem(nome: string) {
  const chave = createHmac('sha256', 'segredo-dos-testes-de-unidade-0123456789').update(`${nome}:${hojeNoFuso('America/Sao_Paulo')}`).digest('base64url');
  const [linha] = await banco.select({ contagem: limiteDeTaxa.contagem }).from(limiteDeTaxa).where(eq(limiteDeTaxa.chave, chave));
  return linha?.contagem ?? 0;
}
const linhasDoDia = () => contagem(`linhas:usuario:${simulado.usuarioId}`);
const lidosNoApp = () => contagem('leitura:app');

describe('conferência do extrato (prévia)', () => {
  it('30 arquivos por pessoa por dia; o 31º é recusado sem ler o banco, e outra pessoa continua', async () => {
    const contaId = crypto.randomUUID();
    for (let i = 0; i < 30; i++) expect(await prepararPrevia(contaId, extrato(2))).toEqual({ ok: true, previa: [] });
    expect(await prepararPrevia(contaId, extrato(2))).toEqual({
      ok: false,
      erro: 'Você já conferiu 30 arquivos hoje. Tente de novo depois da meia-noite, no horário de Brasília.',
    });
    expect(simulado.prepararImportacao).toHaveBeenCalledTimes(30);
    simulado.usuarioId = `u-${crypto.randomUUID()}`;
    expect(await prepararPrevia(contaId, extrato(2))).toEqual({ ok: true, previa: [] });
  });

  it('os bytes que ela lê contam no teto do app; acima dele, recusa sem ler e devolve a conferência da pessoa', async () => {
    const contaId = crypto.randomUUID();
    const tresQuartos = Math.floor(BYTES_LIDOS_POR_DIA * 0.75);
    simulado.bytesDaConferencia.mockResolvedValue(tresQuartos);
    expect(await prepararPrevia(contaId, extrato(2))).toEqual({ ok: true, previa: [] });
    expect(await prepararPrevia(contaId, extrato(2))).toEqual({ ok: false, erro: LEITURAS_DO_APP_ESGOTADAS });
    expect(simulado.prepararImportacao).toHaveBeenCalledOnce();
    expect(await lidosNoApp()).toBe(tresQuartos);
    expect(await contagem(`previa:usuario:${simulado.usuarioId}`)).toBe(1);
    simulado.bytesDaConferencia.mockResolvedValue(BYTES_LIDOS_POR_DIA - tresQuartos);
    expect(await prepararPrevia(contaId, extrato(2))).toEqual({ ok: true, previa: [] });
    expect(simulado.bytesDaConferencia).toHaveBeenLastCalledWith(expect.anything(), { contaId, transacoes: JSON.parse(extrato(2)) });
  });

  it('arquivo malformado não gasta conferência', async () => {
    for (let i = 0; i < 31; i++) expect((await prepararPrevia(crypto.randomUUID(), '[]')).ok).toBe(false);
    expect(await prepararPrevia(crypto.randomUUID(), extrato(1))).toEqual({ ok: true, previa: [] });
  });
});

describe('importação', () => {
  const dados = (json: string) => ({ contaId: crypto.randomUUID(), json, categoriaDeDespesaId: crypto.randomUUID(), categoriaDeReceitaId: '' });

  it('cada transação conta uma linha no teto do dia', async () => {
    expect(await importar(dados(extrato(3)))).toMatchObject({ ok: true, importadas: 3 });
    expect(await linhasDoDia()).toBe(3);
  });

  it('lê o mesmo que a conferência e conta no teto do app; acima dele, recusa sem ler nem gravar e devolve as linhas', async () => {
    simulado.bytesDaConferencia.mockResolvedValue(BYTES_LIDOS_POR_DIA + 1);
    expect(await importar(dados(extrato(2)))).toEqual({ ok: false, erro: LEITURAS_DO_APP_ESGOTADAS });
    expect(simulado.confirmarImportacao).not.toHaveBeenCalled();
    expect(await linhasDoDia()).toBe(0);
    expect(await lidosNoApp()).toBe(0);
    simulado.bytesDaConferencia.mockResolvedValue(10_000);
    expect(await importar(dados(extrato(2)))).toMatchObject({ ok: true });
    expect(await lidosNoApp()).toBe(10_000);
  });

  it('extrato recusado pelo caso de uso não gasta as linhas do dia', async () => {
    simulado.confirmarImportacao.mockRejectedValue(new ErroDeNegocio('A conta Corrente está arquivada.'));
    expect(await importar(dados(extrato(5)))).toEqual({ ok: false, erro: 'A conta Corrente está arquivada.' });
    expect(await linhasDoDia()).toBe(0);
  });
});

describe('exportação', () => {
  const baixar = (busca: string) => GET({ nextUrl: new URL(`http://localhost/configuracoes/dados/exportar?${busca}`) } as unknown as NextRequest);

  it('10 arquivos por pessoa por dia, JSON e CSV juntos; o 11º recebe 429 com o motivo, sem ler o banco', async () => {
    for (let i = 0; i < 5; i++) expect((await baixar('formato=json')).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await baixar('formato=csv&de=2026-01-01&ate=2026-12-31')).status).toBe(200);
    const recusa = await baixar('formato=json');
    expect(recusa.status).toBe(429);
    expect(await recusa.text()).toBe('Você já baixou 10 arquivos hoje. Tente de novo depois da meia-noite, no horário de Brasília.');
    expect(recusa.headers.get('Cache-Control')).toBe('no-store');
    expect(simulado.exportarDados).toHaveBeenCalledTimes(5);
    expect(simulado.exportarLancamentosCsv).toHaveBeenCalledTimes(5);
  });

  it('os bytes que ela lê contam no teto do app; acima dele, 429 com o motivo, sem ler, e a vaga da pessoa volta', async () => {
    simulado.bytesDaExportacao.mockResolvedValue(BYTES_LIDOS_POR_DIA + 1);
    const recusa = await baixar('formato=json');
    expect(recusa.status).toBe(429);
    expect(await recusa.text()).toBe(LEITURAS_DO_APP_ESGOTADAS);
    expect(simulado.exportarDados).not.toHaveBeenCalled();
    simulado.bytesDaExportacao.mockResolvedValue(1_000);
    for (let i = 0; i < 10; i++) expect((await baixar('formato=json')).status).toBe(200);
    expect(await lidosNoApp()).toBe(10_000);
  });

  it('JSON mede a conta inteira; CSV, os lançamentos do período, já na ordem certa', async () => {
    await baixar('formato=json');
    expect(simulado.bytesDaExportacao).toHaveBeenLastCalledWith(expect.anything(), undefined);
    await baixar('formato=csv&de=2026-12-31&ate=2026-01-01');
    expect(simulado.bytesDaExportacao).toHaveBeenLastCalledWith(expect.anything(), { de: '2026-01-01', ate: '2026-12-31' });
    expect(simulado.exportarLancamentosCsv).toHaveBeenLastCalledWith(expect.anything(), { de: '2026-01-01', ate: '2026-12-31' });
  });

  it('pedido inválido não gasta exportação', async () => {
    for (let i = 0; i < 11; i++) expect((await baixar('formato=pdf')).status).toBe(400);
    expect((await baixar('formato=json')).status).toBe(200);
  });
});
