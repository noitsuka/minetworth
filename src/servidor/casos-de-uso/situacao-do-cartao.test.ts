import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inicioDaContaFixa, inicioDaRenda } from '@/app/boas-vindas/regras';
import { projetarSaldo } from '@/dominio/projecao';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { lancamento } from '../banco/esquema';
import type { Banco } from '../banco/transacao';
import { eventosDoMes } from './calendario';
import { cancelarParcelasFuturas, corrigirFatura, listarFaturas, pagarFatura, registrarCompraParceladaAntiga } from './cartoes';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta, listarContas, type SituacaoDoCartao } from './contas';
import { editarLancamento, excluirLancamento, listarLancamentos } from './lancamentos';
import { criarMeta, listarMetas, registrarMovimentoDeMeta } from './metas';
import { garantirDadosIniciais } from './novo-usuario';
import { obterPainel } from './painel';
import { dadosDaProjecao } from './projecao';
import { criarRecorrencia } from './recorrencias';
import { evolucaoPatrimonial, faturasPorMes, gastosPorCategoria, receitasEDespesasPorMes } from './relatorios';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

/*
 * Começar a usar o app no meio do mês: hoje é 16/12/2026. O cartão tem melhor dia de compra 10 e
 * vence no dia 20: a fatura de dezembro fechou em 10/12 e vence em 20/12; a de janeiro está aberta.
 * A conta tem R$ 1.000,00 hoje, já depois de tudo o que a pessoa pagou antes de usar o app.
 */
const HOJE = '2026-12-16';
const CICLO = { diaFechamento: 10, diaVencimento: 20 };
const DEZEMBRO = '2026-12-01';
const JANEIRO = '2027-01-01';

async function comecar(nome: string, situacao: SituacaoDoCartao = {}) {
  const id = await criarUsuarioDeTeste(banco, nome);
  const como = comoUsuario(banco, id);
  await como(HOJE, (e) => garantirDadosIniciais(e.tx, id));
  const contaId = await como(HOJE, (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 100000 }));
  const cartaoId = await como(HOJE, (e) => criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, ...CICLO, ...situacao }));
  const hoje = <T>(fn: Parameters<typeof como<T>>[1]) => como(HOJE, fn);
  const contas = () => hoje((e) => listarContas(e));
  const conta = async () => (await contas()).find((c) => c.id === contaId)!;
  const cartao = async () => (await contas()).find((c) => c.id === cartaoId)!;
  const faturas = () => hoje((e) => listarFaturas(e, cartaoId));
  const fatura = async (f: string) => (await faturas()).find((x) => x.fatura === f);
  const faturasDaProjecao = async (ate = '2027-12-31') =>
    (await hoje((e) => dadosDaProjecao(e, ate))).entrada.movimentos.filter((m) => m.tipo === 'fatura').map((m) => [m.data, m.valor]);
  /** Gastos por categoria e receitas × despesas nas duas visões, de novembro a junho. */
  const relatorios = async () => {
    const periodo = { de: '2026-11', ate: '2027-06' };
    const soma = (meses: { despesas: number }[]) => meses.reduce((t, m) => t + m.despesas, 0);
    return {
      categorias: await hoje((e) => gastosPorCategoria(e, periodo)),
      competencia: soma(await hoje((e) => receitasEDespesasPorMes(e, { ...periodo, regime: 'competencia' }))),
      caixa: soma(await hoje((e) => receitasEDespesasPorMes(e, { ...periodo, regime: 'caixa' }))),
    };
  };
  return { id, como, hoje, contaId, cartaoId, conta, cartao, faturas, fatura, faturasDaProjecao, relatorios };
}

