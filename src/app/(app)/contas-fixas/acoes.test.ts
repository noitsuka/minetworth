import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarContaFixa, salvarContaFixa } from './acoes';

// Só quantas linhas a ação declara ao teto de gravações antes de gravar: o teto está em
// src/servidor/limite-de-taxa.test.ts, e o número de vencimentos por frequência em recorrencias.test.ts.
const simulado = vi.hoisted(() => ({ limitarEscritas: vi.fn(), criarRecorrencia: vi.fn(), editarRecorrencia: vi.fn() }));
vi.mock('@/servidor/sessao', () => ({ obterContexto: async () => ({ usuarioId: 'u1' }), noEscopoDoUsuario: (operacao: (e: object) => unknown) => operacao({}) }));
vi.mock('@/servidor/limite-de-taxa', () => ({ limitarEscritas: simulado.limitarEscritas }));
vi.mock('@/servidor/casos-de-uso/recorrencias', async (importar) => ({
  ...(await importar<typeof import('@/servidor/casos-de-uso/recorrencias')>()),
  criarRecorrencia: simulado.criarRecorrencia,
  editarRecorrencia: simulado.editarRecorrencia,
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  const base = { tipo: 'despesa', descricao: 'Feira', valor: '150,00', contaId: crypto.randomUUID(), categoriaId: crypto.randomUUID(), inicio: '2026-12-08' };
  for (const [chave, valor] of Object.entries({ ...base, ...campos })) dados.set(chave, valor);
  return dados;
};

beforeEach(() => {
  simulado.limitarEscritas.mockReset().mockResolvedValue(async () => {});
  simulado.criarRecorrencia.mockReset().mockResolvedValue('serie');
  simulado.editarRecorrencia.mockReset().mockResolvedValue(undefined);
});

describe('contas fixas: linhas contadas no teto do dia', () => {
  it('a série semanal nova conta os 57 vencimentos que pode gravar de uma vez; a mensal, 13', async () => {
    await expect(criarContaFixa(null, formulario({ frequencia: 'semanal' }))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenLastCalledWith('u1', 1, 57);
    await expect(criarContaFixa(null, formulario({ frequencia: 'mensal' }))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenLastCalledWith('u1', 1, 13);
  });

  it('a edição declara os vencimentos da frequência nova, porque mudar a regra recria os pendentes', async () => {
    await expect(salvarContaFixa(null, formulario({ id: crypto.randomUUID(), frequencia: 'semanal' }))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 57);
    expect(simulado.editarRecorrencia).toHaveBeenCalledOnce();
  });
});
