import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adicionarParceladaAntiga, corrigir, devolver, levarSaldo, pagar, salvarCartao } from './acoes';

// Só quantas linhas a ação declara ao teto de gravações antes de gravar: o teto em si está em
// src/servidor/limite-de-taxa.test.ts, e os casos de uso e a sessão são simulados.
const simulado = vi.hoisted(() => ({ limitarEscritas: vi.fn(), caso: vi.fn() }));
vi.mock('@/servidor/sessao', () => ({
  obterContexto: async () => ({ usuarioId: 'u1' }),
  noEscopoDoUsuario: (operacao: (e: object) => unknown) => operacao({ hoje: '2026-12-08' }),
}));
vi.mock('@/servidor/limite-de-taxa', () => ({ limitarEscritas: simulado.limitarEscritas }));
vi.mock('@/servidor/casos-de-uso/cartoes', () => ({
  pagarFatura: simulado.caso,
  devolverCredito: simulado.caso,
  levarSaldoParaProximaFatura: simulado.caso,
  cancelarParcelasFuturas: simulado.caso,
  corrigirFatura: simulado.caso,
  registrarCompraParceladaAntiga: simulado.caso,
}));
vi.mock('@/servidor/casos-de-uso/contas', () => ({ criarCartao: simulado.caso, editarConta: vi.fn() }));
vi.mock('@/servidor/casos-de-uso/lancamentos', () => ({ estornarLancamento: vi.fn(), MAXIMO_DE_PARCELAS: 480 }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

const formulario = (campos: Record<string, string>) => {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
};
const cartaoId = crypto.randomUUID();
const contaId = crypto.randomUUID();

beforeEach(() => {
  simulado.limitarEscritas.mockReset().mockResolvedValue(async () => {});
  simulado.caso.mockReset().mockResolvedValue(undefined);
});

describe('cartões: linhas contadas no teto do dia', () => {
  it('pagar a fatura grava as duas pernas da transferência e conta 2 linhas', async () => {
    const dados = formulario({ cartaoId, fatura: '2026-12-01', contaId, valor: '350,00', data: '2026-12-08' });
    await expect(pagar(null, dados)).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 2);
    expect(simulado.caso).toHaveBeenCalledOnce();
  });

  it('devolver o crédito grava a saída do cartão e a entrada na conta e conta 2 linhas', async () => {
    const dados = formulario({ cartaoId, contaId, valor: '40,00', data: '2026-12-08' });
    await expect(devolver(null, dados)).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 2);
    expect(simulado.caso).toHaveBeenCalledOnce();
  });

  it('levar o saldo para a próxima fatura grava os dois ajustes e conta 2 linhas', async () => {
    await expect(levarSaldo(null, formulario({ cartaoId, fatura: '2026-11-01' }))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 2);
    expect(simulado.caso).toHaveBeenCalledOnce();
  });

  it('o cadastro conta os dois ajustes da situação e cada parcela que falta das compras antigas', async () => {
    simulado.caso.mockResolvedValue(cartaoId);
    const dados = formulario({
      nome: 'Cartão',
      cor: 'violeta',
      limite: '5.000,00',
      diaFechamento: '10',
      diaVencimento: '20',
      faturaFechada: 'parte',
      faltaPagar: '300,00',
      'parcelada-0-descricao': 'Geladeira',
      'parcelada-0-valor': '250,00',
      'parcelada-0-parcela': '5',
      'parcelada-0-total': '10',
    });
    await expect(salvarCartao(null, dados)).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 2 + 6);
    expect(simulado.caso).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ faltaPagarDaFechada: 30000, gastosDaAtual: 0, parceladas: [{ descricao: 'Geladeira', valorDaParcela: 25000, parcela: 5, totalDeParcelas: 10 }] }),
    );
  });

  it('compra parcelada antiga num cartão já cadastrado conta as parcelas que faltam; corrigir a fatura, um ajuste', async () => {
    const parcelada = formulario({ cartaoId, descricao: 'TV', valor: '199,90', parcela: '11', total: '12' });
    await expect(adicionarParceladaAntiga(null, parcelada)).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1', 1, 2);

    simulado.limitarEscritas.mockClear();
    await expect(corrigir(null, formulario({ cartaoId, fatura: '2026-12-01', faltaPagar: '' }))).rejects.toThrow(/^redirect /);
    expect(simulado.limitarEscritas).toHaveBeenCalledWith('u1');
    expect(simulado.caso).toHaveBeenLastCalledWith(expect.anything(), { cartaoId, fatura: '2026-12-01', faltaPagar: 0 });
  });
});
