import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { lancamento, movimentoDeMeta } from '../banco/esquema';
import type { Banco, Escopo } from '../banco/transacao';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta, excluirConta, listarContas } from './contas';
import {
  criarDivida,
  excluirDivida,
  informarSaldoDevedor,
  listarDividas,
  quitarDivida,
  registrarPagamentoDeDivida,
} from './dividas';
import { definirEfetivado, estornarLancamento, registrarLancamento } from './lancamentos';
import {
  arquivarMeta,
  concluirMeta,
  criarMeta,
  editarMeta,
  excluirMeta,
  listarMetas,
  reativarMeta,
  registrarMovimentoDeMeta,
  totalReservado,
} from './metas';
import { garantirDadosIniciais } from './novo-usuario';
import { definirOrcamento, listarOrcamentosDoMes, removerOrcamento } from './orcamentos';
import { criarRecorrencia } from './recorrencias';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

const SALDO_INICIAL = 1_000_000;

async function novoUsuario(nome: string) {
  const id = await criarUsuarioDeTeste(banco, nome);
  const como = comoUsuario(banco, id);
  await como('2026-12-01', (e) => garantirDadosIniciais(e.tx, id));
  const categoria = (n: string, tipo: 'receita' | 'despesa' = 'despesa') =>
    como('2026-12-01', (e) => categoriaPeloNome(e, n, tipo)).then((c) => c!);
  const contaId = await como('2026-12-01', (e) =>
    criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: SALDO_INICIAL }),
  );
  const saldoDaConta = async (hoje: string) =>
    (await como(hoje, (e) => listarContas(e))).find((c) => c.id === contaId)?.saldo;
  return { id, como, categoria, contaId, saldoDaConta };
}

function despesa(e: Escopo, d: { contaId: string; categoriaId: string; valor: number; data: string; efetivado?: boolean }) {
  return registrarLancamento(e, {
    tipo: 'despesa',
    descricao: 'Compra',
    valor: d.valor,
    data: d.data,
    contaId: d.contaId,
    categoriaId: d.categoriaId,
    efetivado: d.efetivado ?? true,
    formaDePagamento: null,
    parcelas: 1,
    fatura: null,
    observacoes: null,
    etiquetas: [],
  });
}

const lancamentosDaDivida = (e: Escopo, dividaId: string) =>
  e.tx.select().from(lancamento).where(eq(lancamento.dividaId, dividaId)).orderBy(lancamento.data);

