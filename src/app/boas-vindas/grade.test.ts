import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '@/servidor/banco/banco-de-teste';
import type { Banco, Escopo } from '@/servidor/banco/transacao';
import { categoriaPeloNome, editarCategoria } from '@/servidor/casos-de-uso/categorias';
import { criarConta } from '@/servidor/casos-de-uso/contas';
import { garantirDadosIniciais } from '@/servidor/casos-de-uso/novo-usuario';
import { listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { salvarGrade } from './grade';
import { CONTAS_SUGERIDAS, GRADE_DO_APP } from './sugestoes';

// A grade roda dentro da sessão; aqui a sessão é a pessoa do teste, num banco real em memória.
const sessao = vi.hoisted(() => ({ executar: undefined as unknown as <T>(operacao: (e: Escopo) => Promise<T>) => Promise<T> }));
vi.mock('@/servidor/sessao', () => ({ noEscopoDoUsuario: <T>(operacao: (e: Escopo) => Promise<T>) => sessao.executar(operacao) }));

const HOJE = '2026-12-07';
let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

async function novaPessoa() {
  const id = await criarUsuarioDeTeste(banco, 'grade');
  const como = comoUsuario(banco, id);
  sessao.executar = (operacao) => como(HOJE, operacao);
  await como(HOJE, (e) => garantirDadosIniciais(e.tx, id));
  const contaId = await como(HOJE, (e) => criarConta(e, { nome: 'Conta corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 100_000 }));
  return { como, contaId, series: () => como(HOJE, listarRecorrencias) };
}

describe('salvarGrade', () => {
  it('só as linhas com valor viram contas fixas, com a categoria da sugestão', async () => {
    const { contaId, series } = await novaPessoa();
    const salvas = await salvarGrade(
      { contaId, 'salario-valor': '3.200,00', 'salario-dia': '5', 'aluguel-valor': '1.100,00', 'aluguel-dia': '10', 'energia-valor': '', 'energia-dia': '15' },
      GRADE_DO_APP,
    );
    expect(salvas).toEqual({ preenchidas: 2, criadas: 2 });
    const lista = await series();
    expect(lista.map((s) => [s.descricao, s.tipo, s.valor, s.categoria.nome, s.formaDePagamento, s.inicio]).sort()).toEqual([
      ['Aluguel', 'despesa', 110_000, 'Moradia', 'boleto', '2026-12-10'],
      // O dia 5 já passou em 07/12: o salário deste mês já está no saldo, então começa em janeiro.
      ['Salário', 'receita', 320_000, 'Salário', 'transferencia', '2027-01-05'],
    ]);
  });

  it('"Já paga" leva a conta que ainda vai vencer para o mês seguinte; sem a caixa, ela fica neste mês', async () => {
    const { contaId, series } = await novaPessoa();
    await salvarGrade(
      { contaId, 'energia-valor': '200,00', 'energia-dia': '22', 'energia-paga': 'on', 'agua-valor': '90,00', 'agua-dia': '22' },
      CONTAS_SUGERIDAS,
    );
    expect((await series()).map((s) => [s.descricao, s.inicio]).sort()).toEqual([
      ['Energia', '2027-01-22'],
      ['Água', '2026-12-22'],
    ]);
  });

  it('valor sem dia é recusado no campo do dia daquela linha', async () => {
    const { contaId, series } = await novaPessoa();
    const envio = salvarGrade({ contaId, 'agua-valor': '90,00', 'agua-dia': '' }, CONTAS_SUGERIDAS);
    await expect(envio).rejects.toMatchObject({ issues: [{ path: ['agua-dia'], message: 'Informe o dia.' }] });
    expect(await series()).toHaveLength(0);
  });

  it('enviar de novo a mesma grade não duplica e diz que nada foi criado', async () => {
    const { contaId, series } = await novaPessoa();
    const campos = { contaId, 'internet-valor': '120,00', 'internet-dia': '20' };
    await salvarGrade(campos, CONTAS_SUGERIDAS);
    expect(await salvarGrade(campos, CONTAS_SUGERIDAS)).toEqual({ preenchidas: 1, criadas: 0 });
    expect(await series()).toHaveLength(1);
  });

  it('categoria renomeada no app: a linha é recusada com o caminho para cadastrar à mão', async () => {
    const { como, contaId, series } = await novaPessoa();
    const assinaturas = await como(HOJE, (e) => categoriaPeloNome(e, 'Assinaturas', 'despesa'));
    await como(HOJE, (e) => editarCategoria(e, assinaturas!, { nome: 'Serviços', cor: 'azul' }));
    await expect(salvarGrade({ contaId, 'streaming-valor': '39,90', 'streaming-dia': '12' }, GRADE_DO_APP)).rejects.toThrow(
      'Não encontramos a categoria Assinaturas. Cadastre Streaming em Nova conta fixa, escolhendo a categoria.',
    );
    expect(await series()).toHaveLength(0);
  });
});
