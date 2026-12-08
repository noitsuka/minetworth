import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroDeNegocio } from '@/servidor/erros';
import { registrar } from './acoes';

// Só quantas linhas a ação declara ao teto de gravações antes de gravar: o teto em si está em
// src/servidor/limite-de-taxa.test.ts, e o caso de uso e a sessão são simulados.
const simulado = vi.hoisted(() => ({
  limitarEscritas: vi.fn(),
  registrarLancamento: vi.fn(),
  registrarComRepeticao: vi.fn(),
  registrarTransferencia: vi.fn(),
}));
vi.mock('@/servidor/sessao', () => ({
  obterContexto: async () => ({ usuarioId: 'u1' }),
  noEscopoDoUsuario: (operacao: (e: object) => unknown) => operacao({ hoje: '2026-12-08' }),
}));
vi.mock('@/servidor/limite-de-taxa', () => ({ limitarEscritas: simulado.limitarEscritas }));
vi.mock('@/servidor/casos-de-uso/lancamentos', () => ({
  registrarLancamento: simulado.registrarLancamento,
  registrarComRepeticao: simulado.registrarComRepeticao,
  registrarTransferencia: simulado.registrarTransferencia,
}));
vi.mock('@/servidor/casos-de-uso/contas', () => ({ obterConta: async () => ({ id: 'destino', cartao: null }) }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  const base = {
    tipo: 'despesa',
    valor: '4.800,00',
    descricao: 'Carnê da loja',
    data: '2026-12-08',
    contaId: crypto.randomUUID(),
    categoriaId: crypto.randomUUID(),
  };
  for (const [chave, valor] of Object.entries({ ...base, ...campos })) dados.set(chave, valor);
  return dados;
};

beforeEach(() => {
  simulado.limitarEscritas.mockReset().mockResolvedValue(async () => {});
  for (const caso of [simulado.registrarLancamento, simulado.registrarComRepeticao, simulado.registrarTransferencia]) caso.mockReset().mockResolvedValue([]);
});

describe('registrar: linhas contadas no teto do dia', () => {
  it('uma despesa em 480 parcelas conta 480 linhas', async () => {
    await expect(registrar(null, formulario({ parcelas: '480' }))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 480);
    expect(simulado.registrarLancamento).toHaveBeenCalledOnce();
  });

  it('com o teto do dia cheio, recusa antes de gravar e mostra o motivo', async () => {
    simulado.limitarEscritas.mockRejectedValue(new ErroDeNegocio('Isso passa do limite de gravações de hoje.'));
    expect(await registrar(null, formulario({ parcelas: '480' }))).toMatchObject({ ok: false, erro: 'Isso passa do limite de gravações de hoje.' });
    expect(simulado.registrarLancamento).not.toHaveBeenCalled();
  });

  it('conta fixa semanal criada pelo "repetir" conta os 57 vencimentos do horizonte e o lançamento de mês passado', async () => {
    await expect(registrar(null, formulario({ repetir: 'semanal' }))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 58);
  });

  it('transferência conta as duas pernas', async () => {
    const campos = { tipo: 'transferencia', origemId: crypto.randomUUID(), destinoId: crypto.randomUUID() };
    await expect(registrar(null, formulario(campos))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 2);
  });
});
