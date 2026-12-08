import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { divida } from '../banco/esquema';
import type { Banco } from '../banco/transacao';
import { pagarFatura } from './cartoes';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta } from './contas';
import { registrarPagamentoDeDivida } from './dividas';
import { type NovoLancamento, definirEfetivado, estornarLancamento, registrarLancamento, registrarTransferencia } from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';
import { criarRecorrencia } from './recorrencias';
import {
  type Regime,
  comprometimentoDaRenda,
  evolucaoPatrimonial,
  faturasPorMes,
  fixosEVariaveis,
  gastosPorCategoria,
  receitasEDespesasPorMes,
} from './relatorios';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

type DadosDoLancamento = Pick<NovoLancamento, 'descricao' | 'valor' | 'data' | 'contaId' | 'categoriaId'> & Partial<NovoLancamento>;

async function novoUsuario(nome: string) {
  const id = await criarUsuarioDeTeste(banco, nome);
  const como = comoUsuario(banco, id);
  await como('2026-10-01', (e) => garantirDadosIniciais(e.tx, id));
  const categoria = (n: string, tipo: 'receita' | 'despesa' = 'despesa') =>
    como('2026-10-01', (e) => categoriaPeloNome(e, n, tipo)).then((c) => c!);
  const lancar = (hoje: string, dados: DadosDoLancamento) =>
    como(hoje, (e) =>
      registrarLancamento(e, {
        tipo: 'despesa',
        efetivado: true,
        formaDePagamento: null,
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
        ...dados,
      }),
    );
  const conta = (nome: string, tipo: 'corrente' | 'investimento', saldoInicial: number, hoje = '2026-11-01') =>
    como(hoje, (e) => criarConta(e, { nome, tipo, cor: 'azul', saldoInicial }));
  const cartao = (nome: string, diaFechamento: number, diaVencimento: number) =>
    como('2026-11-01', (e) => criarCartao(e, { nome, cor: 'violeta', limite: 500000, diaFechamento, diaVencimento }));
  const novaDivida = (criadaEm: string, dados: Partial<typeof divida.$inferInsert> = {}) =>
    como(criadaEm.slice(0, 10), (e) =>
      e.tx
        .insert(divida)
        .values({ usuarioId: id, credor: 'Banco', valorOriginal: 300000, ...dados, criadaEm: new Date(criadaEm) })
        .returning({ id: divida.id })
        .then(([d]) => d!.id),
    );
  return { id, como, categoria, lancar, conta, cartao, novaDivida };
}

/**
 * Corrente com 5.000,00 e salário de 3.000,00 em novembro. No cartão (fecha dia 3, vence
 * dia 10): notebook de 900,00 em 3x em 20/11 e fone de 150,00 em 05/12. Faturas de
 * dezembro (300,00) e janeiro (450,00) pagas pela corrente; mercado de 200,00 no Pix e
 * aporte de 1.000,00 num investimento em dezembro.
 */
async function cenarioComCartao() {
  const u = await novoUsuario('relatorios');
  const corrente = await u.conta('Corrente', 'corrente', 500000);
  const reserva = await u.conta('Reserva', 'investimento', 0);
  const cartao = await u.cartao('Cartão', 3, 10);
  const compras = await u.categoria('Compras');
  await u.lancar('2026-11-05', {
    tipo: 'receita',
    descricao: 'Salário',
    valor: 300000,
    data: '2026-11-05',
    contaId: corrente,
    categoriaId: await u.categoria('Salário', 'receita'),
  });
  // Parcelas em 20/11, 20/12 e 20/01, nas faturas de dezembro, janeiro e fevereiro.
  await u.lancar('2026-11-20', { descricao: 'Notebook', valor: 90000, data: '2026-11-20', contaId: cartao, categoriaId: compras, parcelas: 3 });
  // Depois do fechamento: fatura de janeiro.
  await u.lancar('2026-12-05', { descricao: 'Fone', valor: 15000, data: '2026-12-05', contaId: cartao, categoriaId: compras });
  await u.como('2026-12-10', (e) => pagarFatura(e, { cartaoId: cartao, fatura: '2026-12-01', contaId: corrente, valor: 30000, data: '2026-12-10' }));
  await u.lancar('2026-12-15', {
    descricao: 'Mercado',
    valor: 20000,
    data: '2026-12-15',
    contaId: corrente,
    categoriaId: await u.categoria('Mercado'),
    formaDePagamento: 'pix',
  });
  await u.como('2026-12-20', (e) =>
    registrarTransferencia(e, { origemId: corrente, destinoId: reserva, valor: 100000, data: '2026-12-20', descricao: 'Aporte', efetivado: true, fatura: null }),
  );
  await u.como('2027-01-10', (e) => pagarFatura(e, { cartaoId: cartao, fatura: '2027-01-01', contaId: corrente, valor: 45000, data: '2027-01-10' }));
  return u;
}

