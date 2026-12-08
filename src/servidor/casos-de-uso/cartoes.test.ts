import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import type { Banco } from '../banco/transacao';
import { devolverCredito, listarFaturas, pagarFatura } from './cartoes';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta, definirArquivamento, listarContas } from './contas';
import { definirEfetivado, estornarLancamento, pernasDaTransferencia, registrarLancamento } from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

describe('devolução de crédito', () => {
  /** Compra de R$ 100,00 na fatura de dezembro paga com R$ 150,00: o cartão fica com R$ 50,00 de crédito. */
  async function cenario(nome: string) {
    const id = await criarUsuarioDeTeste(banco, nome);
    const como = comoUsuario(banco, id);
    await como('2026-11-20', (e) => garantirDadosIniciais(e.tx, id));
    const compras = (await como('2026-11-20', (e) => categoriaPeloNome(e, 'Compras', 'despesa')))!;
    const corrente = await como('2026-11-20', (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 100000 }));
    const cartao = await como('2026-11-20', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    const [compra] = await como('2026-11-20', (e) =>
      registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Mercado',
        valor: 10000,
        data: '2026-11-20',
        contaId: cartao,
        categoriaId: compras,
        efetivado: true,
        formaDePagamento: null,
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      }),
    );
    await como('2026-12-05', (e) => pagarFatura(e, { cartaoId: cartao, fatura: '2026-12-01', contaId: corrente, valor: 15000, data: '2026-12-05' }));
    const devolver = (valor: number, contaId = corrente, cartaoId = cartao, data = '2026-12-05') =>
      como('2026-12-05', (e) => devolverCredito(e, { cartaoId, contaId, valor, data }));
    const saldos = async () => {
      const contas = await como('2026-12-05', (e) => listarContas(e, { incluirArquivadas: true }));
      return { corrente: contas.find((c) => c.id === corrente)?.saldo, cartao: contas.find((c) => c.id === cartao)?.saldo };
    };
    return { como, corrente, cartao, compra: compra!, devolver, saldos };
  }

  it('devolve até o crédito para a conta, a fatura atual não fica devida e o cartão arquiva', async () => {
    const { como, cartao, devolver, saldos } = await cenario('devolver-credito');
    expect(await saldos()).toEqual({ corrente: 100000 - 15000, cartao: 5000 });

    await expect(devolver(5001)).rejects.toThrow(/passar do crédito/);
    await devolver(3000);
    expect(await saldos()).toEqual({ corrente: 100000 - 15000 + 3000, cartao: 2000 });
    // O crédito de dezembro passa para janeiro, a fatura atual; a devolução sai dele.
    const faturas = await como('2026-12-05', (e) => listarFaturas(e, cartao));
    expect(faturas.map((f) => [f.fatura, f.saldo])).toEqual([
      ['2026-12-01', 0],
      ['2027-01-01', -2000],
    ]);

    await devolver(2000);
    expect(await saldos()).toEqual({ corrente: 100000 - 15000 + 5000, cartao: 0 });
    const [janeiro] = await como('2026-12-05', (e) => listarFaturas(e, cartao, { desde: '2027-01-01', ate: '2027-01-01' }));
    // A devolução não conta como pagamento: tem campo próprio na fatura.
    expect(janeiro).toMatchObject({ creditoAnterior: 5000, pago: 0, devolvido: 5000, saldo: 0, situacao: 'aberta' });
    await expect(devolver(1)).rejects.toThrow(/não tem crédito/);

    await como('2026-12-05', (e) => definirArquivamento(e, cartao, true));
  });

  it('a devolução não fica pendente, nem pedida pela perna da conta', async () => {
    const { como, devolver, saldos } = await cenario('devolucao-pendente');
    const transferenciaId = await devolver(5000);
    const pernas = await como('2026-12-05', (e) => pernasDaTransferencia(e, transferenciaId));
    for (const perna of [pernas.entrada, pernas.saida]) {
      await expect(como('2026-12-05', (e) => definirEfetivado(e, perna.id, false))).rejects.toThrow(/não fica a receber|pagas pela fatura/);
    }
    expect(await saldos()).toEqual({ corrente: 100000 - 15000 + 5000, cartao: 0 });
  });

  it('só devolve o crédito que chegou à fatura atual', async () => {
    const { como, cartao, corrente, compra, devolver } = await cenario('devolver-estorno-futuro');
    // Estorno com data de janeiro: entra na fatura de fevereiro, depois da atual. O cartão soma R$ 150,00 de crédito.
    await como('2026-12-05', (e) => estornarLancamento(e, compra, { valor: 10000, data: '2027-01-10', fatura: null }));

    await expect(devolver(5001)).rejects.toThrow(/passar do crédito/);
    await devolver(5000);
    const faturas = await como('2026-12-05', (e) => listarFaturas(e, cartao));
    expect(faturas.map((f) => [f.fatura, f.saldo])).toEqual([
      ['2026-12-01', 0],
      ['2027-01-01', 0],
      ['2027-02-01', -10000],
    ]);
    await expect(devolver(1)).rejects.toThrow(/não tem crédito/);

    // Quando a fatura de fevereiro abre, o crédito do estorno chega a ela e pode voltar para a conta.
    await como('2027-01-10', (e) => devolverCredito(e, { cartaoId: cartao, contaId: corrente, valor: 10000, data: '2027-01-10' }));
    const [fevereiro] = await como('2027-01-10', (e) => listarFaturas(e, cartao, { desde: '2027-02-01', ate: '2027-02-01' }));
    expect(fevereiro).toMatchObject({ total: -10000, devolvido: 10000, saldo: 0, situacao: 'aberta' });
    await como('2027-01-10', (e) => definirArquivamento(e, cartao, true));
  });

  it('recusa conta de destino que é cartão ou está arquivada, data futura, valor zero e cartão arquivado', async () => {
    const { como, devolver, saldos } = await cenario('devolver-recusas');
    const outroCartao = await como('2026-12-05', (e) =>
      criarCartao(e, { nome: 'Outro cartão', cor: 'ambar', limite: 100000, diaFechamento: 3, diaVencimento: 10 }),
    );
    const antiga = await como('2026-12-05', (e) => criarConta(e, { nome: 'Antiga', tipo: 'corrente', cor: 'jade', saldoInicial: 0 }));
    await como('2026-12-05', (e) => definirArquivamento(e, antiga, true));

    await expect(devolver(1000, outroCartao)).rejects.toThrow(/não para um cartão/);
    await expect(devolver(1000, antiga)).rejects.toThrow(/arquivada/);
    await expect(devolver(1000, undefined, undefined, '2026-12-06')).rejects.toThrow(/futura/);
    await expect(devolver(0)).rejects.toThrow(/maior que zero/);
    await expect(devolver(1000, undefined, outroCartao)).rejects.toThrow(/não tem crédito/);
    await como('2026-12-05', (e) => definirArquivamento(e, outroCartao, true));
    await expect(devolver(1000, undefined, outroCartao)).rejects.toThrow(/arquivad/);
    expect((await saldos()).cartao).toBe(5000);
  });
});
