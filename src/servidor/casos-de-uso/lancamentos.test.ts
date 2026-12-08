import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { lancamento } from '../banco/esquema';
import type { Banco } from '../banco/transacao';
import { devolverCredito } from './cartoes';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta, listarContas } from './contas';
import {
  type EdicaoDeLancamento,
  type Lancamento,
  definirEfetivado,
  duplicarLancamento,
  editarLancamento,
  estornarLancamento,
  listarLancamentos,
  type NovoLancamento,
  registrarComRepeticao,
  registrarLancamento,
  registrarTransferencia,
} from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

/** Conta corrente com R$ 1.000 e cartão que fecha no dia 3 e vence no dia 10. */
async function cenario(nome: string) {
  const id = await criarUsuarioDeTeste(banco, nome);
  const como = comoUsuario(banco, id);
  await como('2026-12-01', (e) => garantirDadosIniciais(e.tx, id));
  const contaId = await como('2026-12-01', (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 100000 }));
  const cartaoId = await como('2026-12-01', (e) =>
    criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
  );
  const compras = (await como('2026-12-01', (e) => categoriaPeloNome(e, 'Compras', 'despesa')))!;
  const lancar = (hoje: string, dados: Partial<NovoLancamento>) =>
    como(hoje, (e) =>
      registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Compra',
        valor: 10000,
        data: hoje,
        contaId: cartaoId,
        categoriaId: compras,
        efetivado: true,
        formaDePagamento: null,
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
        ...dados,
      }),
    );
  const ler = (lancamentoId: string): Promise<Lancamento> =>
    como('2026-12-01', (e) => e.tx.select().from(lancamento).where(eq(lancamento.id, lancamentoId))).then(([l]) => l!);
  /** Edição como o formulário envia: os campos gravados, com as mudanças por cima. */
  const editar = async (hoje: string, lancamentoId: string, mudancas: Partial<EdicaoDeLancamento>) => {
    const atual = await ler(lancamentoId);
    return como(hoje, (e) =>
      editarLancamento(e, lancamentoId, {
        descricao: atual.descricao,
        valor: Math.abs(atual.valor),
        data: atual.data,
        contaId: atual.contaId,
        categoriaId: atual.categoriaId,
        efetivado: atual.efetivado,
        formaDePagamento: atual.formaDePagamento,
        fatura: atual.fatura,
        observacoes: atual.observacoes,
        etiquetas: atual.etiquetas,
        ...mudancas,
      }),
    );
  };
  const saldo = async (hoje: string) => (await como(hoje, (e) => listarContas(e))).find((c) => c.id === contaId)?.saldo;
  return { id, como, contaId, cartaoId, compras, lancar, ler, editar, saldo };
}