describe('receitas e despesas por mês', () => {
  it('compra no cartão conta na competência pela parcela e no caixa pelo pagamento, nunca nos dois; aporte não é despesa', async () => {
    const { como } = await cenarioComCartao();
    const resumo = (regime: Regime) =>
      como('2027-01-15', (e) => receitasEDespesasPorMes(e, { de: '2026-10', ate: '2027-02', regime })).then((meses) =>
        meses.map((m) => [m.mes, m.receitas, m.despesas]),
      );

    expect(await resumo('competencia')).toEqual([
      ['2026-10', 0, 0],
      ['2026-11', 300000, 30000],
      ['2026-12', 0, 30000 + 15000 + 20000],
      // A 3ª parcela é de 20/01; hoje é 15/01: ainda não aconteceu.
      ['2027-01', 0, 0],
      ['2027-02', 0, 0],
    ]);
    expect((await como('2027-01-20', (e) => receitasEDespesasPorMes(e, { de: '2027-01', ate: '2027-01', regime: 'competencia' })))[0]).toMatchObject({
      despesas: 30000,
    });
    expect(await resumo('caixa')).toEqual([
      ['2026-10', 0, 0],
      ['2026-11', 300000, 0],
      ['2026-12', 0, 30000 + 20000],
      ['2027-01', 0, 45000],
      ['2027-02', 0, 0],
    ]);
  });

  it('meses sem lançamentos voltam zerados, um por mês', async () => {
    const { como } = await novoUsuario('vazio');
    const meses = await como('2026-12-01', (e) => receitasEDespesasPorMes(e, { de: '2026-11', ate: '2027-01', regime: 'caixa' }));
    expect(meses).toEqual([
      { mes: '2026-11', receitas: 0, despesas: 0 },
      { mes: '2026-12', receitas: 0, despesas: 0 },
      { mes: '2027-01', receitas: 0, despesas: 0 },
    ]);
  });
});

describe('gastos por categoria', () => {
  it('estorno reduz a categoria; pendentes e outros meses ficam de fora', async () => {
    const u = await novoUsuario('categorias');
    const corrente = await u.conta('Corrente', 'corrente', 0);
    const cartao = await u.cartao('Cartão', 3, 10);
    const compras = await u.categoria('Compras');
    const mercado = await u.categoria('Mercado');
    const [jaqueta] = await u.lancar('2026-12-05', { descricao: 'Jaqueta', valor: 40000, data: '2026-12-05', contaId: cartao, categoriaId: compras });
    await u.como('2026-12-08', (e) => estornarLancamento(e, jaqueta!, { valor: 10000, data: '2026-12-08', fatura: null }));
    await u.lancar('2026-12-09', { descricao: 'Feira', valor: 10000, data: '2026-12-09', contaId: corrente, categoriaId: mercado });
    await u.lancar('2026-11-30', { descricao: 'Feira', valor: 5000, data: '2026-11-30', contaId: corrente, categoriaId: mercado });
    await u.lancar('2026-12-09', { descricao: 'Feira', valor: 7000, data: '2026-12-20', contaId: corrente, categoriaId: mercado, efetivado: false });

    const dezembro = await u.como('2026-12-31', (e) => gastosPorCategoria(e, { de: '2026-12', ate: '2026-12' }));
    expect(dezembro.map((g) => [g.nome, g.total, g.participacao])).toEqual([
      ['Compras', 30000, 0.75],
      ['Mercado', 10000, 0.25],
    ]);

    // Estorno sozinho no mês não vira gasto negativo na lista.
    await u.como('2027-01-05', (e) => estornarLancamento(e, jaqueta!, { valor: 5000, data: '2027-01-05', fatura: null }));
    expect(await u.como('2027-01-31', (e) => gastosPorCategoria(e, { de: '2027-01', ate: '2027-01' }))).toEqual([]);
  });
});

