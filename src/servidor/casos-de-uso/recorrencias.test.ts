import { and, between, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { lancamento } from '../banco/esquema';
import type { Banco } from '../banco/transacao';
import { categoriaPeloNome } from './categorias';
import { criarConta } from './contas';
import { garantirDadosIniciais } from './novo-usuario';
import { criarRecorrencia, type DadosDaRecorrencia, editarRecorrencia, listarRecorrencias } from './recorrencias';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

/** Salário do dia 31 cadastrado em 03/03 com "Já recebi": começa em 30/04, como nas boas-vindas. */
async function salarioDoDia31(nome: string) {
  const usuarioId = await criarUsuarioDeTeste(banco, nome);
  const como = comoUsuario(banco, usuarioId);
  await como('2027-03-03', (e) => garantirDadosIniciais(e.tx, usuarioId));
  const contaId = await como('2027-03-03', (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
  const dados: DadosDaRecorrencia = {
    tipo: 'receita',
    descricao: 'Salário',
    valor: 500000,
    contaId,
    categoriaId: (await como('2027-03-03', (e) => categoriaPeloNome(e, 'Salário', 'receita')))!,
    formaDePagamento: 'transferencia',
    frequencia: 'mensal',
    inicio: '2027-04-30',
    fim: null,
    observacoes: null,
  };
  const serieId = await como('2027-03-03', (e) => criarRecorrencia(e, { ...dados, diaPreferido: 31, primeiraJaEfetivada: false }));
  const datas = (hoje: string, de: string, ate: string) =>
    como(hoje, (e) =>
      e.tx
        .select({ data: lancamento.data })
        .from(lancamento)
        .where(and(eq(lancamento.recorrenciaId, serieId), between(lancamento.data, de, ate)))
        .orderBy(lancamento.data)
        .then((linhas) => linhas.map((l) => l.data)),
    );
  return { como, dados, serieId, datas };
}

describe('dia preferido da série', () => {
  it('salário do dia 31 que começa em 30/04 cai em 31/05, 30/06 e 31/07', async () => {
    const { como, serieId, datas } = await salarioDoDia31('dia-31');
    expect(await datas('2027-03-03', '2027-04-01', '2027-07-31')).toEqual(['2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31']);
    const [resumo] = await como('2027-05-01', (e) => listarRecorrencias(e));
    expect(resumo).toMatchObject({ id: serieId, diaPreferido: 31, proximaData: '2027-05-31' });
  });

  it('editar o valor mantém o dia 31; mudar o início passa a usar o dia da nova data', async () => {
    const { como, dados, serieId, datas } = await salarioDoDia31('editar-dia-31');
    await como('2027-03-10', (e) => editarRecorrencia(e, serieId, { ...dados, valor: 550000 }));
    expect(await datas('2027-03-10', '2027-05-01', '2027-06-30')).toEqual(['2027-05-31', '2027-06-30']);

    await como('2027-03-10', (e) => editarRecorrencia(e, serieId, { ...dados, inicio: '2027-04-20' }));
    expect(await datas('2027-03-10', '2027-04-01', '2027-06-30')).toEqual(['2027-04-20', '2027-05-20', '2027-06-20']);
  });

  it('recusa um dia que não bate com a data inicial', async () => {
    const { como, dados } = await salarioDoDia31('dia-errado');
    await expect(
      como('2027-03-03', (e) => criarRecorrencia(e, { ...dados, inicio: '2027-04-15', diaPreferido: 31, primeiraJaEfetivada: false })),
    ).rejects.toThrow(/dia/);
  });
});