describe('estornos', () => {
  it('editar um estorno não passa do valor da compra que ainda não foi estornado', async () => {
    const { como, lancar, editar, ler } = await cenario('editar-estorno');
    const [compra] = await lancar('2026-12-02', { valor: 10000 });
    const primeiro = await como('2026-12-02', (e) => estornarLancamento(e, compra!, { valor: 3000, data: '2026-12-02', fatura: null }));
    const segundo = await como('2026-12-02', (e) => estornarLancamento(e, compra!, { valor: 2000, data: '2026-12-02', fatura: null }));

    await expect(editar('2026-12-02', primeiro, { valor: 50000 })).rejects.toThrow(/estorno não pode passar/i);
    await expect(editar('2026-12-02', segundo, { valor: 7001 })).rejects.toThrow(/estorno não pode passar/i);
    await editar('2026-12-02', segundo, { valor: 7000 });
    expect((await ler(segundo)).valor).toBe(7000);
  });

  it('a compra não fica menor que a soma dos estornos dela', async () => {
    const { como, lancar, editar, ler } = await cenario('compra-menor');
    const [compra] = await lancar('2026-12-02', { valor: 10000 });
    await como('2026-12-02', (e) => estornarLancamento(e, compra!, { valor: 6000, data: '2026-12-02', fatura: null }));

    await expect(editar('2026-12-02', compra!, { valor: 5999 })).rejects.toThrow(/estornos/i);
    await editar('2026-12-02', compra!, { valor: 6000 });
    expect((await ler(compra!)).valor).toBe(-6000);
  });

  it('levar o valor às parcelas seguintes respeita os estornos de cada uma', async () => {
    const { como, lancar, editar } = await cenario('parcelas-estornadas');
    const [, segunda, terceira] = await lancar('2026-12-02', { valor: 30000, parcelas: 3 });
    await como('2026-12-02', (e) => estornarLancamento(e, terceira!, { valor: 8000, data: '2026-12-02', fatura: null }));

    await expect(editar('2026-12-02', segunda!, { valor: 5000, aplicarAsProximas: true })).rejects.toThrow(/estornos/i);
    await editar('2026-12-02', segunda!, { valor: 5000 });
  });

  it('despesa ainda não paga, fora do cartão, não recebe estorno e o saldo não muda', async () => {
    const { como, lancar, contaId, saldo } = await cenario('estorno-pendente');
    const [condominio] = await lancar('2026-12-03', { contaId, valor: 60000, data: '2026-12-20', efetivado: false, formaDePagamento: 'boleto' });

    await expect(
      como('2026-12-03', (e) => estornarLancamento(e, condominio!, { valor: 10000, data: '2026-12-03', fatura: null })),
    ).rejects.toThrow(/ainda não foi paga/i);
    expect(await saldo('2026-12-03')).toBe(100000);
  });

  it('compra no cartão com data futura não recebe estorno, e o cartão não ganha crédito antes da compra', async () => {
    const { como, lancar, cartaoId } = await cenario('estorno-cartao-futuro');
    const [compra] = await lancar('2026-12-02', { valor: 10000, data: '2026-12-20' });

    await expect(
      como('2026-12-02', (e) => estornarLancamento(e, compra!, { valor: 4000, data: '2026-12-02', fatura: null })),
    ).rejects.toThrow(/ainda não aconteceu/i);
    const cartao = (await como('2026-12-02', (e) => listarContas(e))).find((c) => c.id === cartaoId);
    expect(cartao?.saldo).toBe(0);
  });

  it('compra no cartão movida para data futura continua efetivada, mas não recebe estorno antes da data', async () => {
    const { como, lancar, editar, cartaoId } = await cenario('estorno-compra-movida');
    const [compra] = await lancar('2026-12-02', { valor: 10000 });
    await editar('2026-12-02', compra!, { data: '2026-12-20' });

    await expect(
      como('2026-12-02', (e) => estornarLancamento(e, compra!, { valor: 4000, data: '2026-12-02', fatura: null })),
    ).rejects.toThrow(/ainda não aconteceu/i);
    const cartao = (await como('2026-12-02', (e) => listarContas(e))).find((c) => c.id === cartaoId);
    expect(cartao?.saldo).toBe(0);
  });

  it('estorno com data anterior à da compra é recusado', async () => {
    const { como, lancar } = await cenario('estorno-antes-da-compra');
    const [compra] = await lancar('2026-12-05', { valor: 10000 });

    await expect(
      como('2026-12-05', (e) => estornarLancamento(e, compra!, { valor: 4000, data: '2026-12-02', fatura: null })),
    ).rejects.toThrow(/anterior à da compra/i);
    await como('2026-12-05', (e) => estornarLancamento(e, compra!, { valor: 4000, data: '2026-12-05', fatura: null }));
  });

  it('compra estornada não vai para depois de hoje nem do estorno, e o estorno não vai para antes da compra', async () => {
    const { como, lancar, editar, cartaoId } = await cenario('estorno-e-depois-data-da-compra');
    const [compra] = await lancar('2026-12-04', { valor: 10000 });
    const estorno = await como('2026-12-04', (e) => estornarLancamento(e, compra!, { valor: 10000, data: '2026-12-04', fatura: null }));

    await expect(editar('2026-12-04', compra!, { data: '2026-12-20' })).rejects.toThrow(/exclua o estorno/i);
    await expect(editar('2026-12-06', compra!, { data: '2026-12-05' })).rejects.toThrow(/exclua o estorno/i);
    await expect(editar('2026-12-04', estorno, { data: '2026-12-03' })).rejects.toThrow(/anterior à da compra/i);
    const cartao = (await como('2026-12-04', (e) => listarContas(e))).find((c) => c.id === cartaoId);
    expect(cartao?.saldo).toBe(0);
    await editar('2026-12-04', compra!, { data: '2026-12-02' });
  });

  it('parcela de fatura futura de uma compra já feita aceita estorno, que entra como crédito na fatura', async () => {
    const { como, lancar, ler } = await cenario('estorno-parcela-futura');
    const [, , terceira] = await lancar('2026-12-02', { valor: 30000, parcelas: 3 });
    const estorno = await como('2026-12-02', (e) => estornarLancamento(e, terceira!, { valor: 4000, data: '2026-12-02', fatura: null }));
    expect(await ler(estorno)).toMatchObject({ valor: 4000, fatura: '2026-12-01' });
  });

  it('despesa paga com estorno não volta a pendente, nem pelo menu nem pela edição', async () => {
    const { como, lancar, editar, contaId, saldo } = await cenario('estorno-pendente-de-novo');
    const [luz] = await lancar('2026-12-02', { contaId, valor: 10000, formaDePagamento: 'pix' });
    await como('2026-12-02', (e) => estornarLancamento(e, luz!, { valor: 3000, data: '2026-12-02', fatura: null }));
    expect(await saldo('2026-12-02')).toBe(100000 - 10000 + 3000);

    await expect(como('2026-12-02', (e) => definirEfetivado(e, luz!, false))).rejects.toThrow(/estorno/i);
    await expect(editar('2026-12-02', luz!, { efetivado: false })).rejects.toThrow(/estorno/i);
    expect(await saldo('2026-12-02')).toBe(100000 - 10000 + 3000);
  });

  it('compra com estorno não muda de conta, para o estorno não ficar na conta antiga', async () => {
    const { como, lancar, editar, contaId, ler } = await cenario('estorno-troca-de-conta');
    const [compra] = await lancar('2026-12-02', { valor: 10000 });
    const estorno = await como('2026-12-02', (e) => estornarLancamento(e, compra!, { valor: 3000, data: '2026-12-02', fatura: null }));

    await expect(editar('2026-12-02', compra!, { contaId, efetivado: true, fatura: null })).rejects.toThrow(/estorno/i);
    await expect(editar('2026-12-02', estorno, { contaId, efetivado: true, fatura: null })).rejects.toThrow(/estorno/i);
    expect((await ler(compra!)).contaId).not.toBe(contaId);
  });

  it('estorno não é duplicado: a cópia viraria uma despesa negativa', async () => {
    const { como, lancar, contaId, saldo } = await cenario('duplicar-estorno');
    const [luz] = await lancar('2026-12-02', { contaId, valor: 10000, formaDePagamento: 'pix' });
    const estorno = await como('2026-12-02', (e) => estornarLancamento(e, luz!, { valor: 3000, data: '2026-12-02', fatura: null }));

    await expect(como('2026-12-03', (e) => duplicarLancamento(e, estorno))).rejects.toThrow(/estorno/i);
    expect(await saldo('2026-12-03')).toBe(100000 - 10000 + 3000);
  });
});