describe('fatura fechada ao cadastrar o cartão', () => {
  it('"Já paguei": nada é lançado; a conta continua com R$ 1.000, sem fatura a pagar e sem os R$ 500 na projeção', async () => {
    const u = await comecar('ja-paguei', { faltaPagarDaFechada: 0 });

    expect((await u.conta()).saldo).toBe(100000);
    expect(await u.hoje((e) => e.tx.select().from(lancamento).where(eq(lancamento.contaId, u.cartaoId)))).toEqual([]);
    // A fechada aparece, paga e zerada, para quem quiser corrigir depois.
    expect(await u.fatura(DEZEMBRO)).toMatchObject({ situacao: 'paga', total: 0, saldo: 0 });
    expect((await u.faturas()).filter((f) => f.saldo > 0)).toEqual([]);
    expect(await u.faturasDaProjecao()).toEqual([]);

    const painel = await u.hoje((e) => obterPainel(e, '2026-12'));
    expect(painel.saldoEmContas).toBe(100000);
    expect(painel.faturas).toEqual([]);
    expect(painel.gasto).toBe(0);
    expect(painel.projecao?.saldoFinal).toBe(100000);
    expect(await u.hoje((e) => eventosDoMes(e, '2026-12'))).toEqual([]);
    expect(await u.relatorios()).toEqual({ categorias: [], competencia: 0, caixa: 0 });
    expect((await u.cartao()).limiteUtilizado).toBe(0);
  });

  it('"Paguei uma parte": o que falta vira a fatura fechada a pagar no vencimento, sem gasto e sem mexer na conta', async () => {
    const u = await comecar('paguei-parte', { faltaPagarDaFechada: 20000 });

    expect(await u.fatura(DEZEMBRO)).toMatchObject({ situacao: 'fechada', vencimento: '2026-12-20', total: 20000, pago: 0, saldo: 20000 });
    expect((await u.conta()).saldo).toBe(100000);
    expect((await u.cartao()).limiteUtilizado).toBe(20000);
    expect(await u.faturasDaProjecao()).toEqual([['2026-12-20', -20000]]);

    const painel = await u.hoje((e) => obterPainel(e, '2026-12'));
    expect(painel.faturas.map((f) => [f.fatura, f.saldo])).toEqual([[DEZEMBRO, 20000]]);
    expect(painel.previsto?.sai).toBe(20000);
    expect(painel.projecao?.saldoFinal).toBe(80000);
    expect(painel.gasto).toBe(0);
    const [evento] = await u.hoje((e) => eventosDoMes(e, '2026-12'));
    expect(evento).toMatchObject({ tipo: 'fatura', data: '2026-12-20', valor: -20000, efetivado: false });
    expect(await u.relatorios()).toEqual({ categorias: [], competencia: 0, caixa: 0 });
  });

  it('"Ainda não paguei" com o vencimento passado: a fatura fica vencida e entra hoje na projeção, como atrasada', async () => {
    const u = await comecar('nao-paguei-vencida');
    await u.hoje((e) => e.tx.delete(lancamento).where(eq(lancamento.contaId, u.cartaoId)));
    // Outro cartão, que vence dia 15: em 16/12 a fechada já venceu.
    const vencido = await u.hoje((e) =>
      criarCartao(e, { nome: 'Loja', cor: 'coral', limite: 300000, diaFechamento: 5, diaVencimento: 15, faltaPagarDaFechada: 80000 }),
    );
    const [dezembro] = await u.hoje((e) => listarFaturas(e, vencido, { desde: DEZEMBRO, ate: DEZEMBRO }));
    expect(dezembro).toMatchObject({ situacao: 'vencida', saldo: 80000 });
    const projecao = projetarSaldo((await u.hoje((e) => dadosDaProjecao(e, '2026-12-31'))).entrada, '2026-12-31');
    expect(projecao.passos.map((p) => [p.tipo, p.data, p.valor, p.emAtraso])).toEqual([['fatura', HOJE, -80000, true]]);
    expect((await u.conta()).saldo).toBe(100000);
  });

  it('pagar no app a fatura informada como não paga é transferência: sai da conta e conta no caixa, nunca na competência', async () => {
    const u = await comecar('pagar-no-app', { faltaPagarDaFechada: 50000 });
    await u.hoje((e) => pagarFatura(e, { cartaoId: u.cartaoId, fatura: DEZEMBRO, contaId: u.contaId, valor: 50000, data: HOJE }));

    expect((await u.conta()).saldo).toBe(50000);
    expect(await u.fatura(DEZEMBRO)).toMatchObject({ situacao: 'paga', pago: 50000, saldo: 0 });
    expect(await u.faturasDaProjecao()).toEqual([]);
    expect(await u.relatorios()).toEqual({ categorias: [], competencia: 0, caixa: 50000 });
    expect((await u.cartao()).limiteUtilizado).toBe(0);
  });
});

