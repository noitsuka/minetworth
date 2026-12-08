import { beforeEach, describe, expect, it, vi } from 'vitest';
import { salvarConta } from './acoes';

// Só a validação da ação: o caso de uso e a sessão são simulados.
const simulado = vi.hoisted(() => ({ criarConta: vi.fn(), editarConta: vi.fn() }));
vi.mock('@/servidor/sessao', () => ({ obterContexto: async () => ({ usuarioId: 'u1' }), noEscopoDoUsuario: (operacao: (e: object) => unknown) => operacao({}) }));
vi.mock('@/servidor/limite-de-taxa', () => ({ limitarEscritas: async () => {} }));
vi.mock('@/servidor/casos-de-uso/contas', () => ({ criarConta: simulado.criarConta, editarConta: simulado.editarConta }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

const ID = '0b6f6a1e-5b7e-4c1a-9a51-3c2f8d1e7a10';
const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
};

beforeEach(() => {
  simulado.criarConta.mockReset().mockResolvedValue(ID);
  simulado.editarConta.mockReset().mockResolvedValue(undefined);
});

describe('salvarConta', () => {
  it('no cadastro, sem nome, a conta fica com o nome do tipo', async () => {
    await expect(salvarConta(null, formulario({ nome: '', tipo: 'corrente', cor: 'jade', saldo: '0,00' }))).rejects.toThrow(`redirect /contas/${ID}`);
    expect(simulado.criarConta).toHaveBeenCalledWith({}, expect.objectContaining({ nome: 'Conta corrente' }));
  });

  it('na edição, o nome apagado é recusado, e a conta não é renomeada', async () => {
    const estado = await salvarConta(null, formulario({ id: ID, nome: '  ', tipo: 'corrente', cor: 'jade' }));
    expect(estado).toMatchObject({ ok: false, campos: { nome: 'Informe o nome da conta.' } });
    expect(simulado.editarConta).not.toHaveBeenCalled();
  });
});
