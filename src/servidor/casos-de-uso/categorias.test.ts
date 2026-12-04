import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import type { Banco } from '../banco/transacao';
import { categoriaPeloNome, categoriasEmUso, criarCategoria, excluirCategoria } from './categorias';
import { criarConta } from './contas';
import { registrarLancamento } from './lancamentos';
import { garantirDadosIniciais } from './novo-usuario';
import { criarRecorrencia } from './recorrencias';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

const HOJE = '2026-12-03';

describe('categorias em uso', () => {
  it('marca as que têm lançamento ou conta fixa, só do próprio usuário, e são justamente as que não podem ser excluídas', async () => {
    const ana = await criarUsuarioDeTeste(banco, 'ana');
    const bia = await criarUsuarioDeTeste(banco, 'bia');
    const comoAna = comoUsuario(banco, ana);
    const comoBia = comoUsuario(banco, bia);
    await comoAna(HOJE, (e) => garantirDadosIniciais(e.tx, ana));
    await comoBia(HOJE, (e) => garantirDadosIniciais(e.tx, bia));

    const contaId = await comoAna(HOJE, (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
    const [comLancamento, comSerie, livre] = await comoAna(HOJE, async (e) => [
      await criarCategoria(e, { nome: 'Pets', tipo: 'despesa', cor: 'jade' }),
      await criarCategoria(e, { nome: 'Academia', tipo: 'despesa', cor: 'azul' }),
      await criarCategoria(e, { nome: 'Presentes', tipo: 'despesa', cor: 'oliva' }),
    ]);
    await comoAna(HOJE, async (e) => {
      await registrarLancamento(e, {
        tipo: 'despesa',
        descricao: 'Ração',
        valor: 9000,
        data: HOJE,
        contaId,
        categoriaId: comLancamento!,
        efetivado: true,
        formaDePagamento: 'pix',
        parcelas: 1,
        fatura: null,
        observacoes: null,
        etiquetas: [],
      });
      await criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Mensalidade',
        valor: 12000,
        contaId,
        categoriaId: comSerie!,
        formaDePagamento: 'boleto',
        frequencia: 'mensal',
        inicio: '2027-01-05',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      });
    });

    const emUso = await comoAna(HOJE, (e) => categoriasEmUso(e));
    expect([comLancamento, comSerie, livre].map((id) => emUso.has(id!))).toEqual([true, true, false]);
    expect(await comoBia(HOJE, (e) => categoriasEmUso(e))).toEqual(new Set());

    await expect(comoAna(HOJE, (e) => excluirCategoria(e, comLancamento!))).rejects.toThrow(/Arquive/);
    await comoAna(HOJE, (e) => excluirCategoria(e, livre!));
    expect(await comoAna(HOJE, (e) => categoriaPeloNome(e, 'Presentes', 'despesa'))).toBeNull();
  });
});