describe('gastos desde o fechamento', () => {
  it('entram na fatura aberta, ocupam o limite e chegam pelo vencimento dela, sem contar como gasto do mês', async () => {
    const u = await comecar('gastos-da-aberta', { gastosDaAtual: 30000 });

    expect(await u.fatura(JANEIRO)).toMatchObject({ situacao: 'aberta', total: 30000, saldo: 30000, vencimento: '2027-01-20' });
    expect(await u.fatura(DEZEMBRO)).toMatchObject({ situacao: 'paga', saldo: 0 });
    expect((await u.cartao()).limiteUtilizado).toBe(30000);
    expect(await u.faturasDaProjecao()).toEqual([['2027-01-20', -30000]]);
    expect((await u.hoje((e) => obterPainel(e, '2026-12'))).gasto).toBe(0);
    expect(await u.relatorios()).toEqual({ categorias: [], competencia: 0, caixa: 0 });
    const [janeiro] = await u.hoje((e) => eventosDoMes(e, '2027-01'));
    expect(janeiro).toMatchObject({ tipo: 'fatura', data: '2027-01-20', valor: -30000 });
  });
});

describe('compras parceladas antigas', () => {
  const geladeira = { descricao: 'Geladeira', valorDaParcela: 25000, parcela: 5, totalDeParcelas: 10 };

  it('a parcela 5 de 10 cria só as que faltam, da fatura aberta em diante, no limite, no calendário e na projeção', async () => {
    const u = await comecar('parceladas', { parceladas: [geladeira] });
    const linhas = await u.hoje((e) => e.tx.select().from(lancamento).where(eq(lancamento.contaId, u.cartaoId)).orderBy(lancamento.parcela));

    expect(linhas.map((l) => [l.tipo, l.descricao, l.valor, l.parcela, l.totalDeParcelas, l.fatura, l.efetivado])).toEqual([
      ['ajuste', 'Geladeira', -25000, 5, 10, '2027-01-01', true],
      ['ajuste', 'Geladeira', -25000, 6, 10, '2027-02-01', true],
      ['ajuste', 'Geladeira', -25000, 7, 10, '2027-03-01', true],
      ['ajuste', 'Geladeira', -25000, 8, 10, '2027-04-01', true],
      ['ajuste', 'Geladeira', -25000, 9, 10, '2027-05-01', true],
      ['ajuste', 'Geladeira', -25000, 10, 10, '2027-06-01', true],
    ]);
    expect(new Set(linhas.map((l) => l.parcelamentoId)).size).toBe(1);
    expect((await u.cartao()).limiteUtilizado).toBe(150000);
    expect(await u.faturasDaProjecao('2027-06-30')).toEqual(
      ['2027-01-20', '2027-02-20', '2027-03-20', '2027-04-20', '2027-05-20', '2027-06-20'].map((d) => [d, -25000]),
    );
    expect(await u.hoje((e) => eventosDoMes(e, '2027-03'))).toEqual([expect.objectContaining({ tipo: 'fatura', data: '2027-03-20', valor: -25000 })]);
    // Não são gasto de mês nenhum: a compra é de antes do app.
    expect(await u.relatorios()).toEqual({ categorias: [], competencia: 0, caixa: 0 });
    const meses = await u.hoje((e) => faturasPorMes(e, { de: '2027-01', ate: '2027-06' }));
    expect(meses.map((m) => m.faturas.map((f) => f.total))).toEqual([[25000], [25000], [25000], [25000], [25000], [25000]]);
    // No patrimônio, o parcelamento conta inteiro desde hoje, como no limite usado.
    const [dez] = await u.hoje((e) => evolucaoPatrimonial(e, { de: '2026-12', ate: '2026-12' }));
    expect(dez).toMatchObject({ contas: 100000, cartoes: 150000 });
  });

  it('cancelar parcelas futuras tira todas, inclusive a da fatura aberta, e libera o limite', async () => {
    const u = await comecar('parceladas-canceladas', { parceladas: [geladeira], gastosDaAtual: 10000 });
    const [{ parcelamentoId }] = (await u.hoje((e) =>
      e.tx.select({ parcelamentoId: lancamento.parcelamentoId }).from(lancamento).where(and(eq(lancamento.contaId, u.cartaoId), eq(lancamento.parcela, 5))),
    )) as [{ parcelamentoId: string }];

    expect(await u.hoje((e) => cancelarParcelasFuturas(e, parcelamentoId))).toBe(6);
    expect((await u.cartao()).limiteUtilizado).toBe(10000);
    expect(await u.faturasDaProjecao()).toEqual([['2027-01-20', -10000]]);
  });

  it('editar "esta e as próximas" muda o valor das seguintes; excluir todas tira o parcelamento inteiro', async () => {
    const u = await comecar('parceladas-editadas', { parceladas: [geladeira] });
    const linhas = await u.hoje((e) => e.tx.select().from(lancamento).where(eq(lancamento.contaId, u.cartaoId)).orderBy(lancamento.parcela));
    const setima = linhas[2]!;
    await u.hoje((e) =>
      editarLancamento(e, setima.id, {
        descricao: 'Geladeira nova',
        // O formulário manda o valor da parcela sem sinal, como numa compra.
        valor: 20000,
        data: setima.data,
        contaId: u.cartaoId,
        categoriaId: null,
        efetivado: true,
        formaDePagamento: null,
        fatura: null,
        observacoes: null,
        etiquetas: [],
        aplicarAsProximas: true,
      }),
    );
    const depois = await u.hoje((e) => e.tx.select().from(lancamento).where(eq(lancamento.contaId, u.cartaoId)).orderBy(lancamento.parcela));
    expect(depois.map((l) => [l.parcela, l.valor, l.fatura, l.tipo])).toEqual([
      [5, -25000, '2027-01-01', 'ajuste'],
      [6, -25000, '2027-02-01', 'ajuste'],
      [7, -20000, '2027-03-01', 'ajuste'],
      [8, -20000, '2027-04-01', 'ajuste'],
      [9, -20000, '2027-05-01', 'ajuste'],
      [10, -20000, '2027-06-01', 'ajuste'],
    ]);
    expect((await u.cartao()).limiteUtilizado).toBe(50000 + 80000);

    expect(await u.hoje((e) => excluirLancamento(e, setima.id, 'parcelamento'))).toBe(6);
    expect((await u.cartao()).limiteUtilizado).toBe(0);
  });

  it('num cartão já cadastrado, entram pela página do cartão do mesmo jeito', async () => {
    const u = await comecar('parcelada-depois');
    expect(await u.hoje((e) => registrarCompraParceladaAntiga(e, u.cartaoId, { ...geladeira, parcela: 9 }))).toBe(2);
    expect((await u.faturas()).filter((f) => f.total > 0).map((f) => [f.fatura, f.total])).toEqual([
      [JANEIRO, 25000],
      ['2027-02-01', 25000],
    ]);
    await expect(u.hoje((e) => registrarCompraParceladaAntiga(e, u.cartaoId, { ...geladeira, parcela: 11 }))).rejects.toThrow(/parcela/);
  });
});

