import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import type { Banco } from '../banco/transacao';
import { eventosDoMes } from './calendario';
import { devolverCredito, pagarFatura } from './cartoes';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta } from './contas';
import { type NovoLancamento, registrarLancamento, registrarTransferencia } from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';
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
  await como('2026-11-01', (e) => garantirDadosIniciais(e.tx, id));
  const categoria = (n: string, tipo: 'receita' | 'despesa' = 'despesa') =>
    como('2026-11-01', (e) => categoriaPeloNome(e, n, tipo)).then((c) => c!);
  const lancar = (hoje: string, dados: Pick<NovoLancamento, 'descricao' | 'valor' | 'data' | 'contaId' | 'categoriaId'> & Partial<NovoLancamento>) =>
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
  const transferir = (origemId: string, destinoId: string, valor: number, data: string, descricao: string) =>
    como(data, (e) => registrarTransferencia(e, { origemId, destinoId, valor, data, descricao, efetivado: true, fatura: null }));
  return { id, como, categoria, lancar, transferir };
}

/**
 * Dezembro com salário, aluguel fixo pendente, 2ª parcela de um carnê, três transferências,
 * pagamento parcial da fatura e compras no cartão. Cartão fecha dia 3 e vence dia 10.
 */
async function cenario() {
  const u = await novoUsuario('calendario');
  const conta = (nome: string, tipo: 'corrente' | 'poupanca' | 'investimento', saldoInicial: number) =>
    u.como('2026-11-01', (e) => criarConta(e, { nome, tipo, cor: 'azul', saldoInicial }));
  const corrente = await conta('Corrente', 'corrente', 500000);
  const poupanca = await conta('Poupança', 'poupanca', 0);
  const reserva = await conta('Reserva', 'investimento', 0);
  const cartaoId = await u.como('2026-11-01', (e) =>
    criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
  );
  const compras = await u.categoria('Compras');

  await u.lancar('2026-12-05', {
    tipo: 'receita',
    descricao: 'Salário',
    valor: 500000,
    data: '2026-12-05',
    contaId: corrente,
    categoriaId: await u.categoria('Salário', 'receita'),
  });
  const aluguelId = await u.como('2026-12-01', async (e) =>
    criarRecorrencia(e, {
      tipo: 'despesa',
      descricao: 'Aluguel',
      valor: 150000,
      contaId: corrente,
      categoriaId: await categoriaPeloNome(e, 'Moradia', 'despesa').then((c) => c!),
      formaDePagamento: 'boleto',
      frequencia: 'mensal',
      inicio: '2026-12-08',
      fim: null,
      observacoes: null,
      primeiraJaEfetivada: false,
    }),
  );
  // Carnê em conta: a 1ª parcela paga em 15/11, as outras pendentes.
  await u.lancar('2026-11-15', { descricao: 'Sofá', valor: 90000, data: '2026-11-15', contaId: corrente, categoriaId: compras, parcelas: 3 });

  // Fatura de dezembro: 1ª parcela do notebook (300,00) e fone (120,00).
  await u.lancar('2026-11-20', { descricao: 'Notebook', valor: 90000, data: '2026-11-20', contaId: cartaoId, categoriaId: compras, parcelas: 3 });
  await u.lancar('2026-11-25', { descricao: 'Fone', valor: 12000, data: '2026-11-25', contaId: cartaoId, categoriaId: compras });
  await u.como('2026-12-08', (e) => pagarFatura(e, { cartaoId, fatura: '2026-12-01', contaId: corrente, valor: 20000, data: '2026-12-08' }));
  // Compra de dezembro no cartão: vai para a fatura de janeiro e não vira evento.
  await u.lancar('2026-12-12', { descricao: 'Cinema', valor: 5000, data: '2026-12-12', contaId: cartaoId, categoriaId: await u.categoria('Lazer') });
  // Rendimento no investimento não passa pelas contas do dia a dia.
  await u.lancar('2026-12-31', {
    tipo: 'receita',
    descricao: 'Rendimento',
    valor: 1000,
    data: '2026-12-31',
    contaId: reserva,
    categoriaId: await u.categoria('Rendimentos', 'receita'),
  });

  await u.transferir(corrente, poupanca, 10000, '2026-12-12', 'Guardar');
  await u.transferir(corrente, reserva, 50000, '2026-12-20', 'Aporte');
  await u.transferir(reserva, corrente, 20000, '2026-12-22', 'Resgate');
  return { ...u, corrente, cartaoId, aluguelId };
}