describe('dívidas', () => {
  it('cronograma vira parcelas pendentes ligadas à dívida, na categoria de dívidas', async () => {
    const { como, categoria, contaId } = await novoUsuario('cronograma');
    const dividaId = await como('2026-12-03', (e) =>
      criarDivida(e, {
        credor: 'Banco Azul',
        descricao: 'Empréstimo pessoal',
        valorOriginal: 500000,
        encargos: '2,99% a.m. + IOF',
        cronograma: { quantidade: 12, valorDaParcela: 50000, primeiroVencimento: '2026-12-10', contaId },
      }),
    );
    const dividas = await categoria('Dívidas e empréstimos');
    const parcelas = await como('2026-12-03', (e) => lancamentosDaDivida(e, dividaId));
    expect(parcelas.map((p) => [p.valor, p.efetivado, p.categoriaId, p.descricao])).toEqual(
      Array(12).fill([-50000, false, dividas, 'Banco Azul: Empréstimo pessoal']),
    );
    expect([parcelas[0]?.data, parcelas[11]?.data]).toEqual(['2026-12-10', '2027-11-10']);

    const [lista] = await como('2026-12-03', (e) => listarDividas(e));
    expect(lista).toMatchObject({ encargos: '2,99% a.m. + IOF', proximaParcela: { data: '2026-12-10', valor: 50000 } });
    expect(lista?.resumo).toMatchObject({
      pago: 0,
      saldoDevedor: 600000,
      origemDoSaldo: 'parcelas',
      parcelasRestantes: 12,
      previsaoDeQuitacao: '2027-11-10',
    });
  });

  it('soma o que foi pago antes do cadastro e desconta do saldo informado só o que foi pago depois dele', async () => {
    const { como, contaId } = await novoUsuario('pago-antes');
    // 12 parcelas de R$ 500 com 4 pagas antes de usar o app: o cronograma tem só as 8 que faltam.
    const dividaId = await como('2026-12-03', (e) =>
      criarDivida(e, {
        credor: 'Loja',
        valorOriginal: 600000,
        pagoAntesDoCadastro: 200000,
        cronograma: { quantidade: 8, valorDaParcela: 50000, primeiroVencimento: '2026-12-10', contaId },
      }),
    );
    const [primeira, segunda] = await como('2026-12-03', (e) => lancamentosDaDivida(e, dividaId));
    await como('2026-12-10', (e) => definirEfetivado(e, primeira!.id, true));
    const [antes] = await como('2026-12-10', (e) => listarDividas(e));
    expect(antes?.resumo).toMatchObject({ pago: 250000, parcelasPagas: 1, parcelasRestantes: 7, saldoDevedor: 350000 });

    await expect(
      como('2026-12-15', (e) => informarSaldoDevedor(e, dividaId, { valor: 340000, data: '2026-12-16' })),
    ).rejects.toThrow(/data passada/);
    await como('2026-12-15', (e) => informarSaldoDevedor(e, dividaId, { valor: 340000, data: '2026-12-15' }));
    await como('2027-01-10', (e) => definirEfetivado(e, segunda!.id, true));
    const [depois] = await como('2027-01-10', (e) => listarDividas(e));
    expect(depois?.resumo).toMatchObject({ pago: 300000, saldoDevedor: 290000, origemDoSaldo: 'informado' });
    expect(depois?.proximaParcela?.data).toBe('2027-02-10');
  });

  it('pagamento avulso só vale para dívida sem parcelas a pagar e sai de conta, não de cartão', async () => {
    const { como, contaId, saldoDaConta } = await novoUsuario('avulso');
    const cartaoId = await como('2026-12-01', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 100000, diaFechamento: 3, diaVencimento: 10 }),
    );
    const tioId = await como('2026-12-03', (e) => criarDivida(e, { credor: 'Tio João', valorOriginal: 300000 }));
    await como('2026-12-03', (e) => registrarPagamentoDeDivida(e, tioId, { valor: 50000, data: '2026-12-03', contaId }));

    const [tio] = await como('2026-12-03', (e) => listarDividas(e));
    expect(tio?.resumo).toMatchObject({ pago: 50000, saldoDevedor: 250000 });
    expect(await saldoDaConta('2026-12-03')).toBe(SALDO_INICIAL - 50000);

    await expect(
      como('2026-12-03', (e) => registrarPagamentoDeDivida(e, tioId, { valor: 100, data: '2026-12-03', contaId: cartaoId })),
    ).rejects.toThrow(/cartão/);
    const cronograma = { quantidade: 2, valorDaParcela: 50000, primeiroVencimento: '2026-12-20', contaId };
    const parceladaId = await como('2026-12-03', (e) => criarDivida(e, { credor: 'Banco', valorOriginal: 100000, cronograma }));
    await expect(
      como('2026-12-03', (e) => registrarPagamentoDeDivida(e, parceladaId, { valor: 100, data: '2026-12-03', contaId })),
    ).rejects.toThrow(/parcelas a pagar/);
    await expect(
      como('2026-12-03', (e) =>
        criarDivida(e, { credor: 'Outro', valorOriginal: 100000, cronograma: { ...cronograma, contaId: cartaoId } }),
      ),
    ).rejects.toThrow(/cartão/);
    expect(await como('2026-12-03', (e) => listarDividas(e))).toHaveLength(2);
  });

  it('quitação antecipada registra o pagamento final, apaga as parcelas pendentes e zera o saldo', async () => {
    const { como, contaId, saldoDaConta } = await novoUsuario('quitacao');
    const dividaId = await como('2026-12-03', (e) =>
      criarDivida(e, {
        credor: 'Financeira',
        valorOriginal: 600000,
        cronograma: { quantidade: 12, valorDaParcela: 55000, primeiroVencimento: '2026-12-10', contaId },
      }),
    );
    const [primeira] = await como('2026-12-10', (e) => lancamentosDaDivida(e, dividaId));
    await como('2026-12-10', (e) => definirEfetivado(e, primeira!.id, true));
    await como('2026-12-20', (e) => informarSaldoDevedor(e, dividaId, { valor: 520000, data: '2026-12-20' }));

    // Com o desconto dos juros, o credor aceita R$ 5.000 pelo saldo de R$ 5.200.
    await como('2027-01-05', (e) => quitarDivida(e, dividaId, { data: '2027-01-05', valorFinal: 500000, contaId }));

    const linhas = await como('2027-01-05', (e) => lancamentosDaDivida(e, dividaId));
    expect(linhas.map((l) => [l.data, l.valor, l.efetivado])).toEqual([
      ['2026-12-10', -55000, true],
      ['2027-01-05', -500000, true],
    ]);
    const [quitada] = await como('2027-01-05', (e) => listarDividas(e));
    expect(quitada).toMatchObject({ quitadaEm: '2027-01-05', proximaParcela: null });
    expect(quitada?.resumo).toMatchObject({ pago: 555000, saldoDevedor: 0, parcelasRestantes: 0 });
    expect(await saldoDaConta('2027-01-05')).toBe(SALDO_INICIAL - 555000);

    await expect(como('2027-01-05', (e) => quitarDivida(e, dividaId, { data: '2027-01-05' }))).rejects.toThrow(/já foi quitada/);
    await expect(
      como('2027-01-05', (e) => registrarPagamentoDeDivida(e, dividaId, { valor: 100, data: '2027-01-05', contaId })),
    ).rejects.toThrow(/já foi quitada/);
  });

  it('excluir apaga as parcelas pendentes e mantém as pagas no extrato, sem a ligação', async () => {
    const { como, contaId, saldoDaConta } = await novoUsuario('excluir-divida');
    const dividaId = await como('2026-12-03', (e) =>
      criarDivida(e, {
        credor: 'Carnê',
        valorOriginal: 30000,
        cronograma: { quantidade: 3, valorDaParcela: 10000, primeiroVencimento: '2026-12-05', contaId },
      }),
    );
    const [primeira] = await como('2026-12-05', (e) => lancamentosDaDivida(e, dividaId));
    await como('2026-12-05', (e) => definirEfetivado(e, primeira!.id, true));

    await como('2026-12-05', (e) => excluirDivida(e, dividaId));

    expect(await como('2026-12-05', (e) => listarDividas(e))).toHaveLength(0);
    const despesas = await como('2026-12-05', (e) =>
      e.tx.select().from(lancamento).where(eq(lancamento.tipo, 'despesa')),
    );
    expect(despesas).toMatchObject([{ id: primeira!.id, efetivado: true, dividaId: null }]);
    expect(await saldoDaConta('2026-12-05')).toBe(SALDO_INICIAL - 10000);
  });
});

