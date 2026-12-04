import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { lancamento } from '../banco/esquema';
import type { Banco } from '../banco/transacao';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta, listarContas } from './contas';
import {
  type EdicaoDeLancamento,
  type Lancamento,
  editarLancamento,
  estornarLancamento,
  listarLancamentos,
  type NovoLancamento,
  registrarComRepeticao,
  registrarLancamento,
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

  it('compra futura no cartão aceita estorno, que entra como crédito na fatura', async () => {
    const { como, lancar, ler } = await cenario('estorno-cartao-futuro');
    const [compra] = await lancar('2026-12-02', { valor: 10000, data: '2026-12-20' });
    const estorno = await como('2026-12-02', (e) => estornarLancamento(e, compra!, { valor: 4000, data: '2026-12-02', fatura: null }));
    expect((await ler(estorno)).valor).toBe(4000);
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
