import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { movimentoDeMeta } from '../banco/esquema';
import type { Banco, Escopo } from '../banco/transacao';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta } from './contas';
import { registrarLancamento } from './lancamentos';
import { arquivarMeta, concluirMeta, criarMeta, registrarMovimentoDeMeta } from './metas';
import { garantirDadosIniciais } from './novo-usuario';
import { obterPainel } from './painel';
import { criarRecorrencia } from './recorrencias';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

async function novoUsuario(nome: string) {
  const id = await criarUsuarioDeTeste(banco, nome);
  const como = comoUsuario(banco, id);
  await como('2026-09-01', (e) => garantirDadosIniciais(e.tx, id));
  const mercado = (await como('2026-09-01', (e) => categoriaPeloNome(e, 'Mercado', 'despesa')))!;
  const contaId = await como('2026-09-01', (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 500000 }));
  return { id, como, mercado, contaId };
}

function despesa(e: Escopo, d: { contaId: string; categoriaId: string; valor: number; data: string; efetivado?: boolean; parcelas?: number }) {
  return registrarLancamento(e, {
    tipo: 'despesa',
    descricao: 'Compra',
    valor: d.valor,
    data: d.data,
    contaId: d.contaId,
    categoriaId: d.categoriaId,
    efetivado: d.efetivado ?? true,
    formaDePagamento: null,
    parcelas: d.parcelas ?? 1,
    fatura: null,
    observacoes: null,
    etiquetas: [],
  });
}

const novaMeta = (e: Escopo, nome: string, aporte: number, contaId: string | null = null) =>
  criarMeta(e, { nome, valorAlvo: 1000000, dataAlvo: null, cor: 'jade', contaId }).then(async (metaId) => {
    await registrarMovimentoDeMeta(e, metaId, { valor: aporte, data: e.hoje });
    return metaId;
  });

describe('livre para gastar', () => {
  it('desconta só metas ativas e sem saldo negativo', async () => {
    const { id, como } = await novoUsuario('reservado');
    await como('2026-12-03', async (e) => {
      await novaMeta(e, 'Reserva de emergência', 190000);
      await novaMeta(e, 'Carro', 50000);
      await concluirMeta(e, await novaMeta(e, 'Curso', 30000));
      await arquivarMeta(e, await novaMeta(e, 'Moto', 20000));
      // Saldo negativo só por dado gravado direto no banco; os casos de uso não deixam chegar lá.
      const vazia = await criarMeta(e, { nome: 'Vazia', valorAlvo: 1000, dataAlvo: null, cor: 'rosa' });
      await e.tx.insert(movimentoDeMeta).values({ usuarioId: id, metaId: vazia, valor: -5000, data: '2026-12-01' });
    });

    const painel = await como('2026-12-03', (e) => obterPainel(e, '2026-12'));
    expect(painel).toMatchObject({ saldoEmContas: 500000, reservado: 240000, livreParaGastar: 260000 });
  });

  it('reserva guardada em conta de investimento não sai de novo do livre para gastar', async () => {
    const { como } = await novoUsuario('reserva-investida');
    await como('2026-12-03', async (e) => {
      const tesouro = await criarConta(e, { nome: 'Tesouro Selic', tipo: 'investimento', cor: 'jade', saldoInicial: 200000 });
      await novaMeta(e, 'Reserva de emergência', 200000, tesouro);
      await novaMeta(e, 'Viagem', 50000);
    });

    const painel = await como('2026-12-03', (e) => obterPainel(e, '2026-12'));
    expect(painel).toMatchObject({ saldoEmContas: 500000, reservado: 50000, livreParaGastar: 450000 });
  });

  // A folha: saldo − a pagar + a receber + "sobra do que entra depois do dia mais apertado" − metas = livre.
  it('o que entra depois do dia mais apertado só conta quando entrar, e a folha fecha no livre', async () => {
    const pendente = (e: Escopo, contaId: string, categoriaId: string, tipo: 'receita' | 'despesa', valor: number, data: string) =>
      registrarLancamento(e, { tipo, descricao: tipo, valor, data, contaId, categoriaId, efetivado: false, formaDePagamento: null, parcelas: 1, fatura: null, observacoes: null, etiquetas: [] });
    const folha = (p: Awaited<ReturnType<typeof obterPainel>>) => {
      const { menorSaldo, saldoFinal } = p.projecao!;
      return { dia: menorSaldo.data, aindaNaoConta: menorSaldo.saldo - saldoFinal, soma: p.saldoEmContas - p.previsto!.sai + p.previsto!.entra + (menorSaldo.saldo - saldoFinal) - p.reservado };
    };

    // O salário entra antes do aluguel: nada vence antes do dinheiro, e o dia mais apertado é hoje.
    const a = await novoUsuario('apertado-hoje');
    const salarioA = (await a.como('2026-12-07', (e) => categoriaPeloNome(e, 'Salário', 'receita')))!;
    await a.como('2026-12-07', async (e) => {
      await pendente(e, a.contaId, salarioA, 'receita', 300000, '2026-12-20');
      await pendente(e, a.contaId, a.mercado, 'despesa', 50000, '2026-12-25');
    });
    const hoje = await a.como('2026-12-07', (e) => obterPainel(e, '2026-12'));
    expect(folha(hoje)).toEqual({ dia: '2026-12-07', aindaNaoConta: -250000, soma: 500000 });
    expect(hoje.livreParaGastar).toBe(500000);

    // O aluguel vence antes do salário: o dia mais apertado é o do aluguel.
    const b = await novoUsuario('apertado-depois');
    const salarioB = (await b.como('2026-12-07', (e) => categoriaPeloNome(e, 'Salário', 'receita')))!;
    await b.como('2026-12-07', async (e) => {
      await pendente(e, b.contaId, b.mercado, 'despesa', 480000, '2026-12-10');
      await pendente(e, b.contaId, salarioB, 'receita', 300000, '2026-12-20');
      await pendente(e, b.contaId, b.mercado, 'despesa', 10000, '2026-12-25');
    });
    const depois = await b.como('2026-12-07', (e) => obterPainel(e, '2026-12'));
    expect(folha(depois)).toEqual({ dia: '2026-12-10', aindaNaoConta: -290000, soma: 20000 });
    expect(depois.livreParaGastar).toBe(20000);
  });
});