describe('metas', () => {
  it('aportes e retiradas formam o acumulado; a média dos últimos 3 meses prevê a conclusão', async () => {
    const { como } = await novoUsuario('meta');
    const metaId = await como('2026-12-03', (e) =>
      criarMeta(e, { nome: 'Viagem', valorAlvo: 400000, dataAlvo: '2027-05-31', cor: 'ciano' }),
    );
    const mover = (valor: number, data: string) =>
      como('2026-12-03', (e) => registrarMovimentoDeMeta(e, metaId, { valor, data }));
    await mover(100000, '2026-08-20');
    await mover(60000, '2026-10-05');
    await mover(60000, '2026-11-05');
    await mover(-30000, '2026-12-01');
    await expect(mover(-190001, '2026-12-03')).rejects.toThrow(/retirada não pode passar/);
    await expect(mover(1000, '2026-12-04')).rejects.toThrow('Para guardar ou retirar, use a data de hoje ou uma data passada.');

    const [viagem] = await como('2026-12-03', (e) => listarMetas(e));
    // Desde 03/09: 60.000 + 60.000 − 30.000 = 90.000 em 3 meses.
    expect(viagem).toMatchObject({ nome: 'Viagem', acumulado: 190000, aporteMedioMensal: 30000 });
    expect(viagem?.avaliacao).toMatchObject({
      faltam: 210000,
      mesesRestantes: 6,
      aporteMensalNecessario: 35000,
      previsaoDeConclusao: '2027-06',
    });

    await mover(-190000, '2026-12-03');
    expect((await como('2026-12-03', (e) => listarMetas(e)))[0]?.acumulado).toBe(0);
  });

  it('só metas ativas entram no reservado, sem saldo negativo; excluir leva os movimentos junto', async () => {
    const { id, como } = await novoUsuario('reservado');
    const nova = (nome: string, aporte: number) =>
      como('2026-12-03', async (e) => {
        const metaId = await criarMeta(e, { nome, valorAlvo: 1000000, dataAlvo: null, cor: 'jade' });
        await registrarMovimentoDeMeta(e, metaId, { valor: aporte, data: '2026-12-01' });
        return metaId;
      });
    const reserva = await nova('Reserva de emergência', 190000);
    const carro = await nova('Carro', 50000);
    const curso = await nova('Curso', 30000);
    const reservado = () => como('2026-12-03', (e) => totalReservado(e));

    await como('2026-12-03', (e) => concluirMeta(e, curso));
    expect(await reservado()).toBe(240000);
    await expect(
      como('2026-12-03', (e) => registrarMovimentoDeMeta(e, curso, { valor: 100, data: '2026-12-03' })),
    ).rejects.toThrow(/Reative/);

    await como('2026-12-03', (e) => arquivarMeta(e, carro));
    expect(await reservado()).toBe(190000);
    await como('2026-12-03', (e) => reativarMeta(e, carro));
    expect(await reservado()).toBe(240000);

    // Saldo negativo só por dado gravado direto no banco; os casos de uso não deixam chegar lá.
    const vazia = await como('2026-12-03', (e) => criarMeta(e, { nome: 'Vazia', valorAlvo: 1000, dataAlvo: null, cor: 'rosa' }));
    await como('2026-12-03', (e) =>
      e.tx.insert(movimentoDeMeta).values({ usuarioId: id, metaId: vazia, valor: -5000, data: '2026-12-01' }),
    );
    expect(await reservado()).toBe(240000);

    await como('2026-12-03', (e) => editarMeta(e, reserva, { nome: 'Reserva', valorAlvo: 2000000, dataAlvo: '2027-12-31', cor: 'azul' }));
    await como('2026-12-03', (e) => excluirMeta(e, carro));
    expect(await reservado()).toBe(190000);
    expect(await como('2026-12-03', (e) => e.tx.select().from(movimentoDeMeta).where(eq(movimentoDeMeta.metaId, carro)))).toHaveLength(0);
    await expect(
      como('2026-12-03', async (e) => {
        const cartaoId = await criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 100000, diaFechamento: 3, diaVencimento: 10 });
        return criarMeta(e, { nome: 'No cartão', valorAlvo: 1000, dataAlvo: null, cor: 'rosa', contaId: cartaoId });
      }),
    ).rejects.toThrow(/cartão/);
    const metas = await como('2026-12-03', (e) => listarMetas(e));
    expect(metas.map((m) => [m.nome, m.situacao, m.valorAlvo])).toEqual([
      ['Reserva', 'ativa', 2000000],
      ['Vazia', 'ativa', 1000],
      ['Curso', 'concluida', 1000000],
    ]);
  });

  it('excluir a conta onde a meta está guardada é recusado, mesmo com a meta arquivada', async () => {
    const { como } = await novoUsuario('meta-sem-conta');
    const { tesouro, metaId } = await como('2026-12-03', async (e) => {
      const tesouro = await criarConta(e, { nome: 'Tesouro', tipo: 'investimento', cor: 'jade', saldoInicial: 0 });
      const metaId = await criarMeta(e, { nome: 'Reserva', valorAlvo: 100000, dataAlvo: null, cor: 'jade', contaId: tesouro });
      await registrarMovimentoDeMeta(e, metaId, { valor: 30000, data: '2026-12-03' });
      return { tesouro, metaId };
    });
    // Sem a conta, a meta passaria a contar como guardada no dia a dia e baixaria o livre para gastar.
    await expect(como('2026-12-03', (e) => excluirConta(e, tesouro))).rejects.toThrow(/meta Reserva/);
    const [reserva] = await como('2026-12-03', (e) => listarMetas(e));
    expect(reserva).toMatchObject({ id: metaId, contaId: tesouro, acumulado: 30000 });
    expect(await como('2026-12-03', (e) => totalReservado(e))).toBe(0);
    await como('2026-12-03', (e) => arquivarMeta(e, metaId));
    await expect(como('2026-12-03', (e) => excluirConta(e, tesouro))).rejects.toThrow(/meta Reserva/);
  });
});

