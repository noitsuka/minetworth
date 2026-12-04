import { describe, expect, it } from 'vitest';
import { type LancamentoParaExportar, gerarCsvDeLancamentos } from './exportacao';

const base: LancamentoParaExportar = {
  data: '2026-12-03',
  descricao: 'Mercado',
  valor: -123456,
  tipo: 'despesa',
  conta: 'Corrente',
  categoria: 'Mercado',
  efetivado: true,
  fatura: null,
  observacoes: null,
};

const segundaLinha = (l: Partial<LancamentoParaExportar>) => gerarCsvDeLancamentos([{ ...base, ...l }]).split('\r\n')[1];

describe('gerarCsvDeLancamentos', () => {
  it('gera CSV para o Excel: BOM, ponto e vírgula, data dd/mm/aaaa e vírgula decimal sem milhar', () => {
    const csv = gerarCsvDeLancamentos([
      base,
      { ...base, descricao: 'Salário', valor: 250000, tipo: 'receita', categoria: 'Salário', efetivado: false, observacoes: 'Dezembro' },
    ]);
    expect(csv).toBe(
      '﻿Data;Descrição;Valor;Tipo;Conta;Categoria;Situação;Observações\r\n' +
        '03/12/2026;"Mercado";-1234,56;Despesa;"Corrente";"Mercado";Pago;""\r\n' +
        '03/12/2026;"Salário";2500,00;Receita;"Corrente";"Salário";A receber;"Dezembro"\r\n',
    );
  });

  it.each(['=1+1', '+55 11 99999-0000', '-2+3', '@SUM(A1:A9)', '\tx', '\rx', '\nx', '＝1+1'])(
    'neutraliza fórmula no texto "%s"',
    (descricao) => {
      expect(segundaLinha({ descricao })).toBe(`03/12/2026;"'${descricao}";-1234,56;Despesa;"Corrente";"Mercado";Pago;""`);
    },
  );

  it('compra no cartão mostra a fatura em que entrou, e não pago ou a pagar', () => {
    expect(segundaLinha({ conta: 'Cartão', fatura: '2026-12-01' })).toBe(
      '03/12/2026;"Mercado";-1234,56;Despesa;"Cartão";"Mercado";Fatura de dezembro de 2026;""',
    );
  });

  it('escapa aspas e separadores e protege todos os campos de texto, mas não o valor', () => {
    expect(segundaLinha({ descricao: 'Padaria "Pão; Cia"', valor: -5, conta: '=Conta', categoria: null, observacoes: '@nota' })).toBe(
      `03/12/2026;"Padaria ""Pão; Cia""";-0,05;Despesa;"'=Conta";"";Pago;"'@nota"`,
    );
  });
});
