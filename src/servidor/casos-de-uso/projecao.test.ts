import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { projetarSaldo } from '@/dominio/projecao';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import type { Banco } from '../banco/transacao';
import { categoriaPeloNome } from './categorias';
import { criarCartao, criarConta } from './contas';
import { registrarLancamento, registrarTransferencia } from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';
import { dadosDaProjecao } from './projecao';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

describe('dadosDaProjecao', () => {
  it('junta saldo, pendências e faturas sem contar compra no cartão nem transferência interna', async () => {
    const id = await criarUsuarioDeTeste(banco, 'projecao');
    const como = comoUsuario(banco, id);
    await como('2026-12-03', (e) => garantirDadosIniciais(e.tx, id));
    const [moradia, compras, salario] = await Promise.all([
      como('2026-12-03', (e) => categoriaPeloNome(e, 'Moradia', 'despesa')),
      como('2026-12-03', (e) => categoriaPeloNome(e, 'Compras', 'despesa')),
      como('2026-12-03', (e) => categoriaPeloNome(e, 'Salário', 'receita')),
    ]);
    const corrente = await como('2026-12-03', (e) =>
      criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 234000 }),
    );
    const poupanca = await como('2026-12-03', (e) => criarConta(e, { nome: 'Poupança', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
    const investimento = await como('2026-12-03', (e) =>
      criarConta(e, { nome: 'Tesouro', tipo: 'investimento', cor: 'oliva', saldoInicial: 0 }),
    );
    const cartao = await como('2026-12-03', (e) =>
      criarCartao(e, { nome: 'Cartão', cor: 'violeta', limite: 500000, diaFechamento: 3, diaVencimento: 10 }),
    );

    const base = { efetivado: false, formaDePagamento: null, parcelas: 1, fatura: null, observacoes: null, etiquetas: [] };
    await como('2026-12-03', (e) =>
      registrarLancamento(e, { ...base, tipo: 'receita', descricao: 'Salário', valor: 430000, data: '2026-12-05', contaId: corrente, categoriaId: salario! }),
    );
    await como('2026-12-03', (e) =>
      registrarLancamento(e, { ...base, tipo: 'despesa', descricao: 'Aluguel', valor: 145000, data: '2026-12-05', contaId: corrente, categoriaId: moradia! }),
    );
    await como('2026-12-03', (e) =>
      registrarLancamento(e, { ...base, tipo: 'despesa', descricao: 'Água', valor: 7830, data: '2026-11-28', contaId: corrente, categoriaId: moradia! }),
    );
    // Compra de ontem no cartão: fatura de dezembro (vence dia 10).
    await como('2026-12-03', (e) =>
      registrarLancamento(e, { ...base, tipo: 'despesa', descricao: 'Mercado', valor: 18240, data: '2026-12-02', contaId: cartao, categoriaId: compras! }),
    );
    const transferir = (destinoId: string, valor: number) =>
      como('2026-12-03', (e) =>
        registrarTransferencia(e, { origemId: corrente, destinoId, valor, data: '2026-12-20', descricao: 'Guardar', efetivado: false, fatura: null }),
      );
    await transferir(poupanca, 30000);
    await transferir(investimento, 50000);

    const { entrada } = await como('2026-12-03', (e) => dadosDaProjecao(e, '2026-12-31'));
    expect(entrada.saldoAtual).toBe(234000);
    expect(entrada.movimentos.map((m) => [m.descricao, m.valor]).sort()).toEqual(
      [
        ['Aluguel', -145000],
        ['Fatura Cartão de dezembro', -18240],
        ['Guardar', -50000],
        ['Salário', 430000],
        ['Água', -7830],
      ].sort(),
    );

    const projecao = projetarSaldo(entrada, '2026-12-31');
    expect(projecao.passos.find((p) => p.descricao === 'Água')).toMatchObject({ emAtraso: true, data: '2026-12-03' });
    expect(projecao.saldoFinal).toBe(234000 + 430000 - 145000 - 7830 - 18240 - 50000);
  });
});