describe('números do mês', () => {
  it('no mês atual, o gasto e a comparação com o mês passado contam só até hoje', async () => {
    const { como, mercado, contaId } = await novoUsuario('ate-hoje');
    const cartaoId = await como('2026-09-01', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await como('2026-12-03', async (e) => {
      await despesa(e, { contaId, categoriaId: mercado, valor: 20000, data: '2026-11-02' });
      await despesa(e, { contaId, categoriaId: mercado, valor: 20000, data: '2026-12-02' });
      // A 4ª parcela tem data 20/12 e já nasce efetivada, como toda parcela de cartão.
      await despesa(e, { contaId: cartaoId, categoriaId: mercado, valor: 300000, data: '2026-09-20', parcelas: 10 });
    });

    const painel = await como('2026-12-03', (e) => obterPainel(e, '2026-12'));
    expect(painel.gasto).toBe(20000);
    expect(painel.gastoNoMesmoPontoDoMesAnterior).toBe(20000);
    expect(painel.categorias.reduce((total, c) => total + c.total, 0)).toBe(20000);

    const passado = await como('2026-12-03', (e) => obterPainel(e, '2026-11'));
    expect(passado.gasto).toBe(50000);
  });

  it('ainda a pagar é um total só até o fim do mês, com faturas e atrasados, igual à soma dos vencimentos', async () => {
    const { como, mercado, contaId } = await novoUsuario('a-pagar');
    const salario = (await como('2026-12-01', (e) => categoriaPeloNome(e, 'Salário', 'receita')))!;
    const cartaoId = await como('2026-11-01', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await como('2026-12-03', async (e) => {
      await despesa(e, { contaId, categoriaId: mercado, valor: 5000, data: '2026-11-25', efetivado: false });
      await despesa(e, { contaId, categoriaId: mercado, valor: 10000, data: '2026-12-20', efetivado: false });
      await despesa(e, { contaId, categoriaId: mercado, valor: 7000, data: '2027-01-05', efetivado: false });
      // Fecha em 3/12 e vence em 10/12: entra pela fatura. A de 15/12 vence em janeiro e fica de fora.
      await despesa(e, { contaId: cartaoId, categoriaId: mercado, valor: 5500, data: '2026-11-20' });
      await despesa(e, { contaId: cartaoId, categoriaId: mercado, valor: 4000, data: '2026-12-15' });
      await registrarLancamento(e, {
        tipo: 'receita',
        descricao: 'Salário',
        valor: 300000,
        data: '2026-12-28',
        contaId,
        categoriaId: salario,
        efetivado: false,
        formaDePagamento: null,
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      });
    });

    const painel = await como('2026-12-03', (e) => obterPainel(e, '2026-12'));
    expect(painel.previsto).toEqual({ entra: 300000, sai: 20500 });
    const proximos = painel.proximos ?? [];
    expect(proximos.filter((p) => p.valor < 0).reduce((total, p) => total - p.valor, 0)).toBe(20500);
    expect(proximos.map((p) => [p.tipo, p.valor, p.emAtraso])).toEqual([
      ['despesa', -5000, true],
      ['fatura', -5500, false],
      ['despesa', -10000, false],
      ['receita', 300000, false],
    ]);
    expect(proximos.every((p) => p.data <= '2026-12-31')).toBe(true);
  });

  it('a sobra de cada mês fechado é o recebido menos o gasto, sem os meses sem registro', async () => {
    const { como, mercado, contaId } = await novoUsuario('sobra');
    const salario = (await como('2026-10-01', (e) => categoriaPeloNome(e, 'Salário', 'receita')))!;
    await como('2026-12-03', async (e) => {
      await registrarLancamento(e, {
        tipo: 'receita',
        descricao: 'Salário',
        valor: 300000,
        data: '2026-10-05',
        contaId,
        categoriaId: salario,
        efetivado: true,
        formaDePagamento: null,
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      });
      await despesa(e, { contaId, categoriaId: mercado, valor: 100000, data: '2026-10-10' });
      await despesa(e, { contaId, categoriaId: mercado, valor: 20000, data: '2026-11-02' });
      await despesa(e, { contaId, categoriaId: mercado, valor: 9000, data: '2026-12-02' });
    });

    const painel = await como('2026-12-03', (e) => obterPainel(e, '2026-12'));
    expect(painel.sobraPorMes).toEqual([
      { mes: '2026-10', sobra: 200000 },
      { mes: '2026-11', sobra: -20000 },
    ]);
    expect((await como('2026-12-03', (e) => obterPainel(e, '2027-01'))).sobraPorMes).toEqual([]);
  });
});

describe('faturas da seção Cartões', () => {
  it('a fatura com saldo chega ao painel mesmo vencendo daqui a dois meses; a sem saldo, não', async () => {
    const { como, mercado } = await novoUsuario('fatura-distante');
    // Fecha no dia 4 e vence no dia 1: a compra de 8/12 entra na fatura que fecha em 4/1 e vence em 1/2.
    const cartaoId = await como('2026-12-01', (e) => criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 300000, diaFechamento: 4, diaVencimento: 1 }));
    // Sem compra: a fatura aberta dele tem saldo zero, e a seção diz "Sem fatura a pagar".
    await como('2026-12-01', (e) => criarCartao(e, { nome: 'Sem compras', cor: 'jade', limite: 100000, diaFechamento: 10, diaVencimento: 20 }));
    await como('2026-12-08', (e) => despesa(e, { contaId: cartaoId, categoriaId: mercado, valor: 25000, data: '2026-12-08' }));
    const faturas = async (mes: string) => (await como('2026-12-08', (e) => obterPainel(e, mes))).faturas.map((f) => [f.cartaoId, f.fatura, f.situacao, f.saldo]);
    expect(await faturas('2026-12')).toEqual([[cartaoId, '2027-02-01', 'aberta', 25000]]);
    // Num mês passado, a seção mostra as faturas de hoje.
    expect(await faturas('2026-09')).toEqual([[cartaoId, '2027-02-01', 'aberta', 25000]]);
  });
});