describe('evolução patrimonial', () => {
  it('reconstrói a posição de cada fim de mês; no mês atual, a de hoje', async () => {
    const { como } = await cenarioComCartao();
    const meses = await como('2027-01-15', (e) => evolucaoPatrimonial(e, { de: '2026-10', ate: '2027-02' }));
    expect(meses.map((m) => [m.mes, m.contas, m.investimentos, m.cartoes, m.dividas, m.patrimonioLiquido])).toEqual([
      ['2026-10', 0, 0, 0, 0, 0],
      // O notebook em 3x é dívida inteira desde a compra, como no limite usado do cartão.
      ['2026-11', 800000, 0, 90000, 0, 710000],
      // Saem fatura (300,00), mercado (200,00) e aporte (1.000,00, que vai para o investimento).
      // Cartão: 900,00 + 150,00 − 300,00 pagos.
      ['2026-12', 650000, 100000, 75000, 0, 675000],
      // Fatura de janeiro paga (450,00); falta a 3ª parcela, de 20/01.
      ['2027-01', 605000, 100000, 30000, 0, 675000],
      ['2027-02', 605000, 100000, 30000, 0, 675000],
    ]);
  });

  it('dívida entra no cadastro e diminui a cada parcela paga', async () => {
    const u = await novoUsuario('divida');
    const corrente = await u.conta('Corrente', 'corrente', 1000000, '2026-10-01');
    const dividaId = await u.novaDivida('2026-10-15T15:00:00Z');
    const categoriaId = await u.categoria('Dívidas e empréstimos');
    // Pago antes do cadastro: sai da conta, mas nunca foi dívida no app.
    await u.lancar('2026-10-15', { descricao: 'Banco', valor: 20000, data: '2026-10-05', contaId: corrente, categoriaId, dividaId });
    const parcelas = await u.lancar('2026-10-15', {
      descricao: 'Banco',
      valor: 300000,
      data: '2026-11-10',
      contaId: corrente,
      categoriaId,
      dividaId,
      parcelas: 3,
      efetivado: false,
    });
    await u.como('2026-11-10', (e) => definirEfetivado(e, parcelas[0]!, true));
    await u.como('2026-12-10', (e) => definirEfetivado(e, parcelas[1]!, true));

    const meses = await u.como('2027-01-15', (e) => evolucaoPatrimonial(e, { de: '2026-09', ate: '2027-01' }));
    expect(meses.map((m) => [m.mes, m.contas, m.dividas, m.patrimonioLiquido])).toEqual([
      ['2026-09', 0, 0, 0],
      ['2026-10', 980000, 300000, 680000],
      ['2026-11', 880000, 200000, 680000],
      ['2026-12', 780000, 100000, 680000],
      // A 3ª parcela venceu em 10/01 e segue em aberto.
      ['2027-01', 780000, 100000, 680000],
    ]);
  });

  it('dívida sem cronograma entra pelo valor original, menos o pago, como na tela de dívidas', async () => {
    const u = await novoUsuario('divida-sem-cronograma');
    const corrente = await u.conta('Corrente', 'corrente', 500000, '2026-10-01');
    const tioJoao = await u.novaDivida('2026-10-15T15:00:00Z', { credor: 'Tio João' });
    await u.como('2026-11-10', (e) => registrarPagamentoDeDivida(e, tioJoao, { valor: 50000, data: '2026-11-10', contaId: corrente }));
    // O credor informou o saldo em 05/12: vale dali em diante.
    await u.novaDivida('2026-11-20T15:00:00Z', {
      credor: 'Pai',
      valorOriginal: 1000000,
      pagoAntesDoCadastro: 200000,
      saldoInformado: 700000,
      saldoInformadoEm: '2026-12-05',
    });
    // Quitada sem pagamento final: deixa de pesar no mês da quitação.
    await u.novaDivida('2026-10-01T15:00:00Z', { credor: 'Amiga', valorOriginal: 40000, quitadaEm: '2026-11-25' });

    const meses = await u.como('2026-12-31', (e) => evolucaoPatrimonial(e, { de: '2026-10', ate: '2026-12' }));
    expect(meses.map((m) => [m.mes, m.contas, m.dividas, m.patrimonioLiquido])).toEqual([
      ['2026-10', 500000, 300000 + 40000, 160000],
      ['2026-11', 450000, 250000 + 800000, -600000],
      ['2026-12', 450000, 250000 + 700000, -500000],
    ]);
  });
});