describe('corrigir a fatura', () => {
  it('quem disse que já tinha pago e não tinha acerta o que falta na fechada; quem errou para mais volta a zero, sem pagamento', async () => {
    const u = await comecar('corrigir', { faltaPagarDaFechada: 0 });

    expect(await u.hoje((e) => corrigirFatura(e, { cartaoId: u.cartaoId, fatura: DEZEMBRO, faltaPagar: 40000 }))).toBe(40000);
    expect(await u.fatura(DEZEMBRO)).toMatchObject({ situacao: 'fechada', saldo: 40000, pago: 0 });
    expect(await u.faturasDaProjecao()).toEqual([['2026-12-20', -40000]]);

    expect(await u.hoje((e) => corrigirFatura(e, { cartaoId: u.cartaoId, fatura: DEZEMBRO, faltaPagar: 0 }))).toBe(-40000);
    expect(await u.fatura(DEZEMBRO)).toMatchObject({ situacao: 'paga', saldo: 0, pago: 0 });
    // O mesmo valor de novo não grava nada.
    expect(await u.hoje((e) => corrigirFatura(e, { cartaoId: u.cartaoId, fatura: DEZEMBRO, faltaPagar: 0 }))).toBe(0);
    expect((await u.conta()).saldo).toBe(100000);
    expect(await u.relatorios()).toEqual({ categorias: [], competencia: 0, caixa: 0 });
  });

  it('a fatura aberta também se corrige; a futura não', async () => {
    const u = await comecar('corrigir-aberta', { gastosDaAtual: 30000 });
    await u.hoje((e) => corrigirFatura(e, { cartaoId: u.cartaoId, fatura: JANEIRO, faltaPagar: 35000 }));
    expect(await u.fatura(JANEIRO)).toMatchObject({ total: 35000, saldo: 35000 });
    await expect(u.hoje((e) => corrigirFatura(e, { cartaoId: u.cartaoId, fatura: '2027-02-01', faltaPagar: 1000 }))).rejects.toThrow(/atual e as anteriores/);
  });
});

