import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { lancamento } from '../banco/esquema';
import type { Banco, Escopo } from '../banco/transacao';
import { categoriaPeloNome } from './categorias';
import { cancelarParcelasFuturas, levarSaldoParaProximaFatura, listarFaturas, pagarFatura } from './cartoes';
import { criarCartao, criarConta, listarContas, obterConta } from './contas';
import {
  ajustarSaldo,
  duplicarLancamento,
  editarLancamento,
  estornarLancamento,
  excluirLancamento,
  listarLancamentos,
  registrarLancamento,
  registrarTransferencia,
} from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';
import {
  criarRecorrencia,
  editarRecorrencia,
  excluirRecorrencia,
  pausarRecorrencia,
  retomarRecorrencia,
  sincronizarAgendamentos,
} from './recorrencias';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

async function novoUsuario(nome: string) {
  const id = await criarUsuarioDeTeste(banco, nome);
  const como = comoUsuario(banco, id);
  await como('2026-12-01', (e) => garantirDadosIniciais(e.tx, id));
  const categoria = (n: string, tipo: 'receita' | 'despesa' = 'despesa') =>
    como('2026-12-01', (e) => categoriaPeloNome(e, n, tipo)).then((c) => c!);
  return { id, como, categoria };
}

const somaDasDespesas = (e: Escopo) =>
  e.tx
    .select({ total: sql<number>`coalesce(-sum(${lancamento.valor}), 0)`.mapWith(Number) })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, e.usuarioId), eq(lancamento.tipo, 'despesa')))
    .then(([l]) => l!.total);

describe('contas e saldo', () => {
  it('saldo inicial, despesa paga e ajuste fecham com o extrato', async () => {
    const { como, categoria } = await novoUsuario('saldo');
    const contaId = await como('2026-12-01', (e) =>
      criarConta(e, { nome: 'Conta corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 234000 }),
    );
    const saude = await categoria('Saúde');
    await como('2026-12-02', (e) =>
      registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Farmácia',
        valor: 8200,
        data: '2026-12-02',
        contaId,
        categoriaId: saude,
        efetivado: true,
        formaDePagamento: 'pix',
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: ['remedio'],
      }),
    );
    const [conta] = await como('2026-12-02', (e) => listarContas(e));
    expect(conta?.saldo).toBe(225800);

    const diferenca = await como('2026-12-02', (e) => ajustarSaldo(e, contaId, 225000));
    expect(diferenca).toBe(-800);
    const [ajustada] = await como('2026-12-02', (e) => listarContas(e));
    expect(ajustada?.saldo).toBe(225000);
  });

  it('despesa futura pendente não mexe no saldo de hoje', async () => {
    const { como, categoria } = await novoUsuario('pendente');
    const contaId = await como('2026-12-01', (e) =>
      criarConta(e, { nome: 'Conta', tipo: 'corrente', cor: 'azul', saldoInicial: 100000 }),
    );
    const casa = await categoria('Contas da casa');
    await como('2026-12-01', (e) =>
      registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Internet',
        valor: 11990,
        data: '2026-12-12',
        contaId,
        categoriaId: casa,
        efetivado: false,
        formaDePagamento: 'boleto',
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      }),
    );
    const [conta] = await como('2026-12-01', (e) => listarContas(e));
    expect(conta?.saldo).toBe(100000);
  });
});

