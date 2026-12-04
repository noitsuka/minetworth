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
    expect(painel.despesas.pagas).toBe(20000);
    expect(painel.gastoNoMesmoPontoDoMesAnterior).toBe(20000);
    expect(painel.categorias.reduce((total, c) => total + c.total, 0)).toBe(20000);

    const passado = await como('2026-12-03', (e) => obterPainel(e, '2026-11'));
    expect(passado.despesas.pagas).toBe(50000);
  });

  it('"a pagar" fica com as contas pendentes, sem compras e cobranças no cartão', async () => {
    const { como, mercado, contaId } = await novoUsuario('a-pagar');
    const cartaoId = await como('2026-12-01', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await como('2026-12-03', async (e) => {
      await despesa(e, { contaId, categoriaId: mercado, valor: 10000, data: '2026-12-20', efetivado: false });
      await despesa(e, { contaId: cartaoId, categoriaId: mercado, valor: 5500, data: '2026-12-15' });
    });

    const painel = await como('2026-12-03', (e) => obterPainel(e, '2026-12'));
    expect(painel.despesas.pendentes).toBe(10000);
  });
});

describe('vence em breve', () => {
  it('no fim do mês, enxerga os próximos 10 dias do mês seguinte sem mudar o livre para gastar', async () => {
    const { como, mercado, contaId } = await novoUsuario('virada');
    await como('2026-12-28', async (e) => {
      await despesa(e, { contaId, categoriaId: mercado, valor: 150000, data: '2027-01-05', efetivado: false });
      await despesa(e, { contaId, categoriaId: mercado, valor: 9000, data: '2027-01-15', efetivado: false });
    });

    const painel = await como('2026-12-28', (e) => obterPainel(e, '2026-12'));
    expect(painel.proximos?.map((p) => [p.data, p.valor])).toEqual([['2027-01-05', -150000]]);
    expect(painel.livreParaGastar).toBe(500000);

    expect((await como('2026-12-28', (e) => obterPainel(e, '2026-11'))).proximos).toBeNull();
  });
});