describe('calendário do mês', () => {
  it('mostra o que mexe nas contas do dia a dia; compras no cartão só pelo vencimento da fatura', async () => {
    const { como, cartaoId, aluguelId } = await cenario();
    const eventos = await como('2026-12-15', (e) => eventosDoMes(e, '2026-12'));

    expect(eventos.map((e) => [e.data, e.tipo, e.descricao, e.valor, e.efetivado])).toEqual([
      ['2026-12-05', 'receita', 'Salário', 500000, true],
      ['2026-12-08', 'transferencia', 'Pagamento da fatura de dezembro', -20000, true],
      ['2026-12-08', 'despesa', 'Aluguel', -150000, false],
      ['2026-12-10', 'fatura', 'Fatura Cartão de dezembro', -(30000 + 12000 - 20000), false],
      ['2026-12-12', 'transferencia', 'Guardar', -10000, true],
      ['2026-12-15', 'despesa', 'Sofá', -30000, false],
      ['2026-12-20', 'transferencia', 'Aporte', -50000, true],
      ['2026-12-22', 'transferencia', 'Resgate', 20000, true],
    ]);

    const evento = (descricao: string) => eventos.find((e) => e.descricao === descricao)!;
    expect(evento('Aluguel')).toMatchObject({ recorrenciaId: aluguelId, cor: 'terracota', parcela: null });
    expect(evento('Sofá')).toMatchObject({ recorrenciaId: null, parcela: 2, totalDeParcelas: 3, cor: 'oliva' });
    expect(evento('Fatura Cartão de dezembro')).toMatchObject({
      lancamentoId: null,
      cartaoId,
      fatura: '2026-12-01',
      compras: 2,
      cor: 'violeta',
    });
    expect(evento('Guardar')).toMatchObject({ cor: null, cartaoId: null, compras: null, interna: true });
    expect(evento('Aporte')).toMatchObject({ interna: false });
    expect(evento('Resgate')).toMatchObject({ interna: false });
    expect(evento('Pagamento da fatura de dezembro')).toMatchObject({ interna: false });
    expect(eventos.every((e) => e.tipo === 'fatura' || e.lancamentoId)).toBe(true);
  });

  it('fatura quitada continua no vencimento, sem valor em aberto', async () => {
    const { como, cartaoId, corrente } = await cenario();
    await como('2026-12-09', (e) => pagarFatura(e, { cartaoId, fatura: '2026-12-01', contaId: corrente, valor: 22000, data: '2026-12-09' }));
    const eventos = await como('2026-12-15', (e) => eventosDoMes(e, '2026-12'));
    expect(eventos.find((e) => e.tipo === 'fatura')).toMatchObject({ data: '2026-12-10', valor: 0, efetivado: true });
    expect(eventos.filter((e) => e.descricao === 'Pagamento da fatura de dezembro').map((e) => e.valor)).toEqual([-20000, -22000]);
  });

  it('transferência que não passa pelas contas do dia a dia não aparece', async () => {
    const { como, cartaoId } = await cenario();
    const investimento = (nome: string) => como('2026-11-01', (e) => criarConta(e, { nome, tipo: 'investimento', cor: 'oliva', saldoInicial: 1000000 }));
    const cdb = await investimento('CDB');
    const tesouro = await investimento('Tesouro');
    await como('2026-12-05', (e) =>
      registrarTransferencia(e, { origemId: cdb, destinoId: tesouro, valor: 500000, data: '2026-12-05', descricao: 'Realocar', efetivado: true, fatura: null }),
    );
    await como('2026-12-09', (e) => pagarFatura(e, { cartaoId, fatura: '2026-12-01', contaId: tesouro, valor: 2000, data: '2026-12-09' }));

    const eventos = await como('2026-12-15', (e) => eventosDoMes(e, '2026-12'));
    expect(eventos.find((e) => e.descricao === 'Realocar')).toBeUndefined();
    // Só o pagamento feito pela corrente; o que saiu do Tesouro abate a fatura, que segue no vencimento.
    expect(eventos.filter((e) => e.descricao === 'Pagamento da fatura de dezembro').map((e) => e.valor)).toEqual([-20000]);
    expect(eventos.find((e) => e.tipo === 'fatura')).toMatchObject({ valor: -(30000 + 12000 - 20000 - 2000) });
  });

  it('fatura sem compras que ficou devida depois de uma devolução de crédito aparece no vencimento', async () => {
    const u = await novoUsuario('devolucao');
    const compras = await u.categoria('Compras');
    const corrente = await u.como('2026-11-01', (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 100000 }));
    const cartaoId = await u.como('2026-11-01', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );
    await u.lancar('2026-12-05', { descricao: 'Mercado', valor: 10000, data: '2026-11-20', contaId: cartaoId, categoriaId: compras });
    await u.como('2026-12-05', (e) => pagarFatura(e, { cartaoId, fatura: '2026-12-01', contaId: corrente, valor: 15000, data: '2026-12-05' }));
    // A devolução entra na fatura de janeiro, a atual; uma compra esquecida de novembro, lançada depois, tira R$ 30,00 do crédito.
    await u.como('2026-12-05', (e) => devolverCredito(e, { cartaoId, contaId: corrente, valor: 5000, data: '2026-12-05' }));
    await u.lancar('2026-12-05', { descricao: 'Esquecida', valor: 3000, data: '2026-11-25', contaId: cartaoId, categoriaId: compras });

    const eventos = await u.como('2026-12-20', (e) => eventosDoMes(e, '2027-01'));
    expect(eventos.find((e) => e.tipo === 'fatura')).toMatchObject({ data: '2027-01-10', valor: -3000, efetivado: false });
  });

  it('mês sem nada e lançamentos de outro usuário não aparecem', async () => {
    const { como } = await cenario();
    expect(await como('2026-12-15', (e) => eventosDoMes(e, '2026-10'))).toEqual([]);

    const outro = await novoUsuario('outro');
    expect(await outro.como('2026-12-15', (e) => eventosDoMes(e, '2026-12'))).toEqual([]);
  });
});
