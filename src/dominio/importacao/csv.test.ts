import { describe, expect, it } from 'vitest';
import { ArquivoRecusado, TAMANHO_MAXIMO } from './arquivo';
import { lerCsv, mapearCsv } from './csv';

const utf8 = (texto: string) => new TextEncoder().encode(texto);
const windows1252 = (texto: string) => Uint8Array.from(texto, (c) => c.charCodeAt(0));

describe('lerCsv', () => {
  it('segue a RFC 4180: aspas, aspas duplicadas, separador e quebra de linha dentro de aspas', () => {
    const csv = 'Data;Descrição;Valor\r\n01/12/2026;"Padaria ""Pão; Cia""\r\nfilial 2";-10,50\r\n02/12/2026;Mercado;"-5,00"\r\n';
    expect(lerCsv(utf8(csv))).toEqual([
      ['Data', 'Descrição', 'Valor'],
      ['01/12/2026', 'Padaria "Pão; Cia"\r\nfilial 2', '-10,50'],
      ['02/12/2026', 'Mercado', '-5,00'],
    ]);
  });

  it('detecta a vírgula como separador quando ela domina a primeira linha', () => {
    expect(lerCsv(utf8('date,"title; detail",amount\n2026-12-01,"Café, pão",-10.50'))).toEqual([
      ['date', 'title; detail', 'amount'],
      ['2026-12-01', 'Café, pão', '-10.50'],
    ]);
  });

  it('descarta o BOM e lê arquivo em Windows-1252', () => {
    expect(lerCsv(utf8('﻿Data;Descrição\n'))).toEqual([['Data', 'Descrição']]);
    expect(lerCsv(windows1252('Data;Descrição\n01/12/2026;Pão de açúcar\n'))[1]).toEqual(['01/12/2026', 'Pão de açúcar']);
  });

  it('recusa arquivo grande ou com linhas demais', () => {
    expect(() => lerCsv(new Uint8Array(TAMANHO_MAXIMO + 1))).toThrow(ArquivoRecusado);
    expect(lerCsv(utf8('a;b\n'.repeat(5_001)))).toHaveLength(5_001);
    expect(() => lerCsv(utf8('a;b\n'.repeat(5_002)))).toThrow(/5\.000 linhas/);
    expect(() => lerCsv(utf8('\n'.repeat(1_000_000)))).toThrow(ArquivoRecusado);
  });
});

describe('mapearCsv', () => {
  it('lê data, descrição e valor com sinal, pulando cabeçalho e linhas vazias', () => {
    const linhas = [
      ['Data', 'Histórico', 'Valor'],
      ['01/12/2026', 'Mercado', '-1.234,56'],
      [''],
      ['2026-12-02', '  Salário   de dezembro ', '2500.00'],
      ['3/12/2026 10:30', '', 'R$ 10'],
    ];
    expect(mapearCsv(linhas, { data: 0, descricao: 1, valor: 2 })).toEqual({
      transacoes: [
        { data: '2026-12-01', valor: -123456, descricao: 'Mercado', idExterno: null },
        { data: '2026-12-02', valor: 250000, descricao: 'Salário de dezembro', idExterno: null },
        { data: '2026-12-03', valor: 1000, descricao: 'Sem descrição', idExterno: null },
      ],
      erros: [],
    });
  });

  it('inverte o sinal quando o arquivo traz a compra positiva, como a fatura do cartão de alguns bancos', () => {
    const linhas = [
      ['date', 'title', 'amount'],
      ['2026-12-01', 'Mercado', '214.70'],
      ['2026-12-02', 'Pagamento recebido', '-800.00'],
    ];
    const { transacoes } = mapearCsv(linhas, { data: 0, descricao: 1, valor: 2, inverter: true });
    expect(transacoes.map((t) => t.valor)).toEqual([-21470, 80000]);
  });

  it('lê débito e crédito em colunas separadas, com ou sem sinal no débito', () => {
    const linhas = [
      ['Data', 'Descrição', 'Débito', 'Crédito'],
      ['01/12/2026', 'Mercado', '45,50', ''],
      ['01/12/2026', 'Estorno', '', '10,00'],
      ['01/12/2026', 'Tarifa', '-2,00', '0,00'],
    ];
    const { transacoes, erros } = mapearCsv(linhas, { data: 0, descricao: 1, debito: 2, credito: 3 });
    expect(erros).toEqual([]);
    expect(transacoes.map((t) => t.valor)).toEqual([-4550, 1000, -200]);
  });

  it('aponta a linha de cada erro e segue com as demais', () => {
    const linhas = [
      ['Data', 'Descrição', 'Valor'],
      ['31/02/2026', 'Data impossível', '-1,00'],
      ['01/12/2026', 'Sem valor', ''],
      ['01/12/2026', 'Zerado', '0,00'],
      ['01/12/2026', 'Texto', 'abc'],
      ['01/12/2026', 'Certa', '-1,00'],
      ['01/12/2026'],
    ];
    const { transacoes, erros } = mapearCsv(linhas, { data: 0, descricao: 1, valor: 2 });
    expect(transacoes.map((t) => t.descricao)).toEqual(['Certa']);
    expect(erros).toEqual([
      { posicao: 2, mensagem: 'Data ilegível. Use dd/mm/aaaa ou aaaa-mm-dd.' },
      { posicao: 3, mensagem: 'Valor ilegível.' },
      { posicao: 4, mensagem: 'Valor zerado.' },
      { posicao: 5, mensagem: 'Valor ilegível.' },
      { posicao: 7, mensagem: 'Valor ilegível.' },
    ]);
  });

  it('sem cabeçalho, a primeira linha já é transação', () => {
    const { transacoes } = mapearCsv([['01/12/2026', 'Mercado', '-5,00']], { data: 0, descricao: 1, valor: 2 });
    expect(transacoes).toHaveLength(1);
  });
});
