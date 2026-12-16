import { describe, expect, it } from 'vitest';
import { errosPorCampo } from '@/servidor/validacao';
import { esquemaDaDivida, esquemaDaMeta } from './esquemas';

const contaId = '7f1c2c43-2a1b-4c47-9a39-5b0e9d1f2a10';
const parcelada = {
  forma: 'parcelas',
  credor: 'Loja',
  totalDeParcelas: '12',
  parcelasPagas: '4',
  valorDaParcela: '500,00',
  proximoVencimento: '2026-12-10',
  contaId,
  valorOriginal: '',
};

const erros = (resultado: { success: boolean; error?: Parameters<typeof errosPorCampo>[0] }) =>
  resultado.error ? errosPorCampo(resultado.error) : {};

describe('formulário de dívida', () => {
  it('as parcelas pagas antes do cadastro viram total pago, e só as que faltam viram cronograma', () => {
    expect(esquemaDaDivida.parse(parcelada)).toEqual({
      credor: 'Loja',
      descricao: null,
      encargos: null,
      valorOriginal: 600000,
      pagoAntesDoCadastro: 200000,
      cronograma: { quantidade: 8, valorDaParcela: 50000, primeiroVencimento: '2026-12-10', contaId },
    });
    expect(esquemaDaDivida.parse({ ...parcelada, parcelasPagas: '', valorOriginal: '5.000' })).toMatchObject({
      valorOriginal: 500000,
      pagoAntesDoCadastro: 0,
      cronograma: { quantidade: 12 },
    });
  });

  it('sem parcelas, guarda o valor e o que já foi pago; recusa o que já estaria quitado', () => {
    expect(esquemaDaDivida.parse({ forma: 'sem-parcelas', credor: 'Tio João', valorOriginal: '3.000,00', pagoAntes: '500' })).toEqual({
      credor: 'Tio João',
      descricao: null,
      encargos: null,
      valorOriginal: 300000,
      pagoAntesDoCadastro: 50000,
    });
    expect(erros(esquemaDaDivida.safeParse({ ...parcelada, parcelasPagas: '12' }))).toHaveProperty('parcelasPagas');
    expect(erros(esquemaDaDivida.safeParse({ forma: 'sem-parcelas', credor: 'X', valorOriginal: '100', pagoAntes: '100' }))).toHaveProperty('pagoAntes');
  });
});

describe('formulário de meta', () => {
  it('data-alvo é opcional, mas não pode ficar no passado', () => {
    const meta = { nome: 'Viagem', valorAlvo: '4.000,00', cor: 'ciano' };
    expect(esquemaDaMeta('2026-12-03').parse({ ...meta, dataAlvo: '' })).toMatchObject({ dataAlvo: undefined, valorAlvo: 400000 });
    expect(erros(esquemaDaMeta('2026-12-03').safeParse({ ...meta, dataAlvo: '2026-12-02' }))).toHaveProperty('dataAlvo');
    // O já guardado é opcional; preenchido, precisa ser um valor.
    expect(esquemaDaMeta('2026-12-03').parse({ ...meta, jaGuardado: '' })).toMatchObject({ jaGuardado: undefined });
    expect(esquemaDaMeta('2026-12-03').parse({ ...meta, jaGuardado: '1.500,00' })).toMatchObject({ jaGuardado: 150000 });
    expect(erros(esquemaDaMeta('2026-12-03').safeParse({ ...meta, jaGuardado: 'abc' }))).toHaveProperty('jaGuardado');
  });
});