describe('orçamentos', () => {
  it('utilizado soma despesas efetivadas do mês em contas e cartões, menos estornos; pendentes vão para o previsto', async () => {
    const { como, categoria, contaId } = await novoUsuario('orcamento');
    const cartaoId = await como('2026-12-01', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    const mercado = await categoria('Mercado');
    const lazer = await categoria('Lazer');
    await como('2026-12-03', async (e) => {
      await definirOrcamento(e, { categoriaId: mercado, mes: '2026-10', valor: 100000, somenteEsteMes: false });
      await despesa(e, { contaId, categoriaId: mercado, valor: 40000, data: '2026-11-10' });
      await despesa(e, { contaId, categoriaId: mercado, valor: 30000, data: '2026-12-02' });
      const [compra] = await despesa(e, { contaId: cartaoId, categoriaId: mercado, valor: 20000, data: '2026-12-02' });
      await estornarLancamento(e, compra!, { valor: 5000, data: '2026-12-03', fatura: null });
      await despesa(e, { contaId, categoriaId: mercado, valor: 10000, data: '2026-12-20', efetivado: false });
      await despesa(e, { contaId, categoriaId: lazer, valor: 9900, data: '2026-12-02' });
    });

    const orcamentos = await como('2026-12-03', (e) => listarOrcamentosDoMes(e, '2026-12'));
    expect(orcamentos).toHaveLength(1);
    expect(orcamentos[0]).toMatchObject({
      categoria: { id: mercado, nome: 'Mercado' },
      planejado: 100000,
      utilizado: 45000,
      previsto: 10000,
      avaliacao: { restante: 55000, nivel: 'ok', projecaoNoFimDoMes: 465000 },
      mesesAnteriores: [
        { mes: '2026-09', utilizado: 0 },
        { mes: '2026-10', utilizado: 0 },
        { mes: '2026-11', utilizado: 40000 },
      ],
    });
    expect(await como('2026-12-03', (e) => listarOrcamentosDoMes(e, '2026-09'))).toHaveLength(0);
  });

  it('"só este mês" na virada do ano volta ao valor anterior em janeiro, sem sobrescrever o que já foi definido lá', async () => {
    const { como, categoria } = await novoUsuario('so-este-mes');
    const lazer = await categoria('Lazer');
    const transporte = await categoria('Transporte');
    const saude = await categoria('Saúde');
    await como('2026-12-03', async (e) => {
      await definirOrcamento(e, { categoriaId: lazer, mes: '2026-01', valor: 50000, somenteEsteMes: false });
      await definirOrcamento(e, { categoriaId: lazer, mes: '2026-12', valor: 80000, somenteEsteMes: true });
      await definirOrcamento(e, { categoriaId: transporte, mes: '2026-06', valor: 30000, somenteEsteMes: false });
      await definirOrcamento(e, { categoriaId: transporte, mes: '2027-01', valor: 35000, somenteEsteMes: false });
      await definirOrcamento(e, { categoriaId: transporte, mes: '2026-12', valor: 0, somenteEsteMes: true });
      await definirOrcamento(e, { categoriaId: saude, mes: '2026-12', valor: 20000, somenteEsteMes: true });
    });
    const planejado = async (mes: string) =>
      Object.fromEntries(
        (await como('2026-12-03', (e) => listarOrcamentosDoMes(e, mes))).map((o) => [o.categoria.nome, o.planejado]),
      );

    expect(await planejado('2026-11')).toEqual({ Lazer: 50000, Transporte: 30000 });
    expect(await planejado('2026-12')).toEqual({ Lazer: 80000, Saúde: 20000 });
    expect(await planejado('2027-01')).toEqual({ Lazer: 50000, Transporte: 35000 });
    expect(await planejado('2027-03')).toEqual({ Lazer: 50000, Transporte: 35000 });
  });

  it('valor permanente depois de "só este mês" vale para os meses seguintes', async () => {
    const { como, categoria } = await novoUsuario('permanente-depois');
    const lazer = await categoria('Lazer');
    await como('2026-12-03', async (e) => {
      await definirOrcamento(e, { categoriaId: lazer, mes: '2026-01', valor: 50000, somenteEsteMes: false });
      await definirOrcamento(e, { categoriaId: lazer, mes: '2026-12', valor: 80000, somenteEsteMes: true });
      await definirOrcamento(e, { categoriaId: lazer, mes: '2026-12', valor: 100000, somenteEsteMes: false });
    });
    const planejado = async (mes: string) =>
      Object.fromEntries((await como('2026-12-03', (e) => listarOrcamentosDoMes(e, mes))).map((o) => [o.categoria.nome, o.planejado]));

    expect(await planejado('2026-11')).toEqual({ Lazer: 50000 });
    expect(await planejado('2026-12')).toEqual({ Lazer: 100000 });
    expect(await planejado('2027-01')).toEqual({ Lazer: 100000 });
  });

  it('parcela de cartão com data futura não acelera o ritmo do orçamento', async () => {
    const { como, categoria } = await novoUsuario('parcela-futura');
    const cartaoId = await como('2026-11-01', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    const compras = await categoria('Compras');
    await como('2026-11-20', async (e) => {
      await definirOrcamento(e, { categoriaId: compras, mes: '2026-11', valor: 50000, somenteEsteMes: false });
      await registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Fone',
        valor: 90000,
        data: '2026-11-20',
        contaId: cartaoId,
        categoriaId: compras,
        efetivado: true,
        formaDePagamento: null,
        parcelas: 3,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      });
    });

    const [orcamento] = await como('2026-12-01', (e) => listarOrcamentosDoMes(e, '2026-12'));
    expect(orcamento).toMatchObject({ utilizado: 30000, avaliacao: { nivel: 'ok', projecaoNoFimDoMes: 30000 } });
  });

  it('conta fixa e parcela já pagas entram no fim do mês uma vez só; o ritmo vale para os outros gastos', async () => {
    const { como, categoria, contaId } = await novoUsuario('ritmo-sem-fixas');
    const lazer = await categoria('Lazer');
    await como('2026-12-05', async (e) => {
      await definirOrcamento(e, { categoriaId: lazer, mes: '2026-12', valor: 30000, somenteEsteMes: false });
      await criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Academia',
        valor: 9990,
        contaId,
        categoriaId: lazer,
        formaDePagamento: 'debito',
        frequencia: 'mensal',
        inicio: '2026-12-05',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: true,
      });
      await registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Bicicleta',
        valor: 6000,
        data: '2026-12-02',
        contaId,
        categoriaId: lazer,
        efetivado: true,
        formaDePagamento: 'pix',
        parcelas: 3,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      });
    });

    // Só a conta fixa e a parcela: o fim do mês é a soma delas, e não 119,90 ÷ 8 × 31 = 464,61.
    const [soAFixaEAParcela] = await como('2026-12-08', (e) => listarOrcamentosDoMes(e, '2026-12'));
    expect(soAFixaEAParcela).toMatchObject({ utilizado: 11990, avaliacao: { nivel: 'ok', projecaoNoFimDoMes: 11990 } });

    // R$ 80,00 de gasto comum em 8 dias vira R$ 310,00 em 31; academia e parcela entram uma vez.
    await como('2026-12-08', (e) => despesa(e, { contaId, categoriaId: lazer, valor: 8000, data: '2026-12-04' }));
    const [comGastoComum] = await como('2026-12-08', (e) => listarOrcamentosDoMes(e, '2026-12'));
    expect(comGastoComum).toMatchObject({ utilizado: 19990, avaliacao: { projecaoNoFimDoMes: 31000 + 11990 } });
  });

  it('o estorno de uma conta fixa ou de uma parcela sai do ritmo junto com ela', async () => {
    const { como, categoria, contaId } = await novoUsuario('ritmo-com-estornos');
    const lazer = await categoria('Lazer');
    const serie = await como('2026-12-05', async (e) => {
      await definirOrcamento(e, { categoriaId: lazer, mes: '2026-12', valor: 30000, somenteEsteMes: false });
      return criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Academia',
        valor: 9990,
        contaId,
        categoriaId: lazer,
        formaDePagamento: 'debito',
        frequencia: 'mensal',
        inicio: '2026-12-05',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: true,
      });
    });
    const [academia] = await como('2026-12-05', (e) =>
      e.tx.select({ id: lancamento.id }).from(lancamento).where(and(eq(lancamento.recorrenciaId, serie), eq(lancamento.efetivado, true))),
    );
    const [bicicleta] = await como('2026-12-02', (e) =>
      registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Bicicleta',
        valor: 6000,
        data: '2026-12-02',
        contaId,
        categoriaId: lazer,
        efetivado: true,
        formaDePagamento: 'pix',
        parcelas: 3,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      }),
    );
    await como('2026-12-06', async (e) => {
      await estornarLancamento(e, academia!.id, { valor: 3000, data: '2026-12-06', fatura: null });
      await estornarLancamento(e, bicicleta!, { valor: 2000, data: '2026-12-06', fatura: null });
    });

    // Academia de 99,90 com 30,00 de volta e parcela de 20,00 devolvida inteira: o mês termina em 69,90. Com os
    // estornos no ritmo, seriam −50,00 ÷ 8 × 31 + 119,90 = −73,85.
    const [orcamento] = await como('2026-12-08', (e) => listarOrcamentosDoMes(e, '2026-12'));
    expect(orcamento).toMatchObject({ utilizado: 6990, depoisDeHoje: 6990, avaliacao: { projecaoNoFimDoMes: 6990 } });
  });

  it('remover tira o orçamento do mês em diante e preserva os meses anteriores', async () => {
    const { como, categoria } = await novoUsuario('remover-orcamento');
    const saude = await categoria('Saúde');
    await como('2026-12-03', async (e) => {
      await definirOrcamento(e, { categoriaId: saude, mes: '2026-10', valor: 40000, somenteEsteMes: false });
      await definirOrcamento(e, { categoriaId: saude, mes: '2027-02', valor: 45000, somenteEsteMes: false });
      await removerOrcamento(e, saude, '2026-12');
    });
    const planejados = async (mes: string) =>
      (await como('2026-12-03', (e) => listarOrcamentosDoMes(e, mes))).map((o) => o.planejado);
    expect(await planejados('2026-11')).toEqual([40000]);
    expect(await planejados('2026-12')).toEqual([]);
    expect(await planejados('2027-03')).toEqual([]);
  });

  it('só aceita categoria de despesa', async () => {
    const { como, categoria } = await novoUsuario('orcamento-receita');
    const salario = await categoria('Salário', 'receita');
    await expect(
      como('2026-12-03', (e) => definirOrcamento(e, { categoriaId: salario, mes: '2026-12', valor: 1000, somenteEsteMes: false })),
    ).rejects.toThrow(/categoria de despesa/);
  });
});

