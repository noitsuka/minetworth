import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import type { Banco } from '../banco/transacao';
import { faturaAtual } from '@/dominio/cartao';
import { pagarFatura } from './cartoes';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta, definirArquivamento } from './contas';
import { registrarLancamento } from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

describe('definirArquivamento', () => {
  it('confere o saldo de hoje, trata o efetivado de data futura como pendente e não mostra o valor na recusa', async () => {
    const id = await criarUsuarioDeTeste(banco, 'arquivar');
    const como = comoUsuario(banco, id);
    await como('2026-12-03', (e) => garantirDadosIniciais(e.tx, id));
    const [compras, salario] = await Promise.all([
      como('2026-12-03', (e) => categoriaPeloNome(e, 'Compras', 'despesa')),
      como('2026-12-03', (e) => categoriaPeloNome(e, 'Salário', 'receita')),
    ]);
    const base = { categoriaId: compras!, formaDePagamento: null, parcelas: 1, fatura: null, observacoes: null, etiquetas: [] };
    const [corrente, reserva, outra] = await como('2026-12-03', async (e) => [
      await criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 300000 }),
      await criarConta(e, { nome: 'Reserva', tipo: 'poupanca', cor: 'jade', saldoInicial: 10000 }),
      await criarConta(e, { nome: 'Outra', tipo: 'corrente', cor: 'oliva', saldoInicial: 0 }),
    ]);
    const cartao = await como('2026-12-03', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await como('2026-12-03', async (e) => {
      // Boleto agendado e já marcado como pago: hoje a Reserva ainda mostra R$ 100,00.
      await registrarLancamento(e, { ...base, tipo: 'despesa', descricao: 'Boleto', valor: 10000, data: '2026-12-20', contaId: reserva, efetivado: true });
      await registrarLancamento(e, {
        ...base,
        tipo: 'receita',
        categoriaId: salario!,
        descricao: 'Reembolso',
        valor: 5000,
        data: '2026-12-20',
        contaId: outra,
        efetivado: true,
      });
      await registrarLancamento(e, { ...base, tipo: 'despesa', descricao: 'Fone', valor: 20000, parcelas: 2, data: '2026-12-02', contaId: cartao, efetivado: true });
    });
    await como('2026-12-04', (e) => pagarFatura(e, { cartaoId: cartao, fatura: '2026-12-01', contaId: corrente, valor: 10000, data: '2026-12-04' }));

    const recusa = (contaId: string) =>
      como('2026-12-04', (e) => definirArquivamento(e, contaId, true)).then(
        () => 'arquivou',
        (erro: Error) => erro.message,
      );
    const naReserva = await recusa(reserva);
    expect(naReserva).toMatch(/ainda tem saldo/);
    expect(naReserva).not.toMatch(/R\$/);
    // Saldo zero hoje, mas o reembolso de 20/12 ainda entra na projeção.
    expect(await recusa(outra)).toMatch(/data futura/);
    // No cartão, a parcela de janeiro nasce efetivada com data futura e continua sendo dívida.
    const noCartao = await recusa(cartao);
    expect(noCartao).toMatch(/a pagar/);
    expect(noCartao).not.toMatch(/R\$/);
  });

  it('não arquiva cartão com crédito de pagamento a mais: o crédito sumiria do patrimônio', async () => {
    const id = await criarUsuarioDeTeste(banco, 'credito');
    const como = comoUsuario(banco, id);
    await como('2026-12-03', (e) => garantirDadosIniciais(e.tx, id));
    const corrente = await como('2026-12-03', (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 100000 }));
    const cartao = await como('2026-12-03', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    // Pagou R$ 50,00 na fatura atual, ainda vazia: o cartão fica com crédito.
    const atual = faturaAtual({ diaFechamento: 3, diaVencimento: 10 }, '2026-12-04');
    await como('2026-12-04', (e) => pagarFatura(e, { cartaoId: cartao, fatura: atual, contaId: corrente, valor: 5000, data: '2026-12-04' }));
    const recusa = await como('2026-12-04', (e) => definirArquivamento(e, cartao, true)).then(
      () => 'arquivou',
      (erro: Error) => erro.message,
    );
    expect(recusa).toMatch(/crédito/);
    expect(recusa).not.toMatch(/R\$/);
  });

  it('no cartão, as recusas dizem o que dá para fazer: devolver o crédito, esperar a data, excluir ou mudar a data', async () => {
    const id = await criarUsuarioDeTeste(banco, 'recusas-do-cartao');
    const como = comoUsuario(banco, id);
    await como('2026-12-03', (e) => garantirDadosIniciais(e.tx, id));
    const compras = await como('2026-12-03', (e) => categoriaPeloNome(e, 'Compras', 'despesa'));
    const corrente = await como('2026-12-03', (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 100000 }));
    const [comCredito, comCompraFutura] = await como('2026-12-03', async (e) => [
      await criarCartao(e, { nome: 'Com crédito', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
      await criarCartao(e, { nome: 'Com compra futura', cor: 'ambar', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    ]);
    await como('2026-12-04', (e) => pagarFatura(e, { cartaoId: comCredito, fatura: '2027-01-01', contaId: corrente, valor: 5000, data: '2026-12-04' }));
    await como('2026-12-04', (e) =>
      registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Passagem',
        valor: 30000,
        data: '2026-12-20',
        contaId: comCompraFutura,
        categoriaId: compras!,
        efetivado: true,
        formaDePagamento: null,
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      }),
    );
    const recusa = (cartaoId: string) =>
      como('2026-12-04', (e) => definirArquivamento(e, cartaoId, true)).then(
        () => 'arquivou',
        (erro: Error) => erro.message,
      );

    const credito = await recusa(comCredito);
    expect(credito).toMatch(/estorno/);
    expect(credito).toMatch(/devolv/);
    expect(credito).not.toMatch(/R\$/);
    // Compra no cartão não é marcada como paga: quem paga é a fatura.
    const futura = await recusa(comCompraFutura);
    expect(futura).toMatch(/data/);
    expect(futura).not.toMatch(/pag[oa]s/);
    expect(futura).not.toMatch(/R\$/);
  });
});
