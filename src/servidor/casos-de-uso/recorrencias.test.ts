import { and, between, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoDeTeste, criarUsuarioDeTeste } from '../banco/banco-de-teste';
import { lancamento } from '../banco/esquema';
import type { Banco } from '../banco/transacao';
import { categoriaPeloNome } from './categorias';
import { criarConta } from './contas';
import { garantirDadosIniciais } from './novo-usuario';
import { LISTA_DE_FREQUENCIAS } from '@/dominio/recorrencia';
import { criarRecorrencia, type DadosDaRecorrencia, editarRecorrencia, listarRecorrencias, ocorrenciasNoHorizonte } from './recorrencias';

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

describe('próximas datas', () => {
  it('seguem as ocorrências pendentes, movidas ou puladas, e só depois delas a regra', async () => {
    const hoje = '2026-12-03';
    const usuarioId = await criarUsuarioDeTeste(banco, 'proximas-datas');
    const como = comoUsuario(banco, usuarioId);
    await como(hoje, (e) => garantirDadosIniciais(e.tx, usuarioId));
    const contaId = await como(hoje, (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
    const categoriaId = (await como(hoje, (e) => categoriaPeloNome(e, 'Moradia', 'despesa')))!;
    const criar = (descricao: string, frequencia: DadosDaRecorrencia['frequencia'], inicio: string) =>
      como(hoje, (e) =>
        criarRecorrencia(e, {
          tipo: 'despesa',
          descricao,
          valor: 100000,
          contaId,
          categoriaId,
          formaDePagamento: 'boleto',
          frequencia,
          inicio,
          fim: null,
          observacoes: null,
          primeiraJaEfetivada: false,
        }),
      );
    const aluguel = await criar('Aluguel', 'mensal', '2026-12-10');
    const ipva = await criar('IPVA', 'anual', '2027-01-20');
    const seguro = await criar('Seguro', 'anual', '2027-03-20');
    const ocorrencia = (serieId: string, dataPrevista: string) => and(eq(lancamento.recorrenciaId, serieId), eq(lancamento.dataPrevista, dataPrevista));

    // Aluguel de dezembro movido para o dia 8 e o de janeiro pulado; IPVA de 2027 pulado; seguro de 2027 movido para o dia 15.
    await como(hoje, async (e) => {
      await e.tx.update(lancamento).set({ data: '2026-12-08' }).where(ocorrencia(aluguel, '2026-12-10'));
      await e.tx.delete(lancamento).where(ocorrencia(aluguel, '2027-01-10'));
      await e.tx.delete(lancamento).where(ocorrencia(ipva, '2027-01-20'));
      await e.tx.update(lancamento).set({ data: '2027-03-15' }).where(ocorrencia(seguro, '2027-03-20'));
    });

    const series = await como(hoje, (e) => listarRecorrencias(e));
    const proximas = (id: string) => series.find((s) => s.id === id);
    expect(proximas(aluguel)).toMatchObject({ proximaData: '2026-12-08', proximasDatas: ['2026-12-08', '2027-02-10', '2027-03-10'] });
    expect(proximas(ipva)).toMatchObject({ proximaData: '2028-01-20', proximasDatas: ['2028-01-20', '2029-01-20', '2030-01-20'] });
    expect(proximas(seguro)).toMatchObject({ proximaData: '2027-03-15', proximasDatas: ['2027-03-15', '2028-03-20', '2029-03-20'] });
  });
});

describe('teto de linhas de uma série nova', () => {
  // Pior caso: começa no dia 1º e é criada no dia 31, com um fevereiro de 29 dias até o horizonte (396 dias).
  it.each(LISTA_DE_FREQUENCIAS)('%s: ocorrenciasNoHorizonte é o que criarRecorrencia grava no pior caso', async (frequencia) => {
    const usuarioId = await criarUsuarioDeTeste(banco, `teto-${frequencia}`);
    const como = comoUsuario(banco, usuarioId);
    const hoje = '2027-12-31';
    await como(hoje, (e) => garantirDadosIniciais(e.tx, usuarioId));
    const contaId = await como(hoje, (e) => criarConta(e, { nome: 'Corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
    const categoriaId = (await como(hoje, (e) => categoriaPeloNome(e, 'Lazer', 'despesa')))!;
    const serieId = await como(hoje, (e) =>
      criarRecorrencia(e, {
        tipo: 'despesa',
        descricao: 'Teto',
        valor: 1000,
        contaId,
        categoriaId,
        formaDePagamento: 'boleto',
        frequencia,
        inicio: '2027-12-01',
        fim: null,
        observacoes: null,
        primeiraJaEfetivada: false,
      }),
    );
    const linhas = await como(hoje, (e) => e.tx.select({ id: lancamento.id }).from(lancamento).where(eq(lancamento.recorrenciaId, serieId)));
    expect(linhas).toHaveLength(ocorrenciasNoHorizonte(frequencia));
  });
});