describe('isolamento no planejamento', () => {
  it('um usuário não acessa dívida, meta nem orçamento de outro', async () => {
    const ana = await novoUsuario('ana');
    const bia = await novoUsuario('bia');
    const mercadoDaAna = await ana.categoria('Mercado');
    const { dividaId, metaId } = await ana.como('2026-12-03', async (e) => {
      await definirOrcamento(e, { categoriaId: mercadoDaAna, mes: '2026-12', valor: 50000, somenteEsteMes: false });
      const metaId = await criarMeta(e, { nome: 'Viagem', valorAlvo: 10000, dataAlvo: null, cor: 'azul' });
      await registrarMovimentoDeMeta(e, metaId, { valor: 5000, data: '2026-12-01' });
      return { dividaId: await criarDivida(e, { credor: 'Banco', valorOriginal: 10000 }), metaId };
    });

    const comoBia = <T>(operacao: (e: Escopo) => Promise<T>) => bia.como('2026-12-03', operacao);
    const pagamento = { valor: 100, data: '2026-12-03', contaId: bia.contaId };
    const dadosDaMeta = { nome: 'Invadida', valorAlvo: 1, dataAlvo: null, cor: 'azul' as const };
    await expect(comoBia((e) => registrarPagamentoDeDivida(e, dividaId, pagamento))).rejects.toThrow(/Não encontramos/);
    await expect(comoBia((e) => informarSaldoDevedor(e, dividaId, { valor: 1, data: '2026-12-03' }))).rejects.toThrow(/Não encontramos/);
    await expect(comoBia((e) => quitarDivida(e, dividaId, { data: '2026-12-03' }))).rejects.toThrow(/Não encontramos/);
    await expect(comoBia((e) => excluirDivida(e, dividaId))).rejects.toThrow(/Não encontramos/);
    await expect(comoBia((e) => registrarMovimentoDeMeta(e, metaId, { valor: 100, data: '2026-12-03' }))).rejects.toThrow(/Não encontramos/);
    await expect(comoBia((e) => editarMeta(e, metaId, dadosDaMeta))).rejects.toThrow(/Não encontramos/);
    await expect(comoBia((e) => criarMeta(e, { ...dadosDaMeta, contaId: ana.contaId }))).rejects.toThrow(/Não encontramos/);
    await expect(comoBia((e) => concluirMeta(e, metaId))).rejects.toThrow(/Não encontramos/);
    await expect(comoBia((e) => excluirMeta(e, metaId))).rejects.toThrow(/Não encontramos/);
    await expect(
      comoBia((e) => definirOrcamento(e, { categoriaId: mercadoDaAna, mes: '2026-12', valor: 1, somenteEsteMes: false })),
    ).rejects.toThrow(/Não encontramos/);
    await comoBia((e) => removerOrcamento(e, mercadoDaAna, '2026-12'));

    expect(await comoBia((e) => listarDividas(e))).toHaveLength(0);
    expect(await comoBia((e) => listarMetas(e))).toHaveLength(0);
    expect(await comoBia((e) => listarOrcamentosDoMes(e, '2026-12'))).toHaveLength(0);
    expect(await comoBia((e) => totalReservado(e))).toBe(0);

    expect(await ana.como('2026-12-03', (e) => listarDividas(e))).toHaveLength(1);
    expect(await ana.como('2026-12-03', (e) => listarMetas(e))).toMatchObject([{ nome: 'Viagem', acumulado: 5000 }]);
    expect(await ana.como('2026-12-03', (e) => totalReservado(e))).toBe(5000);
    expect(await ana.como('2026-12-03', (e) => listarOrcamentosDoMes(e, '2026-12'))).toMatchObject([{ planejado: 50000 }]);
  });
});