describe('vencimentos', () => {
  it('vão até o fim do mês, a mesma janela do total a pagar, sem mudar o livre para gastar', async () => {
    const { como, mercado, contaId } = await novoUsuario('virada');
    await como('2026-12-28', async (e) => {
      await despesa(e, { contaId, categoriaId: mercado, valor: 150000, data: '2027-01-05', efetivado: false });
    });

    const painel = await como('2026-12-28', (e) => obterPainel(e, '2026-12'));
    expect(painel.proximos).toEqual([]);
    expect(painel.previsto).toEqual({ entra: 0, sai: 0 });
    expect(painel.livreParaGastar).toBe(500000);

    const passado = await como('2026-12-28', (e) => obterPainel(e, '2026-11'));
    expect(passado.proximos).toBeNull();
    expect(passado.previsto).toBeNull();
  });

  it('no mês futuro, mostram as contas daquele mês e a sobra prevista dele, sem as do mês atual', async () => {
    const { como, mercado, contaId } = await novoUsuario('mes-futuro');
    const salario = (await como('2026-12-01', (e) => categoriaPeloNome(e, 'Salário', 'receita')))!;
    await como('2026-12-28', async (e) => {
      await despesa(e, { contaId, categoriaId: mercado, valor: 4000, data: '2026-12-01', efetivado: false });
      await despesa(e, { contaId, categoriaId: mercado, valor: 20000, data: '2026-12-30', efetivado: false });
      await despesa(e, { contaId, categoriaId: mercado, valor: 150000, data: '2027-01-10', efetivado: false });
      await despesa(e, { contaId, categoriaId: mercado, valor: 9000, data: '2027-01-15', efetivado: false });
      await despesa(e, { contaId, categoriaId: mercado, valor: 1000, data: '2027-02-01', efetivado: false });
      await registrarLancamento(e, {
        tipo: 'receita',
        descricao: 'Salário',
        valor: 300000,
        data: '2027-01-05',
        contaId,
        categoriaId: salario,
        efetivado: false,
        formaDePagamento: null,
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      });
    });

    const janeiro = await como('2026-12-28', (e) => obterPainel(e, '2027-01'));
    expect(janeiro.previsto).toEqual({ entra: 300000, sai: 159000 });
    expect(janeiro.proximos?.map((p) => p.data)).toEqual(['2027-01-05', '2027-01-10', '2027-01-15']);
    expect(janeiro.livreParaGastar).toBeNull();
    // O saldo do fim de janeiro já desconta o que ainda vence em dezembro.
    expect(janeiro.saldoDiario.at(-1)?.saldo).toBe(500000 - 4000 - 20000 + 300000 - 159000);
  });
});

