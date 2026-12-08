import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarDivida } from './acoes';

// Só quantas linhas a ação declara ao teto de gravações antes de gravar: o teto está em
// src/servidor/limite-de-taxa.test.ts.
const simulado = vi.hoisted(() => ({ limitarEscritas: vi.fn(), criarDivida: vi.fn() }));
vi.mock('@/servidor/sessao', () => ({
  obterContexto: async () => ({ usuarioId: 'u1', hoje: '2026-12-08' }),
  noEscopoDoUsuario: (operacao: (e: object) => unknown) => operacao({}),
}));
vi.mock('@/servidor/limite-de-taxa', () => ({ limitarEscritas: simulado.limitarEscritas }));
vi.mock('@/servidor/casos-de-uso/dividas', () => ({ criarDivida: simulado.criarDivida }));
vi.mock('@/servidor/casos-de-uso/metas', () => ({}));
vi.mock('@/servidor/casos-de-uso/orcamentos', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries({ credor: 'Banco Azul', ...campos })) dados.set(chave, valor);
  return dados;
};

beforeEach(() => {
  simulado.limitarEscritas.mockReset().mockResolvedValue(async () => {});
  simulado.criarDivida.mockReset().mockResolvedValue('divida');
});

describe('criarDivida: linhas contadas no teto do dia', () => {
  it('o cronograma conta uma linha por parcela que falta', async () => {
    const campos = { forma: 'parcelas', totalDeParcelas: '480', parcelasPagas: '10', valorDaParcela: '100,00', proximoVencimento: '2026-12-10', contaId: crypto.randomUUID() };
    await expect(criarDivida(null, formulario(campos))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 470);
    expect(simulado.criarDivida).toHaveBeenCalledOnce();
  });

  it('sem parcelas, conta uma', async () => {
    await expect(criarDivida(null, formulario({ forma: 'sem-parcelas', valorOriginal: '1.000,00' }))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 1);
  });
});