describe('cartão de crédito', () => {
  async function cenario() {
    const u = await novoUsuario('cartao');
    const contaId = await u.como('2026-12-01', (e) =>
      criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 500000 }),
    );
    const cartaoId = await u.como('2026-12-01', (e) =>
      criarCartao(e, { nome: 'Cartão do dia a dia', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    const compras = await u.categoria('Compras');
    const comprar = (hoje: string, data: string, valor: number, parcelas: number) =>
      u.como(hoje, (e) =>
        registrarLancamento(e, {
          tipo: 'despesa',
          descricao: 'Notebook',
          valor,
          data,
          contaId: cartaoId,
          categoriaId: compras,
          efetivado: false,
          formaDePagamento: null,
          parcelas,
          fatura: null,
          observacoes: null,
          etiquetas: [],
        }),
      );
    return { ...u, contaId, cartaoId, comprar };
  }

  it('parcela em faturas seguidas, com a sobra de centavos na primeira, e ocupa o limite todo', async () => {
    const { como, cartaoId, comprar } = await cenario();
    await comprar('2026-12-02', '2026-12-02', 100000, 3);

    const parcelas = await como('2026-12-02', (e) =>
      e.tx.select().from(lancamento).where(eq(lancamento.contaId, cartaoId)).orderBy(lancamento.parcela),
    );
    expect(parcelas.map((p) => [p.parcela, p.valor, p.fatura, p.efetivado])).toEqual([
      [1, -33334, '2026-12-01', true],
      [2, -33333, '2027-01-01', true],
      [3, -33333, '2027-02-01', true],
    ]);

    const cartao = (await como('2026-12-02', (e) => listarContas(e))).find((c) => c.id === cartaoId);
    expect(cartao?.limiteUtilizado).toBe(100000);
  });

  it('compra no dia do fechamento vai para a fatura seguinte', async () => {
    const { como, cartaoId, comprar } = await cenario();
    await comprar('2026-12-03', '2026-12-03', 5000, 1);
    const [linha] = await como('2026-12-03', (e) => e.tx.select().from(lancamento).where(eq(lancamento.contaId, cartaoId)));
    expect(linha?.fatura).toBe('2027-01-01');
  });

  it('pagamento parcial é transferência: tira dinheiro da conta sem contar a despesa de novo', async () => {
    const { como, cartaoId, contaId, comprar } = await cenario();
    await comprar('2026-12-02', '2026-12-02', 100000, 3);
    const despesasAntes = await como('2026-12-05', somaDasDespesas);

    await como('2026-12-05', (e) =>
      pagarFatura(e, { cartaoId, fatura: '2026-12-01', contaId, valor: 20000, data: '2026-12-05' }),
    );

    expect(await como('2026-12-05', somaDasDespesas)).toBe(despesasAntes);
    const [dezembro] = await como('2026-12-05', (e) => listarFaturas(e, cartaoId, { desde: '2026-12-01', ate: '2026-12-01' }));
    expect(dezembro).toMatchObject({ total: 33334, pago: 20000, saldo: 13334, situacao: 'fechada' });
    const conta = (await como('2026-12-05', (e) => listarContas(e))).find((c) => c.id === contaId);
    expect(conta?.saldo).toBe(500000 - 20000);
  });

  it('saldo não pago vai para a fatura seguinte sem alterar a dívida total', async () => {
    const { como, cartaoId, contaId, comprar } = await cenario();
    await comprar('2026-12-02', '2026-12-02', 100000, 3);
    await como('2026-12-05', (e) =>
      pagarFatura(e, { cartaoId, fatura: '2026-12-01', contaId, valor: 20000, data: '2026-12-05' }),
    );
    const dividaAntes = (await como('2026-12-11', (e) => listarContas(e))).find((c) => c.id === cartaoId)?.limiteUtilizado;

    await como('2026-12-11', (e) => levarSaldoParaProximaFatura(e, cartaoId, '2026-12-01'));

    const faturas = await como('2026-12-11', (e) => listarFaturas(e, cartaoId));
    expect(faturas.find((f) => f.fatura === '2026-12-01')).toMatchObject({ saldo: 0, situacao: 'paga' });
    expect(faturas.find((f) => f.fatura === '2027-01-01')?.saldo).toBe(33333 + 13334);
    const dividaDepois = (await como('2026-12-11', (e) => listarContas(e))).find((c) => c.id === cartaoId)?.limiteUtilizado;
    expect(dividaDepois).toBe(dividaAntes);
  });

  it('estorno vira crédito na fatura, na mesma categoria, e não passa do valor da compra', async () => {
    const { como, cartaoId, comprar } = await cenario();
    const [primeira] = await comprar('2026-12-02', '2026-12-02', 30000, 1);
    await como('2026-12-02', (e) => estornarLancamento(e, primeira!, { valor: 10000, data: '2026-12-02', fatura: null }));
    await expect(
      como('2026-12-02', (e) => estornarLancamento(e, primeira!, { valor: 20001, data: '2026-12-02', fatura: null })),
    ).rejects.toThrow(/estorno/i);
    const [dezembro] = await como('2026-12-02', (e) => listarFaturas(e, cartaoId, { desde: '2026-12-01', ate: '2026-12-01' }));
    expect(dezembro?.total).toBe(20000);
  });

  it('cancelar compra parcelada remove só as parcelas de faturas ainda abertas', async () => {
    const { como, cartaoId, comprar } = await cenario();
    await comprar('2026-11-20', '2026-11-20', 90000, 3);
    const [{ parcelamentoId }] = (await como('2026-12-05', (e) =>
      e.tx.select({ parcelamentoId: lancamento.parcelamentoId }).from(lancamento).where(eq(lancamento.contaId, cartaoId)).limit(1),
    )) as [{ parcelamentoId: string }];

    const removidas = await como('2026-12-05', (e) => cancelarParcelasFuturas(e, parcelamentoId));
    expect(removidas).toBe(2);
    const restantes = await como('2026-12-05', (e) => e.tx.select().from(lancamento).where(eq(lancamento.contaId, cartaoId)));
    expect(restantes.map((r) => r.fatura)).toEqual(['2026-12-01']);
  });

  it('editar "esta e as próximas" mantém as parcelas anteriores', async () => {
    const { como, cartaoId, comprar, categoria } = await cenario();
    await comprar('2026-12-02', '2026-12-02', 90000, 3);
    const linhas = await como('2026-12-02', (e) =>
      e.tx.select().from(lancamento).where(eq(lancamento.contaId, cartaoId)).orderBy(lancamento.parcela),
    );
    const segunda = linhas[1]!;
    const educacao = await categoria('Educação');
    await como('2026-12-02', (e) =>
      editarLancamento(e, segunda.id, {
        descricao: 'Notebook do trabalho',
        valor: 30000,
        data: segunda.data,
        contaId: cartaoId,
        categoriaId: educacao,
        efetivado: true,
        formaDePagamento: null,
        fatura: null,
        observacoes: null,
        etiquetas: [],
        aplicarAsProximas: true,
      }),
    );
    const depois = await como('2026-12-02', (e) =>
      e.tx.select().from(lancamento).where(eq(lancamento.contaId, cartaoId)).orderBy(lancamento.parcela),
    );
    expect(depois.map((p) => p.descricao)).toEqual(['Notebook', 'Notebook do trabalho', 'Notebook do trabalho']);
    expect(depois[1]?.fatura).toBe('2027-01-01');
  });
});

describe('transferências', () => {
  it('não mudam o total e saem inteiras ao excluir uma perna', async () => {
    const { como } = await novoUsuario('transferencia');
    const corrente = await como('2026-12-01', (e) =>
      criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 100000 }),
    );
    const poupanca = await como('2026-12-01', (e) =>
      criarConta(e, { nome: 'Poupança', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }),
    );
    await como('2026-12-01', (e) =>
      registrarTransferencia(e, {
        origemId: corrente,
        destinoId: poupanca,
        valor: 30000,
        data: '2026-12-01',
        descricao: 'Guardar',
        efetivado: true,
        fatura: null,
      }),
    );
    const contas = await como('2026-12-01', (e) => listarContas(e));
    expect(contas.reduce((s, c) => s + c.saldo, 0)).toBe(100000);

    const lista = await como('2026-12-01', (e) => listarLancamentos(e, { de: '2026-12-01', ate: '2026-12-31' }));
    const transferencia = lista.find((l) => l.tipo === 'transferencia');
    expect(lista.filter((l) => l.tipo === 'transferencia')).toHaveLength(1);
    expect(transferencia?.contraparte?.nome).toBe('Poupança');

    expect(await como('2026-12-01', (e) => excluirLancamento(e, transferencia!.id))).toBe(2);
  });

  it('não deixam transferir de uma conta para ela mesma', async () => {
    const { como } = await novoUsuario('mesma');
    const conta = await como('2026-12-01', (e) => criarConta(e, { nome: 'C', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
    await expect(
      como('2026-12-01', (e) =>
        registrarTransferencia(e, { origemId: conta, destinoId: conta, valor: 1, data: '2026-12-01', descricao: 'x', efetivado: true, fatura: null }),
      ),
    ).rejects.toThrow(/diferentes/);
  });
});

describe('contas fixas', () => {
  it('gera ocorrências até 12 meses, estende uma vez por dia e não duplica', async () => {
    const { como, categoria } = await novoUsuario('serie');
    const contaId = await como('2026-12-01', (e) => criarConta(e, { nome: 'C', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
    const moradia = await categoria('Moradia');
    const serieId = await como('2026-12-02', (e) =>
      criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Aluguel',
        valor: 145000,
        contaId,
        categoriaId: moradia,
        formaDePagamento: 'boleto',
        frequencia: 'mensal',
        inicio: '2026-12-05',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      }),
    );
    const contar = (hoje: string) =>
      como(hoje, (e) => e.tx.select().from(lancamento).where(eq(lancamento.recorrenciaId, serieId)));
    expect((await contar('2026-12-02')).length).toBe(12);

    await como('2027-01-10', (e) => sincronizarAgendamentos(e));
    await como('2027-01-10', (e) => sincronizarAgendamentos(e));
    const datas = (await contar('2027-01-10')).map((l) => l.data).sort();
    expect(datas.length).toBe(14);
    expect(datas.at(-1)).toBe('2028-01-05');
  });

  it('pausar, retomar, editar valor e excluir preservam o que já foi pago', async () => {
    const { como, categoria } = await novoUsuario('ciclo');
    const contaId = await como('2026-12-01', (e) => criarConta(e, { nome: 'C', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
    const internet = await categoria('Contas da casa');
    const dados = {
      tipo: 'despesa' as const,
      descricao: 'Internet',
      valor: 11990,
      contaId,
      categoriaId: internet,
      formaDePagamento: 'boleto' as const,
      frequencia: 'mensal' as const,
      inicio: '2026-12-01',
      fim: null,
      observacoes: null,
    };
    const serieId = await como('2026-12-02', (e) => criarRecorrencia(e, { ...dados, primeiraJaEfetivada: true }));
    const linhas = (hoje: string) =>
      como(hoje, (e) => e.tx.select().from(lancamento).where(eq(lancamento.recorrenciaId, serieId)).orderBy(lancamento.data));

    expect((await linhas('2026-12-02'))[0]).toMatchObject({ data: '2026-12-01', efetivado: true });

    await como('2026-12-02', (e) => pausarRecorrencia(e, serieId));
    expect((await linhas('2026-12-02')).map((l) => l.data)).toEqual(['2026-12-01']);

    await como('2027-02-15', (e) => retomarRecorrencia(e, serieId));
    expect((await linhas('2027-02-15'))[1]?.data).toBe('2027-03-01');

    await como('2027-02-15', (e) => editarRecorrencia(e, serieId, { ...dados, valor: 12990 }));
    const atuais = await linhas('2027-02-15');
    expect(atuais[0]?.valor).toBe(-11990);
    expect(atuais.slice(1).every((l) => l.valor === -12990)).toBe(true);

    await como('2027-02-15', (e) => excluirRecorrencia(e, serieId));
    const restantes = await como('2027-02-15', (e) => e.tx.select().from(lancamento).where(eq(lancamento.contaId, contaId)));
    expect(restantes).toHaveLength(1);
    expect(restantes[0]).toMatchObject({ efetivado: true, recorrenciaId: null });
  });

  it('assinatura no cartão é cobrada sozinha quando a data chega', async () => {
    const { como, categoria } = await novoUsuario('assinatura');
    const cartaoId = await como('2026-12-01', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 100000, diaFechamento: 3, diaVencimento: 10 }),
    );
    const assinaturas = await categoria('Assinaturas');
    const serieId = await como('2026-12-01', (e) =>
      criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Streaming',
        valor: 5590,
        contaId: cartaoId,
        categoriaId: assinaturas,
        formaDePagamento: null,
        frequencia: 'mensal',
        inicio: '2026-12-15',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      }),
    );
    const efetivados = (hoje: string) =>
      como(hoje, (e) =>
        e.tx
          .select()
          .from(lancamento)
          .where(and(eq(lancamento.recorrenciaId, serieId), eq(lancamento.efetivado, true))),
      );
    expect(await efetivados('2026-12-01')).toHaveLength(0);
    await como('2026-12-16', (e) => sincronizarAgendamentos(e));
    const cobradas = await efetivados('2026-12-16');
    expect(cobradas.map((l) => [l.data, l.fatura])).toEqual([['2026-12-15', '2027-01-01']]);
  });
});

describe('isolamento nos casos de uso', () => {
  it('um usuário não lê, edita nem duplica registros de outro', async () => {
    const ana = await novoUsuario('ana');
    const bia = await novoUsuario('bia');
    const contaDaAna = await ana.como('2026-12-01', (e) =>
      criarConta(e, { nome: 'Da Ana', tipo: 'corrente', cor: 'azul', saldoInicial: 1000 }),
    );
    const [daAna] = await ana.como('2026-12-01', (e) =>
      e.tx.select({ id: lancamento.id }).from(lancamento).where(eq(lancamento.contaId, contaDaAna)),
    );
    const lancamentoDaAna = daAna!.id;

    await expect(bia.como('2026-12-01', (e) => obterConta(e, contaDaAna))).rejects.toThrow(/Não encontramos/);
    await expect(bia.como('2026-12-01', (e) => duplicarLancamento(e, lancamentoDaAna))).rejects.toThrow(/Não encontramos/);
    await expect(bia.como('2026-12-01', (e) => excluirLancamento(e, lancamentoDaAna))).rejects.toThrow(/Não encontramos/);
    await expect(bia.como('2026-12-01', (e) => ajustarSaldo(e, contaDaAna, 0))).rejects.toThrow(/Não encontramos/);
    expect(await bia.como('2026-12-01', (e) => listarLancamentos(e, { de: '2000-01-01', ate: '2100-01-01' }))).toHaveLength(0);
  });
});
