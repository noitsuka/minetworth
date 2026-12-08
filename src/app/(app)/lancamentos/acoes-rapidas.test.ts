import { beforeEach, describe, expect, it, vi } from 'vitest';
import { alternarEfetivado } from './acoes-rapidas';

// Só a ação: o caso de uso, a sessão e o cookie são simulados. A regra de dinheiro (a data volta e o
// saldo também) está em src/servidor/casos-de-uso/lancamentos.test.ts.
const simulado = vi.hoisted(() => ({
  antes: { descricao: 'Luz', data: '2026-12-10', valor: -20000, tipo: 'despesa', efetivado: false },
  definirEfetivado: vi.fn(),
  cookie: vi.fn(),
}));
vi.mock('@/servidor/sessao', () => ({
  obterContexto: async () => ({ usuarioId: 'u1' }),
  noEscopoDoUsuario: (operacao: (e: object) => unknown) => operacao({ hoje: '2026-12-07' }),
}));
vi.mock('@/servidor/limite-de-taxa', () => ({ limitarEscritas: async () => {} }));
vi.mock('@/servidor/casos-de-uso/lancamentos', () => ({ obterLancamento: async () => simulado.antes, definirEfetivado: simulado.definirEfetivado }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: simulado.cookie }) }));

const ID = '0b6f6a1e-5b7e-4c1a-9a51-3c2f8d1e7a10';
const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries({ id: ID, ...campos })) dados.set(chave, valor);
  return dados;
};

beforeEach(() => {
  simulado.definirEfetivado.mockReset().mockResolvedValue(undefined);
  simulado.cookie.mockReset();
});

describe('alternarEfetivado', () => {
  it('marcar como pago usa a data de hoje e guarda o vencimento de antes no cookie do Desfazer', async () => {
    simulado.antes.efetivado = false;
    expect(await alternarEfetivado(null, formulario({ efetivado: 'sim' }))).toEqual({ ok: true });
    expect(simulado.definirEfetivado).toHaveBeenCalledWith(expect.anything(), ID, true, { data: '2026-12-07' });
    expect(JSON.parse(simulado.cookie.mock.calls[0]![1])).toMatchObject({ id: ID, nome: 'Luz', data: '2026-12-10' });
  });

  it('desfazer num lançamento pago devolve a data de antes', async () => {
    simulado.antes.efetivado = true;
    await alternarEfetivado(null, formulario({ efetivado: 'nao', data: '2026-12-10' }));
    expect(simulado.definirEfetivado).toHaveBeenCalledWith(expect.anything(), ID, false, { data: '2026-12-10' });
    expect(simulado.cookie).not.toHaveBeenCalled();
  });

  it('num lançamento que já está pendente, a data enviada é ignorada: não vira edição de data por fora do formulário', async () => {
    simulado.antes.efetivado = false;
    await alternarEfetivado(null, formulario({ efetivado: 'nao', data: '2020-01-01' }));
    expect(simulado.definirEfetivado).toHaveBeenCalledWith(expect.anything(), ID, false, {});
  });
});