describe('primeiros passos', () => {
  const passos = async (como: Awaited<ReturnType<typeof novoUsuario>>['como']) => (await como('2026-12-03', (e) => obterPainel(e, '2026-12'))).primeirosPassos;
  const receita = (e: Escopo, contaId: string, categoriaId: string, data: string, efetivado: boolean) =>
    registrarLancamento(e, { tipo: 'receita', descricao: 'Freela', valor: 80000, data, contaId, categoriaId, efetivado, formaDePagamento: null, parcelas: 1, fatura: null, observacoes: null, etiquetas: [] });

  it('sabe se já há conta fixa de receita e de despesa ativas', async () => {
    const { como, mercado, contaId } = await novoUsuario('primeiros-passos');
    // O saldo inicial da conta é um ajuste: não conta como renda.
    expect(await passos(como)).toEqual({ renda: false, contas: false });

    await como('2026-12-03', (e) =>
      criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Aluguel',
        valor: 150000,
        contaId,
        categoriaId: mercado,
        formaDePagamento: null,
        frequencia: 'mensal',
        inicio: '2026-12-10',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      }),
    );
    expect(await passos(como)).toEqual({ renda: false, contas: true });
  });

  it('renda avulsa dos últimos três meses e despesa a pagar também cumprem os passos; gasto já pago não', async () => {
    const { como, mercado, contaId } = await novoUsuario('passos-avulsos');
    const freela = (await como('2026-12-03', (e) => categoriaPeloNome(e, 'Salário', 'receita')))!;

    await como('2026-12-03', async (e) => {
      await receita(e, contaId, freela, '2026-08-20', true);
      await despesa(e, { contaId, categoriaId: mercado, valor: 9000, data: '2026-12-02' });
    });
    expect(await passos(como)).toEqual({ renda: false, contas: false });

    await como('2026-12-03', async (e) => {
      await receita(e, contaId, freela, '2026-09-10', true);
      await despesa(e, { contaId, categoriaId: mercado, valor: 15000, data: '2026-12-15', efetivado: false });
    });
    expect(await passos(como)).toEqual({ renda: true, contas: true });
  });

  it('receita a receber no mês cumpre o passo da renda', async () => {
    const { como, contaId } = await novoUsuario('passos-a-receber');
    const salario = (await como('2026-12-03', (e) => categoriaPeloNome(e, 'Salário', 'receita')))!;
    await como('2026-12-03', (e) => receita(e, contaId, salario, '2026-12-20', false));
    expect(await passos(como)).toEqual({ renda: true, contas: false });
  });
});
