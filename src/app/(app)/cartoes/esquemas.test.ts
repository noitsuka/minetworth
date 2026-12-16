import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errosPorCampo } from '@/servidor/validacao';
import { esquemaDaCompraParceladaAntiga, lerSituacaoDoCartao, linhasDaSituacao, MAXIMO_DE_PARCELADAS } from './esquemas';

const erros = (campos: Record<string, string>) => {
  try {
    lerSituacaoDoCartao(campos);
    return {};
  } catch (erro) {
    if (erro instanceof z.ZodError) return errosPorCampo(erro);
    throw erro;
  }
};

describe('situação do cartão no cadastro', () => {
  it('"Já paguei" é o padrão e não grava nada da fechada, mesmo com um valor esquecido no campo', () => {
    expect(lerSituacaoDoCartao({})).toEqual({ faltaPagarDaFechada: 0, gastosDaAtual: 0, parceladas: [] });
    expect(lerSituacaoDoCartao({ faturaFechada: 'paga', faltaPagar: '500,00' }).faltaPagarDaFechada).toBe(0);
  });

  it('"Paguei uma parte" e "Ainda não paguei" pedem o que falta', () => {
    expect(lerSituacaoDoCartao({ faturaFechada: 'parte', faltaPagar: '200,00', gastosDaAtual: '1.300,50' })).toMatchObject({
      faltaPagarDaFechada: 20000,
      gastosDaAtual: 130050,
    });
    expect(erros({ faturaFechada: 'aberta', faltaPagar: '' })).toEqual({ faltaPagar: 'Informe quanto falta pagar, como 350,00.' });
    expect(erros({ faturaFechada: 'parte', faltaPagar: '-5' })).toHaveProperty('faltaPagar');
    expect(erros({ faturaFechada: 'outra' })).toHaveProperty('faturaFechada');
  });

  it('cada compra parcelada vem da sua linha; linha em branco é ignorada, e a incompleta aponta o campo', () => {
    const campos = {
      'parcelada-0-descricao': 'Geladeira',
      'parcelada-0-valor': '250,00',
      'parcelada-0-parcela': '5',
      'parcelada-0-total': '10',
      'parcelada-3-descricao': '',
      'parcelada-3-valor': '',
      'parcelada-3-parcela': '',
      'parcelada-3-total': '',
    };
    const situacao = lerSituacaoDoCartao(campos);
    expect(situacao.parceladas).toEqual([{ descricao: 'Geladeira', valorDaParcela: 25000, parcela: 5, totalDeParcelas: 10 }]);
    expect(linhasDaSituacao(situacao)).toBe(2 + 6);

    expect(erros({ ...campos, 'parcelada-3-descricao': 'Celular' })).toEqual({
      'parcelada-3-valor': 'Informe um valor maior que zero, como 49,90.',
      'parcelada-3-parcela': 'Informe o número.',
      'parcelada-3-total': 'Informe o número.',
    });
    expect(erros({ ...campos, 'parcelada-0-parcela': '11' })).toEqual({ 'parcelada-0-parcela': 'A parcela não pode passar do total.' });
    expect(erros({ ...campos, 'parcelada-0-total': '481' })).toEqual({ 'parcelada-0-total': 'Use um número de 1 a 480.' });
  });

  it('recusa mais compras do que cabem num envio', () => {
    const muitas = Object.fromEntries(
      Array.from({ length: MAXIMO_DE_PARCELADAS + 1 }, (_, i) => [
        [`parcelada-${i}-descricao`, `Compra ${i}`],
        [`parcelada-${i}-valor`, '10,00'],
        [`parcelada-${i}-parcela`, '1'],
        [`parcelada-${i}-total`, '2'],
      ]).flat(),
    );
    expect(() => lerSituacaoDoCartao(muitas)).toThrow(/Informe até 10 compras/);
  });
});

describe('compra parcelada antiga num cartão já cadastrado', () => {
  it('usa os mesmos campos, sem prefixo', () => {
    const cartaoId = '7f1c2c43-2a1b-4c47-9a39-5b0e9d1f2a10';
    expect(esquemaDaCompraParceladaAntiga.parse({ cartaoId, descricao: 'TV', valor: '199,90', parcela: '2', total: '12' })).toEqual({
      cartaoId,
      compra: { descricao: 'TV', valorDaParcela: 19990, parcela: 2, totalDeParcelas: 12 },
    });
    const recusa = esquemaDaCompraParceladaAntiga.safeParse({ cartaoId, descricao: 'TV', valor: '199,90', parcela: '13', total: '12' });
    expect(recusa.success ? {} : errosPorCampo(recusa.error)).toEqual({ parcela: 'A parcela não pode passar do total.' });
  });
});
