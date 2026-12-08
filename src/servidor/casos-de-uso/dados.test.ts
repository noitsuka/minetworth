import type { PGlite } from '@electric-sql/pglite';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { TransacaoImportada } from '@/dominio/importacao/arquivo';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { categoria, conta, divida, lancamento, meta, movimentoDeMeta, orcamento } from '../banco/esquema';
import type { Banco } from '../banco/transacao';
import { BYTES_LIDOS_POR_DIA } from '../limite-de-taxa';
import { devolverCredito } from './cartoes';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta, definirArquivamento, listarContas } from './contas';
import {
  bytesDaConferencia,
  bytesDaExportacao,
  confirmarImportacao,
  desfazerImportacao,
  exportarDados,
  exportarLancamentosCsv,
  prepararImportacao,
} from './dados';
import { estornarLancamento, registrarLancamento, registrarTransferencia } from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';
import { criarRecorrencia } from './recorrencias';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

const HOJE = '2026-12-03';

async function novoUsuario(nome: string) {
  const id = await criarUsuarioDeTeste(banco, nome);
  const como = comoUsuario(banco, id);
  await como(HOJE, (e) => garantirDadosIniciais(e.tx, id));
  const contaId = await como(HOJE, (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
  const categoriaDeDespesaId = (await como(HOJE, (e) => categoriaPeloNome(e, 'Outras despesas', 'despesa')))!;
  const categoriaDeReceitaId = (await como(HOJE, (e) => categoriaPeloNome(e, 'Outras receitas', 'receita')))!;
  const importar = (transacoes: TransacaoImportada[], destino = contaId) =>
    como(HOJE, (e) => confirmarImportacao(e, { contaId: destino, transacoes, categoriaDeDespesaId, categoriaDeReceitaId }));
  const previa = (transacoes: TransacaoImportada[], destino = contaId) =>
    como(HOJE, (e) => prepararImportacao(e, { contaId: destino, transacoes }));
  const doLote = (loteId: string) =>
    como(HOJE, (e) => e.tx.select().from(lancamento).where(eq(lancamento.loteDeImportacao, loteId)).orderBy(lancamento.data));
  return { id, como, contaId, categoriaDeDespesaId, categoriaDeReceitaId, importar, previa, doLote };
}

const t = (data: string, valor: number, descricao: string, idExterno: string | null = null): TransacaoImportada => ({
  data,
  valor,
  descricao,
  idExterno,
});

describe('importação', () => {
  it('grava as novas como receita ou despesa efetivadas, num lote só, e reimportar não duplica', async () => {
    const u = await novoUsuario('importa');
    const arquivo = [t('2026-12-01', -4550, 'Mercado', 'A1'), t('2026-12-02', 250000, 'Salário', 'A2'), t('2026-12-03', -1990, 'Streaming')];

    const { loteId, importadas } = await u.importar(arquivo);
    expect(importadas).toBe(3);
    const gravados = await u.doLote(loteId);
    expect(gravados.map((l) => [l.tipo, l.valor, l.categoriaId, l.efetivado, l.idExterno, l.fatura])).toEqual([
      ['despesa', -4550, u.categoriaDeDespesaId, true, 'A1', null],
      ['receita', 250000, u.categoriaDeReceitaId, true, 'A2', null],
      ['despesa', -1990, u.categoriaDeDespesaId, true, null, null],
    ]);
    const [conta] = await u.como(HOJE, (e) => listarContas(e));
    expect(conta?.saldo).toBe(250000 - 4550 - 1990);

    expect((await u.previa(arquivo)).map((p) => p.situacao)).toEqual(['duplicada', 'duplicada', 'duplicada']);
    expect((await u.importar(arquivo)).importadas).toBe(0);
  });

  it('acha duplicada pelo FITID ou por data, valor e descrição, e cada lançamento existente absorve uma transação só', async () => {
    const u = await novoUsuario('duplicadas');
    await u.importar([t('2026-12-01', -4550, 'Mercado', 'F1')]);
    await u.como(HOJE, (e) =>
      registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Padaria Pão Quente',
        valor: 500,
        data: '2026-12-02',
        contaId: u.contaId,
        categoriaId: u.categoriaDeDespesaId,
        efetivado: true,
        formaDePagamento: 'pix',
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      }),
    );

    const previa = await u.previa([
      t('2026-12-02', -500, 'PADARIA PAO QUENTE', 'F2'),
      t('2026-12-02', -500, 'Padaria Pão Quente', 'F3'),
      t('2026-12-01', -4550, 'Mercado', 'F9'),
      t('2026-12-01', -4550, 'Mercado', 'F1'),
      t('2026-12-03', 10000, 'Pix recebido', 'F4'),
      t('2026-12-03', 10000, 'Pix recebido', 'F4'),
    ]);
    expect(previa.map((p) => p.situacao)).toEqual(['duplicada', 'nova', 'nova', 'duplicada', 'nova', 'duplicada']);
  });

  it('transação que casa com uma ocorrência pendente efetiva a ocorrência, sem criar outro lançamento', async () => {
    const u = await novoUsuario('pendente');
    await u.como(HOJE, (e) =>
      criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Aluguel',
        valor: 150000,
        contaId: u.contaId,
        categoriaId: u.categoriaDeDespesaId,
        formaDePagamento: 'boleto',
        frequencia: 'mensal',
        inicio: '2026-12-01',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      }),
    );
    const arquivo = [t('2026-12-01', -150000, 'ALUGUEL', 'R1'), t('2026-12-02', -900, 'Café', 'R2')];

    expect((await u.previa(arquivo)).map((p) => p.situacao)).toEqual(['prevista', 'nova']);
    const { loteId, importadas, efetivadas } = await u.importar(arquivo);
    expect([importadas, efetivadas]).toEqual([1, 1]);
    expect((await u.doLote(loteId)).map((l) => l.descricao)).toEqual(['Café']);

    const [conta] = await u.como(HOJE, (e) => listarContas(e));
    expect(conta?.saldo).toBe(-150000 - 900);
    const [aluguel] = await u.como(HOJE, (e) =>
      e.tx.select().from(lancamento).where(and(eq(lancamento.descricao, 'Aluguel'), eq(lancamento.data, '2026-12-01'))),
    );
    expect(aluguel?.efetivado).toBe(true);
    expect((await u.previa(arquivo)).map((p) => p.situacao)).toEqual(['duplicada', 'duplicada']);
  });

  it('pagamento de fatura já registrado como transferência casa com a linha do extrato pela data e pelo valor', async () => {
    const u = await novoUsuario('pagamento');
    const cartaoId = await u.como(HOJE, (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await u.como(HOJE, (e) =>
      registrarTransferencia(e, {
        origemId: u.contaId,
        destinoId: cartaoId,
        valor: 100000,
        data: '2026-12-02',
        descricao: 'Pagamento da fatura de dezembro',
        efetivado: true,
        fatura: '2026-12-01',
      }),
    );

    const arquivo = [t('2026-12-02', -100000, 'PAGTO FATURA CARTAO', 'P1'), t('2026-12-03', -100000, 'PIX ENVIADO', 'P2')];
    expect((await u.previa(arquivo)).map((p) => p.situacao)).toEqual(['duplicada', 'nova']);
    expect((await u.importar(arquivo)).importadas).toBe(1);
    const [conta] = await u.como(HOJE, (e) => listarContas(e));
    expect(conta?.saldo).toBe(-200000);
  });

  it('compra com a data e o valor de um pagamento de fatura agendado entra como despesa e não efetiva o pagamento', async () => {
    const u = await novoUsuario('compra-x-pagamento');
    const cartaoId = await u.como(HOJE, (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await u.como(HOJE, (e) =>
      registrarTransferencia(e, {
        origemId: u.contaId,
        destinoId: cartaoId,
        valor: 50000,
        data: '2026-12-08',
        descricao: 'Pagamento da fatura de dezembro',
        efetivado: false,
        fatura: '2026-12-01',
      }),
    );
    const pernasEfetivadas = () =>
      u.como(HOJE, async (e) =>
        (await e.tx.select().from(lancamento).where(eq(lancamento.tipo, 'transferencia'))).map((l) => l.efetivado),
      );

    // PAG* é o prefixo da maquininha do PagSeguro, não um pagamento.
    const compra = [t('2026-12-08', -50000, 'SUPERMERCADO BOM PRECO', 'S1'), t('2026-12-08', -50000, 'PAG*PADARIA DA VILA', 'S3')];
    expect((await u.previa(compra)).map((p) => p.situacao)).toEqual(['nova', 'nova']);
    const { loteId, efetivadas } = await u.importar(compra);
    expect(efetivadas).toBe(0);
    expect((await u.doLote(loteId)).map((l) => [l.tipo, l.valor])).toEqual([
      ['despesa', -50000],
      ['despesa', -50000],
    ]);
    expect(await pernasEfetivadas()).toEqual([false, false]);

    // A linha do pagamento continua casando, mesmo depois das compras do mesmo valor no mesmo dia.
    const extrato = [...compra, t('2026-12-08', -50000, 'PAGTO FATURA CARTAO', 'S2')];
    expect((await u.previa(extrato)).map((p) => p.situacao)).toEqual(['duplicada', 'duplicada', 'prevista']);
    expect((await u.importar(extrato)).efetivadas).toBe(1);
    expect(await pernasEfetivadas()).toEqual([true, true]);
  });

  it('pagamento de fatura só casa com linha que fala de fatura ou cartão, e a compra por PIX do mesmo valor entra como despesa', async () => {
    const u = await novoUsuario('pix-x-pagamento');
    const cartaoId = await u.como(HOJE, (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await u.como(HOJE, (e) =>
      registrarTransferencia(e, {
        origemId: u.contaId,
        destinoId: cartaoId,
        valor: 50000,
        data: '2026-12-08',
        descricao: 'Pagamento da fatura de dezembro',
        efetivado: false,
        fatura: '2026-12-01',
      }),
    );
    const pernasEfetivadas = () =>
      u.como(HOJE, async (e) =>
        (await e.tx.select().from(lancamento).where(eq(lancamento.tipo, 'transferencia'))).map((l) => l.efetivado),
      );

    const compra = [t('2026-12-08', -50000, 'PIX ENVIADO SUPERMERCADO BOM PRECO', 'Q1')];
    expect((await u.previa(compra)).map((p) => p.situacao)).toEqual(['nova']);
    const { loteId, efetivadas } = await u.importar(compra);
    expect(efetivadas).toBe(0);
    expect((await u.doLote(loteId)).map((l) => [l.tipo, l.valor])).toEqual([['despesa', -50000]]);
    expect(await pernasEfetivadas()).toEqual([false, false]);

    // O PIX comum vem antes no arquivo, mas o pagamento fica com a linha da fatura.
    const extrato = [t('2026-12-08', -50000, 'PIX ENVIADO MERCADO', 'Q2'), t('2026-12-08', -50000, 'PAGTO FATURA', 'Q3')];
    expect((await u.previa(extrato)).map((p) => p.situacao)).toEqual(['nova', 'prevista']);
    expect(await u.importar(extrato)).toMatchObject({ importadas: 1, efetivadas: 1 });
    expect(await pernasEfetivadas()).toEqual([true, true]);
  });

  it('transferência entre contas próprias continua casando com PIX, e a linha da fatura fica com o pagamento do mesmo valor', async () => {
    const u = await novoUsuario('pix-x-transferencia');
    const poupancaId = await u.como(HOJE, (e) => criarConta(e, { nome: 'Poupança', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
    const cartaoId = await u.como(HOJE, (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    for (const destinoId of [poupancaId, cartaoId]) {
      await u.como(HOJE, (e) =>
        registrarTransferencia(e, {
          origemId: u.contaId,
          destinoId,
          valor: 50000,
          data: '2026-12-08',
          descricao: 'Transferência agendada',
          efetivado: false,
          fatura: destinoId === cartaoId ? '2026-12-01' : null,
        }),
      );
    }

    const extrato = [t('2026-12-08', -50000, 'PAGTO FATURA CARTAO', 'T1'), t('2026-12-08', -50000, 'PIX ENVIADO', 'T2')];
    expect((await u.previa(extrato)).map((p) => p.situacao)).toEqual(['prevista', 'prevista']);
    expect(await u.importar(extrato)).toMatchObject({ importadas: 0, efetivadas: 2 });
  });

  it('devolução de crédito do cartão já registrada casa com o PIX recebido e não conta duas vezes', async () => {
    const u = await novoUsuario('devolucao-de-credito');
    const cartaoId = await u.como(HOJE, (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await u.como(HOJE, (e) =>
      registrarTransferencia(e, {
        origemId: u.contaId,
        destinoId: cartaoId,
        valor: 50000,
        data: '2026-12-01',
        descricao: 'Pagamento da fatura de dezembro',
        efetivado: true,
        fatura: '2026-12-01',
      }),
    );
    await u.como(HOJE, (e) => devolverCredito(e, { cartaoId, contaId: u.contaId, valor: 50000, data: '2026-12-03' }));

    const extrato = [t('2026-12-03', 50000, 'PIX RECEBIDO NU PAGAMENTOS SA', 'D1')];
    expect((await u.previa(extrato)).map((p) => p.situacao)).toEqual(['duplicada']);
    expect((await u.importar(extrato)).importadas).toBe(0);
    const contas = await u.como(HOJE, (e) => listarContas(e));
    expect(contas.find((c) => c.id === u.contaId)?.saldo).toBe(0);

    // No extrato do cartão, a mesma devolução não volta como compra; uma compra comum do mesmo valor continua entrando.
    const doCartao = [t('2026-12-03', -50000, 'DEVOLUCAO SALDO CREDOR'), t('2026-12-03', -50000, 'LOJA DO BAIRRO')];
    expect((await u.previa(doCartao, cartaoId)).map((p) => p.situacao)).toEqual(['duplicada', 'nova']);
    expect((await u.importar(doCartao, cartaoId)).importadas).toBe(1);
    const depois = await u.como(HOJE, (e) => listarContas(e));
    expect(depois.find((c) => c.id === cartaoId)?.saldo).toBe(-50000);
  });

  it('transação importada e depois corrigida na data ou no valor continua duplicada ao reimportar o arquivo', async () => {
    const u = await novoUsuario('fitid-editado');
    const arquivo = [t('2026-12-02', -5000, 'PADARIA DO ZE', 'F-001'), t('2026-12-02', -2000, 'FARMACIA', 'F-002')];
    const [padaria, farmacia] = await u.doLote((await u.importar(arquivo)).loteId);
    await u.como(HOJE, async (e) => {
      await e.tx.update(lancamento).set({ data: '2026-11-30' }).where(eq(lancamento.id, padaria!.id));
      await e.tx.update(lancamento).set({ valor: -2500 }).where(eq(lancamento.id, farmacia!.id));
    });

    expect((await u.previa(arquivo)).map((p) => p.situacao)).toEqual(['duplicada', 'duplicada']);
    expect((await u.importar(arquivo)).importadas).toBe(0);

    // Mesmo FITID com outra descrição, ou a mesma descrição um mês depois, é outra transação.
    const outras = [t('2026-12-03', -5000, 'MERCADO', 'F-001'), t('2027-01-02', -2000, 'FARMACIA', 'F-002')];
    expect((await u.previa(outras)).map((p) => [p.situacao, p.idExterno])).toEqual([
      ['nova', null],
      ['nova', null],
    ]);
  });

  it('FITID repetido em outro arquivo, com data ou valor diferentes, não descarta a transação nova', async () => {
    const u = await novoUsuario('fitid');
    const novembro = [t('2026-11-10', -1000, 'Padaria', '1')];
    const { loteId } = await u.importar(novembro);
    const [padaria] = await u.doLote(loteId);
    // Renomear depois de importar não faz o mesmo arquivo entrar de novo.
    await u.como(HOJE, (e) => e.tx.update(lancamento).set({ descricao: 'Padaria do José' }).where(eq(lancamento.id, padaria!.id)));
    expect((await u.previa(novembro)).map((p) => p.situacao)).toEqual(['duplicada']);

    const dezembro = [t('2026-12-01', -25000, 'Mercado', '1')];
    expect((await u.previa(dezembro)).map((p) => [p.situacao, p.idExterno])).toEqual([['nova', null]]);
    const segundo = await u.importar(dezembro);
    expect(segundo.importadas).toBe(1);
    expect((await u.doLote(segundo.loteId)).map((l) => [l.descricao, l.idExterno])).toEqual([['Mercado', null]]);
  });

  it('reimportar não duplica a transação renomeada e corrigida na data ou no valor', async () => {
    const u = await novoUsuario('fitid-renomeado');
    const arquivo = [t('2026-12-02', -5000, 'PADARIA DO ZE', 'F-001'), t('2026-12-02', -2000, 'FARMACIA', 'F-002')];
    const [padaria, farmacia] = await u.doLote((await u.importar(arquivo)).loteId);
    await u.como(HOJE, async (e) => {
      await e.tx.update(lancamento).set({ descricao: 'Padaria', data: '2026-12-01' }).where(eq(lancamento.id, padaria!.id));
      await e.tx.update(lancamento).set({ descricao: 'Remédios', valor: -2500 }).where(eq(lancamento.id, farmacia!.id));
    });

    expect((await u.previa(arquivo)).map((p) => p.situacao)).toEqual(['duplicada', 'duplicada']);
    expect((await u.importar(arquivo)).importadas).toBe(0);
    const [conta] = await u.como(HOJE, (e) => listarContas(e));
    expect(conta?.saldo).toBe(-5000 - 2500);

    // Banco que numera o FITID por arquivo repete o número e a descrição na cobrança do mês seguinte.
    const janeiro = [t('2027-01-02', -5000, 'PADARIA DO ZE', 'F-001')];
    expect((await u.previa(janeiro)).map((p) => [p.situacao, p.idExterno])).toEqual([['nova', null]]);
    expect((await u.importar(janeiro)).importadas).toBe(1);
  });

  it('lançamento importado antes de guardar a data e o valor do arquivo segue a regra antiga do FITID', async () => {
    const u = await novoUsuario('fitid-antigo');
    const arquivo = [t('2026-12-02', -5000, 'PADARIA DO ZE', 'F-001'), t('2026-12-02', -2000, 'FARMACIA', 'F-002')];
    const { loteId } = await u.importar(arquivo);
    const [padaria, farmacia] = await u.doLote(loteId);
    await u.como(HOJE, async (e) => {
      await e.tx.update(lancamento).set({ importadoData: null, importadoValor: null }).where(eq(lancamento.loteDeImportacao, loteId));
      await e.tx.update(lancamento).set({ descricao: 'Padaria' }).where(eq(lancamento.id, padaria!.id));
      await e.tx.update(lancamento).set({ data: '2026-11-30' }).where(eq(lancamento.id, farmacia!.id));
    });

    // Renomeada na mesma data e valor, ou com a data corrigida e a mesma descrição: a mesma transação.
    expect((await u.previa(arquivo)).map((p) => p.situacao)).toEqual(['duplicada', 'duplicada']);
    const mesSeguinte = [t('2027-01-02', -5000, 'PADARIA DO ZE', 'F-001')];
    expect((await u.previa(mesSeguinte)).map((p) => [p.situacao, p.idExterno])).toEqual([['nova', null]]);
  });

  it('no cartão, calcula a fatura de cada compra e deixa créditos de fora', async () => {
    const u = await novoUsuario('cartao');
    const cartaoId = await u.como(HOJE, (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    const arquivo = [t('2026-12-02', -10000, 'Loja', 'C1'), t('2026-12-03', -2000, 'Café', 'C2'), t('2026-12-05', 50000, 'Pagamento recebido', 'C3')];

    expect((await u.previa(arquivo, cartaoId)).map((p) => p.situacao)).toEqual(['nova', 'nova', 'credito_no_cartao']);
    const { loteId, importadas } = await u.importar(arquivo, cartaoId);
    expect(importadas).toBe(2);
    expect((await u.doLote(loteId)).map((l) => [l.descricao, l.fatura])).toEqual([
      ['Loja', '2026-12-01'],
      ['Café', '2027-01-01'],
    ]);
  });

  it('confere o que volta do navegador, a conta e as categorias', async () => {
    const u = await novoUsuario('validacao');
    await expect(u.previa([])).rejects.toThrow(/não tem transações/);
    for (const ruim of [t('2026-02-30', -1, 'x'), t('2026-12-01', 0, 'x'), t('2026-12-01', 1.5, 'x'), t('2026-12-01', -1, ' x'), t('2026-12-01', -1, 'x'.repeat(121))]) {
      await expect(u.previa([ruim])).rejects.toThrow(/alterados/);
    }
    await expect(u.previa(Array.from({ length: 5_001 }, () => t('2026-12-01', -1, 'x')))).rejects.toThrow(/no máximo/);
    await expect(
      u.como(HOJE, (e) =>
        confirmarImportacao(e, {
          contaId: u.contaId,
          transacoes: [t('2026-12-01', -1, 'x')],
          categoriaDeDespesaId: u.categoriaDeReceitaId,
          categoriaDeReceitaId: u.categoriaDeReceitaId,
        }),
      ),
    ).rejects.toThrow(/categoria de despesa/);

    await u.como(HOJE, (e) => definirArquivamento(e, u.contaId, true));
    await expect(u.importar([t('2026-12-01', -1, 'x')])).rejects.toThrow(/arquivada/);
  });

  it('desfaz só o lote escolhido, levando os estornos ligados a ele', async () => {
    const u = await novoUsuario('desfazer');
    const primeiro = await u.importar([t('2026-12-01', -30000, 'Tênis', 'D1')]);
    const segundo = await u.importar([t('2026-12-02', -1000, 'Café', 'D2')]);
    const [tenis] = await u.doLote(primeiro.loteId);
    await u.como(HOJE, (e) => estornarLancamento(e, tenis!.id, { valor: 10000, data: '2026-12-02', fatura: null }));

    expect(await u.como(HOJE, (e) => desfazerImportacao(e, primeiro.loteId))).toBe(1);
    const restantes = await u.como(HOJE, (e) => e.tx.select().from(lancamento).where(eq(lancamento.contaId, u.contaId)));
    expect(restantes.map((l) => l.descricao)).toEqual(['Café']);
    expect(restantes[0]?.loteDeImportacao).toBe(segundo.loteId);
    await expect(u.como(HOJE, (e) => desfazerImportacao(e, primeiro.loteId))).rejects.toThrow(/Não encontramos/);
  });

  it('isola usuários: ninguém importa na conta alheia, desfaz lote alheio nem vê duplicadas de outro', async () => {
    const ana = await novoUsuario('ana');
    const bia = await novoUsuario('bia');
    const { loteId } = await ana.importar([t('2026-12-01', -4550, 'Mercado', 'X1')]);

    await expect(bia.previa([t('2026-12-01', -1, 'x')], ana.contaId)).rejects.toThrow(/Não encontramos/);
    await expect(bia.importar([t('2026-12-01', -1, 'x')], ana.contaId)).rejects.toThrow(/Não encontramos/);
    await expect(bia.como(HOJE, (e) => desfazerImportacao(e, loteId))).rejects.toThrow(/Não encontramos/);
    expect(await ana.doLote(loteId)).toHaveLength(1);

    expect((await bia.previa([t('2026-12-01', -4550, 'Mercado', 'X1')])).map((p) => p.situacao)).toEqual(['nova']);
    expect((await bia.importar([t('2026-12-01', -4550, 'Mercado', 'X1')])).importadas).toBe(1);
  });
});

describe('bytes medidos antes das leituras pesadas', () => {
  it('a conferência mede os da conta no período do arquivo e os de mesmo FITID; a exportação, a conta inteira ou os do período', async () => {
    const u = await novoUsuario('contagem-de-leituras');
    const outra = await u.como(HOJE, (e) => criarConta(e, { nome: 'Poupança', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
    await u.importar([t('2026-10-01', -100, 'Outubro', 'C1'), t('2026-11-10', -200, 'Novembro'), t('2026-11-20', -300, 'Fim de novembro')]);
    await u.importar([t('2026-11-15', -400, 'Na outra conta')], outra);
    const conferencia = (transacoes: TransacaoImportada[], contaId = u.contaId) =>
      u.como(HOJE, (e) => bytesDaConferencia(e, { contaId, transacoes }));
    const exportacao = (periodo?: { de: string; ate: string }) => u.como(HOJE, (e) => bytesDaExportacao(e, periodo));
    const antesDaOutraPessoa = await exportacao();
    const outraPessoa = await novoUsuario('contagem-alheia');
    await outraPessoa.importar([t('2026-11-12', -500, 'Alheio', 'C1'), t('2026-11-13', -600, 'Alheio também')]);

    // Sem nenhuma linha, só a descrição das colunas.
    expect(await conferencia([t('2026-12-01', -1, 'a')])).toBe(1000);
    const novembro = await conferencia([t('2026-11-01', -1, 'a'), t('2026-11-30', -1, 'b')]);
    const comFitid = await conferencia([t('2026-11-01', -1, 'a'), t('2026-11-30', -1, 'b', 'C1')]);
    expect(novembro).toBeGreaterThan(1000);
    expect(comFitid).toBeGreaterThan(novembro);
    // Duas datas distantes trazem a conta inteira, e só ela: é por isso que o teto do app conta antes de ler.
    expect(await conferencia([t('1900-01-01', -1, 'a'), t('2200-12-31', -1, 'b')])).toBe(comFitid);
    await expect(conferencia([t('2026-11-01', -1, 'a')], outraPessoa.contaId)).rejects.toThrow(/Não encontramos/);

    expect(await exportacao({ de: '2026-12-01', ate: '2026-12-31' })).toBe(1000);
    expect(await exportacao({ de: '2026-11-01', ate: '2026-11-30' })).toBeGreaterThan(await exportacao({ de: '2026-10-01', ate: '2026-10-31' }));
    // O JSON lê também contas, categorias e preferências, e nada de outra pessoa.
    expect(await exportacao()).toBeGreaterThan(await exportacao({ de: '1900-01-01', ate: '2200-12-31' }));
    expect(await exportacao()).toBe(antesDaOutraPessoa);
  });

  /** Mensagens que o Postgres manda enquanto `ler` roda: o que sairia do Neon, sem TLS e TCP. */
  async function mensagensMandadas(ler: () => Promise<unknown>) {
    const espiao = vi.spyOn((banco as unknown as { $client: PGlite }).$client, 'execProtocolStream');
    try {
      await ler();
      return (await Promise.all(espiao.mock.results.map((r) => r.value as ReturnType<PGlite['execProtocolStream']>))).flat();
    } finally {
      espiao.mockRestore();
    }
  }
  const tamanho = (mensagens: { length: number }[]) => mensagens.reduce((soma, mensagem) => soma + 1 + mensagem.length, 0);
  const bytesMandados = async (ler: () => Promise<unknown>) => tamanho(await mensagensMandadas(ler));

  it('a medida cobre o que cada leitura tira do banco, com o pior lançamento que a validação aceita', async () => {
    const u = await novoUsuario('pior-lancamento');
    // Todo texto no tamanho máximo: descrição importada de 120 caracteres de 4 bytes, FITID de 255 e, pelo formulário,
    // 500 de observações e 10 etiquetas de 30, em caracteres de 3 bytes; nomes de conta e categoria de 40.
    await u.importar(Array.from({ length: 100 }, (_, i) => t('2026-11-15', -99_999_999_999 + i, '\u{20000}'.repeat(120), `${i}`.padEnd(255, '€'))));
    const etiquetas = `{${Array.from({ length: 10 }, (_, k) => `${'€'.repeat(29)}${k}`).join(',')}}`;
    await banco.execute(sql`
      update lancamento set observacoes = ${'€'.repeat(500)}, etiquetas = ${etiquetas}::text[], forma_de_pagamento = 'debito_automatico',
        parcelamento_id = gen_random_uuid(), parcela = 480, total_de_parcelas = 480
      where usuario_id = ${u.id}`);
    await banco.update(conta).set({ nome: '€'.repeat(40) }).where(eq(conta.id, u.contaId));
    await banco.update(categoria).set({ nome: '€'.repeat(40) }).where(eq(categoria.id, u.categoriaDeDespesaId));
    const ano = { de: '2026-01-01', ate: '2026-12-31' };

    const json = await u.como(HOJE, (e) => bytesMandados(() => exportarDados(e)));
    expect(await u.como(HOJE, (e) => bytesDaExportacao(e))).toBeGreaterThanOrEqual(json);
    const csv = await u.como(HOJE, (e) => bytesMandados(() => exportarLancamentosCsv(e, ano)));
    expect(await u.como(HOJE, (e) => bytesDaExportacao(e, ano))).toBeGreaterThanOrEqual(csv);
    // Cada um desses lançamentos sai com mais de 4 KB: dez vezes os 400 bytes que a conta antiga supunha.
    expect(json / 100).toBeGreaterThan(4_000);

    // A conferência lê também a conta, uma linha de tamanho fixo, como qualquer tela; o que cresce com os dados são as
    // linhas dos lançamentos, a diferença para um arquivo de um mês sem nenhum. A importação faz a mesma consulta.
    const arquivo = { contaId: u.contaId, transacoes: [t('1900-01-01', -1, 'a'), t('2200-12-31', -1, 'b')] };
    const semLancamentos = { contaId: u.contaId, transacoes: [t('2026-12-01', -1, 'a')] };
    const linhasDaPrevia = async (dados: typeof arquivo) =>
      tamanho((await u.como(HOJE, (e) => mensagensMandadas(() => prepararImportacao(e, dados)))).filter((m) => m.name === 'dataRow'));
    expect(await u.como(HOJE, (e) => bytesDaConferencia(e, semLancamentos))).toBe(1000);
    const linhas = (await linhasDaPrevia(arquivo)) - (await linhasDaPrevia(semLancamentos));
    expect(linhas).toBeGreaterThan(100 * 1_300);
    expect((await u.como(HOJE, (e) => bytesDaConferencia(e, arquivo))) - 1000).toBeGreaterThanOrEqual(linhas);
  });

  it('quem tem 5 mil lançamentos comuns exporta tudo 10 vezes no dia, o teto da pessoa, com menos de metade do teto do app', async () => {
    const u = await novoUsuario('uso-comum');
    await u.importar(Array.from({ length: 5000 }, (_, i) => t('2026-11-15', -1000 - i, `Compra no mercado ${i}`, `FIT${i}`)));
    const ano = { de: '2026-01-01', ate: '2026-12-31' };
    // A medida passa do que sai do banco por pouco: a conta não cobra a mais de quem só usa o app.
    const json = await u.como(HOJE, (e) => bytesMandados(() => exportarDados(e)));
    const medida = await u.como(HOJE, (e) => bytesDaExportacao(e));
    expect(medida).toBeGreaterThanOrEqual(json);
    expect(medida).toBeLessThan(json * 1.05);
    const csv = await u.como(HOJE, (e) => bytesMandados(() => exportarLancamentosCsv(e, ano)));
    expect(await u.como(HOJE, (e) => bytesDaExportacao(e, ano))).toBeLessThan(csv * 1.05);
    expect(10 * medida).toBeLessThan(BYTES_LIDOS_POR_DIA / 2);
  });
});

describe('exportação', () => {
  it('exporta só os dados financeiros do usuário da sessão', async () => {
    const ana = await novoUsuario('ana-exporta');
    const bia = await novoUsuario('bia-exporta');
    await ana.importar([t('2026-12-01', -4550, 'Mercado', 'E1')]);
    await bia.importar([t('2026-12-01', -999, 'Da Bia', 'E1')]);
    await ana.como(HOJE, async (e) => {
      await criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Aluguel',
        valor: 145000,
        contaId: ana.contaId,
        categoriaId: ana.categoriaDeDespesaId,
        formaDePagamento: 'boleto',
        frequencia: 'mensal',
        inicio: '2026-12-05',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      });
      await e.tx.insert(divida).values({ usuarioId: ana.id, credor: 'Banco', valorOriginal: 100000 });
      const [viagem] = await e.tx.insert(meta).values({ usuarioId: ana.id, nome: 'Viagem', valorAlvo: 500000, cor: 'jade' }).returning();
      await e.tx.insert(movimentoDeMeta).values({ usuarioId: ana.id, metaId: viagem!.id, valor: 20000, data: HOJE });
      await e.tx.insert(orcamento).values({ usuarioId: ana.id, categoriaId: ana.categoriaDeDespesaId, inicio: '2026-12-01', valor: 50000 });
    });

    const dados = await ana.como(HOJE, (e) => exportarDados(e));
    expect(Object.keys(dados).sort()).toEqual([
      'categorias',
      'contas',
      'contasFixas',
      'dividas',
      'lancamentos',
      'metas',
      'movimentosDeMetas',
      'orcamentos',
      'preferencias',
    ]);
    expect(dados.contas.map((c) => c.id)).toEqual([ana.contaId]);
    expect(dados.lancamentos.filter((l) => l.loteDeImportacao).map((l) => l.descricao)).toEqual(['Mercado']);
    expect(dados.lancamentos.filter((l) => l.recorrenciaId)).toHaveLength(12);
    for (const lista of [dados.contasFixas, dados.dividas, dados.metas, dados.movimentosDeMetas, dados.orcamentos]) {
      expect(lista).toHaveLength(1);
    }
    expect(dados.preferencias).toMatchObject({ moeda: 'BRL', fuso: 'America/Sao_Paulo' });

    const json = JSON.stringify(dados);
    for (const alheio of [bia.id, bia.contaId, bia.categoriaDeDespesaId, 'Da Bia', ana.id, 'usuarioId', '@exemplo.test']) {
      expect(json).not.toContain(alheio);
    }
  });

  it('gera o CSV dos lançamentos do período, com fórmulas neutralizadas', async () => {
    const u = await novoUsuario('csv');
    await u.importar([
      t('2026-10-31', -100, 'Antes', 'P0'),
      t('2026-11-30', -123456, '=HYPERLINK("http://x")', 'P1'),
      t('2026-12-01', 5000, 'Reembolso; "parcial"', 'P2'),
      t('2027-01-01', -100, 'Depois', 'P3'),
    ]);
    const csv = await u.como(HOJE, (e) => exportarLancamentosCsv(e, { de: '2026-11-01', ate: '2026-12-31' }));
    expect(csv).toBe(
      '﻿Data;Descrição;Valor;Tipo;Conta;Categoria;Situação;Observações\r\n' +
        `30/11/2026;"'=HYPERLINK(""http://x"")";-1234,56;Despesa;"Corrente";"Outras despesas";Pago;""\r\n` +
        '01/12/2026;"Reembolso; ""parcial""";50,00;Receita;"Corrente";"Outras receitas";Recebido;""\r\n',
    );
    await expect(u.como(HOJE, (e) => exportarLancamentosCsv(e, { de: '2026-12-31', ate: '2026-11-01' }))).rejects.toThrow(
      /período/,
    );
  });
});