describe('fixos e variáveis, comprometimento da renda', () => {
  /**
   * Dezembro: salário de 4.000,00 recebido e freela de 1.000,00 previsto; aluguel de 1.500,00
   * (conta fixa, pago); 2ª parcela de 200,00 do notebook no cartão, com estorno de 100,00;
   * mercado de 300,00; 1ª parcela de 900,00 de uma dívida, ainda pendente.
   */
  async function cenarioDeCompromissos() {
    const u = await novoUsuario('compromissos');
    const corrente = await u.conta('Corrente', 'corrente', 0);
    const cartao = await u.cartao('Cartão', 3, 10);
    await u.lancar('2026-12-05', {
      tipo: 'receita',
      descricao: 'Salário',
      valor: 400000,
      data: '2026-12-05',
      contaId: corrente,
      categoriaId: await u.categoria('Salário', 'receita'),
    });
    await u.lancar('2026-12-05', {
      tipo: 'receita',
      descricao: 'Freela',
      valor: 100000,
      data: '2026-12-20',
      contaId: corrente,
      categoriaId: await u.categoria('Trabalhos extras', 'receita'),
      efetivado: false,
    });
    const moradia = await u.categoria('Moradia');
    await u.como('2026-12-08', (e) =>
      criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Aluguel',
        valor: 150000,
        contaId: corrente,
        categoriaId: moradia,
        formaDePagamento: 'boleto',
        frequencia: 'mensal',
        inicio: '2026-12-08',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: true,
      }),
    );
    const notebook = await u.lancar('2026-11-20', {
      descricao: 'Notebook',
      valor: 60000,
      data: '2026-11-20',
      contaId: cartao,
      categoriaId: await u.categoria('Compras'),
      parcelas: 3,
    });
    await u.como('2026-12-22', (e) => estornarLancamento(e, notebook[1]!, { valor: 10000, data: '2026-12-22', fatura: null }));
    await u.lancar('2026-12-10', { descricao: 'Mercado', valor: 30000, data: '2026-12-10', contaId: corrente, categoriaId: await u.categoria('Mercado') });
    await u.lancar('2026-12-01', {
      descricao: 'Banco',
      valor: 270000,
      data: '2026-12-15',
      contaId: corrente,
      categoriaId: await u.categoria('Dívidas e empréstimos'),
      dividaId: await u.novaDivida('2026-12-01T12:00:00Z'),
      parcelas: 3,
      efetivado: false,
    });
    return u;
  }

  it('separa recorrentes, parceladas e avulsas; o estorno fica no grupo da compra', async () => {
    const { como } = await cenarioDeCompromissos();
    const periodo = { de: '2026-11', ate: '2027-01' };
    const meses = await como('2026-12-31', (e) => fixosEVariaveis(e, periodo));
    expect(meses).toEqual([
      { mes: '2026-11', recorrentes: 0, parceladas: 20000, avulsas: 0 },
      // A parcela pendente da dívida ainda não é despesa realizada.
      { mes: '2026-12', recorrentes: 150000, parceladas: 20000 - 10000, avulsas: 30000 },
      // A 3ª parcela do notebook é de 20/01, depois de hoje.
      { mes: '2027-01', recorrentes: 0, parceladas: 0, avulsas: 0 },
    ]);

    const competencia = await como('2026-12-31', (e) => receitasEDespesasPorMes(e, { ...periodo, regime: 'competencia' }));
    expect(competencia.map((m) => m.despesas)).toEqual(meses.map((m) => m.recorrentes + m.parceladas + m.avulsas));
  });

  it('divide compromissos pagos e pendentes pelas receitas recebidas e previstas', async () => {
    const { como } = await cenarioDeCompromissos();
    expect(await como('2026-12-31', (e) => comprometimentoDaRenda(e, '2026-12'))).toEqual({
      mes: '2026-12',
      compromissos: 150000 + 20000 - 10000 + 90000,
      receitas: 400000 + 100000,
      proporcao: 0.5,
    });
    expect(await como('2026-12-31', (e) => comprometimentoDaRenda(e, '2026-11'))).toEqual({
      mes: '2026-11',
      compromissos: 20000,
      receitas: 0,
      proporcao: null,
    });
  });
});