describe('edição de transferência', () => {
  it('troca a origem e o destino, e as duas pernas continuam somando zero', async () => {
    const { como, contaId, ler, editar } = await cenario('transferencia-troca');
    const reserva = await como('2026-12-01', (e) => criarConta(e, { nome: 'Reserva', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
    const carteira = await como('2026-12-01', (e) => criarConta(e, { nome: 'Carteira', tipo: 'dinheiro', cor: 'ambar', saldoInicial: 0 }));
    const transferenciaId = await como('2026-12-02', (e) =>
      registrarTransferencia(e, { origemId: contaId, destinoId: reserva, valor: 20000, data: '2026-12-02', descricao: 'Guardar', efetivado: true, fatura: null }),
    );
    const pernas = () =>
      como('2026-12-02', (e) => e.tx.select().from(lancamento).where(eq(lancamento.transferenciaId, transferenciaId)).orderBy(lancamento.valor));
    const [saida] = await pernas();

    await editar('2026-12-02', saida!.id, { origemId: carteira, destinoId: contaId, valor: 25000 });
    const [novaSaida, novaEntrada] = await pernas();
    expect([novaSaida!.contaId, novaSaida!.valor]).toEqual([carteira, -25000]);
    expect([novaEntrada!.contaId, novaEntrada!.valor]).toEqual([contaId, 25000]);
    expect((await ler(saida!.id)).tipo).toBe('transferencia');

    await expect(editar('2026-12-02', saida!.id, { origemId: carteira, destinoId: carteira })).rejects.toThrow(/diferentes/i);
  });

  it('no pagamento de fatura, a conta de origem muda e o cartão fica; transferência comum não vira pagamento', async () => {
    const { como, contaId, cartaoId, editar } = await cenario('pagamento-troca');
    const reserva = await como('2026-12-01', (e) => criarConta(e, { nome: 'Reserva', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
    const pagamentoId = await como('2026-12-05', (e) =>
      registrarTransferencia(e, { origemId: contaId, destinoId: cartaoId, valor: 10000, data: '2026-12-05', descricao: 'Pagamento', efetivado: true, fatura: '2026-12-01' }),
    );
    const pernas = (transferenciaId: string) =>
      como('2026-12-05', (e) => e.tx.select().from(lancamento).where(eq(lancamento.transferenciaId, transferenciaId)).orderBy(lancamento.valor));
    const [saida] = await pernas(pagamentoId);

    await editar('2026-12-05', saida!.id, { origemId: reserva, destinoId: cartaoId });
    const [novaSaida, noCartao] = await pernas(pagamentoId);
    expect(novaSaida!.contaId).toBe(reserva);
    expect([noCartao!.contaId, noCartao!.fatura]).toEqual([cartaoId, '2026-12-01']);
    // A fatura também fica, mesmo que a edição mande outra: pagar uma fatura futura não abateria a atual.
    await editar('2026-12-05', saida!.id, { origemId: reserva, destinoId: cartaoId, fatura: '2027-02-01' });
    expect((await pernas(pagamentoId))[1]!.fatura).toBe('2026-12-01');
    await expect(editar('2026-12-05', saida!.id, { origemId: reserva, destinoId: contaId })).rejects.toThrow(/cartão/i);

    const comumId = await como('2026-12-05', (e) =>
      registrarTransferencia(e, { origemId: contaId, destinoId: reserva, valor: 5000, data: '2026-12-05', descricao: 'Guardar', efetivado: true, fatura: null }),
    );
    const [saidaComum] = await pernas(comumId);
    await expect(editar('2026-12-05', saidaComum!.id, { origemId: contaId, destinoId: cartaoId })).rejects.toThrow(/cartão/i);
  });

  it('devolução de crédito do cartão não é editada: a perna do cartão iria para a conta escolhida', async () => {
    const { como, contaId, cartaoId, editar } = await cenario('devolucao-editada');
    const reserva = await como('2026-12-01', (e) => criarConta(e, { nome: 'Reserva', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
    await como('2026-12-05', (e) =>
      registrarTransferencia(e, { origemId: contaId, destinoId: cartaoId, valor: 10000, data: '2026-12-05', descricao: 'Pagamento', efetivado: true, fatura: '2027-01-01' }),
    );
    const devolucaoId = await como('2026-12-05', (e) => devolverCredito(e, { cartaoId, contaId, valor: 10000, data: '2026-12-05' }));
    const pernas = () =>
      como('2026-12-05', (e) => e.tx.select().from(lancamento).where(eq(lancamento.transferenciaId, devolucaoId)).orderBy(lancamento.valor));
    const [noCartao, naConta] = await pernas();

    await expect(editar('2026-12-05', noCartao!.id, { origemId: reserva, destinoId: contaId })).rejects.toThrow(/exclua/i);
    await expect(editar('2026-12-05', naConta!.id, { valor: 5000 })).rejects.toThrow(/exclua/i);
    expect((await pernas()).map((p) => [p.contaId, p.valor])).toEqual([
      [cartaoId, -10000],
      [contaId, 10000],
    ]);
  });
});

describe('marcar como pendente', () => {
  it('marcar como pago com a data de hoje e desfazer com a data de antes devolve o vencimento e o saldo', async () => {
    const { como, contaId, compras, lancar, ler, saldo } = await cenario('pago-e-desfeito');
    const [luz] = await lancar('2026-12-01', { descricao: 'Luz', valor: 20000, data: '2026-12-10', contaId, categoriaId: compras, efetivado: false });
    await como('2026-12-07', (e) => definirEfetivado(e, luz!, true, { data: '2026-12-07' }));
    expect(await ler(luz!)).toMatchObject({ efetivado: true, data: '2026-12-07' });
    expect(await saldo('2026-12-07')).toBe(100000 - 20000);

    await como('2026-12-07', (e) => definirEfetivado(e, luz!, false, { data: '2026-12-10' }));
    expect(await ler(luz!)).toMatchObject({ efetivado: false, data: '2026-12-10', valor: -20000 });
    expect(await saldo('2026-12-07')).toBe(100000);
  });

  it('pagamento de fatura não volta a pendente: a data decide se ele já foi feito', async () => {
    const { como, contaId, cartaoId, saldo } = await cenario('pagamento-pendente');
    const comum = await como('2026-12-01', (e) => criarConta(e, { nome: 'Reserva', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
    const pernas = (transferenciaId: string) =>
      como('2026-12-05', (e) => e.tx.select().from(lancamento).where(eq(lancamento.transferenciaId, transferenciaId)).orderBy(lancamento.valor));
    const pagamentoId = await como('2026-12-05', (e) =>
      registrarTransferencia(e, { origemId: contaId, destinoId: cartaoId, valor: 10000, data: '2026-12-05', descricao: 'Pagamento', efetivado: true, fatura: '2026-12-01' }),
    );
    const [saida] = await pernas(pagamentoId);

    await expect(como('2026-12-05', (e) => definirEfetivado(e, saida!.id, false))).rejects.toThrow(/fatura/i);
    expect((await pernas(pagamentoId)).map((p) => p.efetivado)).toEqual([true, true]);
    expect(await saldo('2026-12-05')).toBe(100000 - 10000);

    const guardarId = await como('2026-12-05', (e) =>
      registrarTransferencia(e, { origemId: contaId, destinoId: comum, valor: 5000, data: '2026-12-05', descricao: 'Guardar', efetivado: true, fatura: null }),
    );
    const [saidaComum] = await pernas(guardarId);
    await como('2026-12-05', (e) => definirEfetivado(e, saidaComum!.id, false));
    expect((await pernas(guardarId)).map((p) => p.efetivado)).toEqual([false, false]);
  });
});

describe('fatura da compra editada', () => {
  it('mudar a data da compra no cartão recalcula a fatura, mesmo com a fatura antiga enviada', async () => {
    const { lancar, editar, ler } = await cenario('data-da-compra');
    const [compra] = await lancar('2026-12-02', { data: '2026-12-02' });
    expect((await ler(compra!)).fatura).toBe('2026-12-01');

    await editar('2026-12-06', compra!, { data: '2026-12-05', fatura: '2026-12-01' });
    expect((await ler(compra!)).fatura).toBe('2027-01-01');
  });

  it('sem mudar a data, a fatura escolhida e a gravada continuam valendo', async () => {
    const { lancar, editar, ler } = await cenario('fatura-escolhida');
    const [compra] = await lancar('2026-12-02', { data: '2026-12-02' });

    await editar('2026-12-02', compra!, { fatura: '2027-01-01' });
    expect((await ler(compra!)).fatura).toBe('2027-01-01');
    await editar('2026-12-02', compra!, { descricao: 'Compra corrigida' });
    expect((await ler(compra!)).fatura).toBe('2027-01-01');
  });
});

describe('filtro de pendentes', () => {
  it('pendente é o que não foi efetivado e não está numa fatura', async () => {
    const { como, lancar, contaId } = await cenario('pendentes');
    await lancar('2026-12-03', { descricao: 'Streaming', data: '2026-12-22' });
    await lancar('2026-12-03', { descricao: 'Internet', contaId, data: '2026-12-12', efetivado: false, formaDePagamento: 'boleto' });

    const pendentes = await como('2026-12-03', (e) => listarLancamentos(e, { de: '2026-12-01', ate: '2026-12-31', situacao: 'pendentes' }));
    expect(pendentes.map((l) => l.descricao)).toEqual(['Internet']);
  });
});

describe('repetir pelo formulário de lançamento', () => {
  const aluguel = (contaId: string, categoriaId: string, data: string): Omit<NovoLancamento, 'parcelas'> => ({
    tipo: 'despesa',
    descricao: 'Aluguel',
    valor: 50000,
    data,
    contaId,
    categoriaId,
    efetivado: true,
    formaDePagamento: 'pix',
    fatura: null,
    observacoes: null,
    etiquetas: [],
  });
  const daSerie = (como: ReturnType<typeof comoUsuario>, serieId: string) =>
    como('2026-12-03', (e) =>
      e.tx
        .select({ data: lancamento.data, efetivado: lancamento.efetivado })
        .from(lancamento)
        .where(and(eq(lancamento.recorrenciaId, serieId), eq(lancamento.usuarioId, e.usuarioId)))
        .orderBy(lancamento.data),
    );

  it('com data de um mês anterior, grava o lançamento informado e a série segue no mês seguinte', async () => {
    const { como, contaId, compras, saldo } = await cenario('repetir-passado');
    const serieId = await como('2026-12-03', (e) => registrarComRepeticao(e, aluguel(contaId, compras, '2026-11-28'), 'mensal'));

    expect(await saldo('2026-12-03')).toBe(100000 - 50000);
    const ocorrencias = await daSerie(como, serieId);
    expect(ocorrencias.slice(0, 2)).toEqual([
      { data: '2026-11-28', efetivado: true },
      { data: '2026-12-28', efetivado: false },
    ]);
  });

  it('com data deste mês, a primeira ocorrência já paga não se repete', async () => {
    const { como, contaId, compras, saldo } = await cenario('repetir-este-mes');
    const serieId = await como('2026-12-03', (e) => registrarComRepeticao(e, aluguel(contaId, compras, '2026-12-01'), 'mensal'));

    expect(await saldo('2026-12-03')).toBe(100000 - 50000);
    const ocorrencias = await daSerie(como, serieId);
    expect(ocorrencias.slice(0, 2)).toEqual([
      { data: '2026-12-01', efetivado: true },
      { data: '2027-01-01', efetivado: false },
    ]);
  });
});