describe('salário e contas fixas deste mês já no saldo', () => {
  it('salário já recebido e conta fixa já paga começam no mês que vem: a projeção deste mês não desconta nem soma de novo', async () => {
    const u = await comecar('meio-do-mes');
    const salario = (await u.hoje((e) => categoriaPeloNome(e, 'Salário', 'receita')))!;
    const moradia = (await u.hoje((e) => categoriaPeloNome(e, 'Moradia', 'despesa')))!;
    const serie = { contaId: u.contaId, formaDePagamento: null, frequencia: 'mensal' as const, fim: null, observacoes: null, primeiraJaEfetivada: false };
    // Salário do dia 5, já recebido; internet do dia 10, já paga; água do dia 22, paga antes do dia; energia do dia 22, ainda por vir.
    await u.hoje((e) =>
      criarRecorrencia(e, { ...serie, tipo: 'receita', descricao: 'Salário', valor: 400000, categoriaId: salario, inicio: inicioDaRenda(HOJE, 5, true), diaPreferido: 5 }),
    );
    await u.hoje((e) =>
      criarRecorrencia(e, { ...serie, tipo: 'despesa', descricao: 'Internet', valor: 10000, categoriaId: moradia, inicio: inicioDaContaFixa(HOJE, 10), diaPreferido: 10 }),
    );
    await u.hoje((e) =>
      criarRecorrencia(e, { ...serie, tipo: 'despesa', descricao: 'Água', valor: 9000, categoriaId: moradia, inicio: inicioDaContaFixa(HOJE, 22, true), diaPreferido: 22 }),
    );
    await u.hoje((e) =>
      criarRecorrencia(e, { ...serie, tipo: 'despesa', descricao: 'Energia', valor: 20000, categoriaId: moradia, inicio: inicioDaContaFixa(HOJE, 22), diaPreferido: 22 }),
    );

    expect((await u.conta()).saldo).toBe(100000);
    const painel = await u.hoje((e) => obterPainel(e, '2026-12'));
    expect(painel.proximos?.map((p) => [p.descricao, p.data, p.valor])).toEqual([['Energia', '2026-12-22', -20000]]);
    expect(painel.projecao?.saldoFinal).toBe(80000);
    const janeiro = await u.hoje((e) => obterPainel(e, '2027-01'));
    expect(janeiro.proximos?.map((p) => [p.descricao, p.data]).sort()).toEqual([
      ['Energia', '2027-01-22'],
      ['Internet', '2027-01-10'],
      ['Salário', '2027-01-05'],
      ['Água', '2027-01-22'],
    ]);
  });

  it('dinheiro já guardado numa meta é um aporte de hoje: a conta não muda, sai do livre para gastar', async () => {
    const u = await comecar('ja-guardado');
    // Como em Nova meta: a meta e o já guardado na mesma transação.
    const metaId = await u.hoje(async (e) => {
      const id = await criarMeta(e, { nome: 'Viagem', valorAlvo: 500000, dataAlvo: null, cor: 'jade' });
      await registrarMovimentoDeMeta(e, id, { valor: 30000, data: HOJE, observacao: 'Já guardado ao criar a meta' });
      return id;
    });

    expect((await u.conta()).saldo).toBe(100000);
    expect(await u.hoje((e) => listarLancamentos(e, { de: '2026-12-01', ate: '2026-12-31' }))).toHaveLength(1);
    // O que já estava guardado não vira ritmo de aporte: sem aportes depois, não há previsão de conclusão.
    expect((await u.hoje(listarMetas))[0]).toMatchObject({ acumulado: 30000, aporteMedioMensal: 0, avaliacao: { previsaoDeConclusao: null } });
    // Um aporte de verdade, depois, conta.
    await u.hoje((e) => registrarMovimentoDeMeta(e, metaId, { valor: 15000, data: HOJE }));
    expect((await u.hoje(listarMetas))[0]).toMatchObject({ acumulado: 45000, aporteMedioMensal: 5000 });
    const painel = await u.hoje((e) => obterPainel(e, '2026-12'));
    expect([painel.saldoEmContas, painel.reservado, painel.livreParaGastar]).toEqual([100000, 45000, 55000]);
  });
});