describe('faturas por mês', () => {
  it('total de cada fatura de cada cartão pelo mês do vencimento', async () => {
    const u = await cenarioComCartao();
    // Fecha dia 25 e vence dia 5 do mês seguinte: compra de 10/12 vence em janeiro.
    const viagem = await u.cartao('Viagem', 25, 5);
    await u.lancar('2026-12-10', { descricao: 'Hotel', valor: 8000, data: '2026-12-10', contaId: viagem, categoriaId: await u.categoria('Lazer') });

    const meses = await u.como('2027-01-15', (e) => faturasPorMes(e, { de: '2026-11', ate: '2027-03' }));
    expect(meses.map((m) => [m.mes, m.faturas.map((f) => [f.nome, f.total])])).toEqual([
      ['2026-11', []],
      ['2026-12', [['Cartão', 30000]]],
      [
        '2027-01',
        [
          ['Cartão', 30000 + 15000],
          ['Viagem', 8000],
        ],
      ],
      ['2027-02', [['Cartão', 30000]]],
      ['2027-03', []],
    ]);
    // Em 15/01, o Cartão (fecha dia 3) já fechou a fatura de janeiro e recebe as compras na de fevereiro.
    expect(meses.flatMap((m) => m.faturas.filter((f) => f.aberta).map((f) => [m.mes, f.nome]))).toEqual([['2027-02', 'Cartão']]);
  });
});

describe('isolamento nos relatórios', () => {
  it('um usuário só vê os próprios lançamentos', async () => {
    await cenarioComCartao();
    const bia = await novoUsuario('bia');
    const conta = await bia.conta('Da Bia', 'corrente', 100000, '2026-12-01');
    await bia.lancar('2026-12-02', { descricao: 'Feira', valor: 5000, data: '2026-12-02', contaId: conta, categoriaId: await bia.categoria('Mercado') });

    const periodo = { de: '2026-11', ate: '2026-12' };
    await bia.como('2026-12-31', async (e) => {
      expect((await receitasEDespesasPorMes(e, { ...periodo, regime: 'competencia' })).map((m) => m.despesas)).toEqual([0, 5000]);
      expect((await receitasEDespesasPorMes(e, { ...periodo, regime: 'caixa' })).map((m) => m.despesas)).toEqual([0, 5000]);
      expect((await gastosPorCategoria(e, periodo)).map((g) => [g.nome, g.total])).toEqual([['Mercado', 5000]]);
      expect((await evolucaoPatrimonial(e, periodo)).map((m) => m.patrimonioLiquido)).toEqual([0, 95000]);
      expect((await fixosEVariaveis(e, periodo)).map((m) => m.avulsas)).toEqual([0, 5000]);
      expect(await comprometimentoDaRenda(e, '2026-12')).toMatchObject({ compromissos: 0, receitas: 0 });
      expect((await faturasPorMes(e, periodo)).flatMap((m) => m.faturas)).toEqual([]);
    });
  });
});
