import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Movimento } from '@/dominio/projecao';
import { type CartaoSimulado, type RecorrenciaSimulada, simular } from '@/dominio/simulacao';
import { type DadosDoSimulador, montarHipotese, type Rascunho, recebimentosPrevistos } from './hipoteses';
import { FormularioDaHipotese, Resultado } from './simulador';

const hoje = '2026-12-03';
const ate = '2027-02-28';
const cartao: CartaoSimulado = { id: 'c1', nome: 'Nubank', ciclo: { diaFechamento: 3, diaVencimento: 10 } };
const recorrencias: RecorrenciaSimulada[] = [
  { id: 'r1', descricao: 'Streaming', valor: 5590, tipo: 'despesa', inicio: '2026-01-15', frequencia: 'mensal', cartao },
];
const movimentos: Movimento[] = [
  { id: 'salario', data: '2026-12-05', descricao: 'Salário', valor: 300000, tipo: 'receita', certeza: 'previsto' },
  { id: 'aluguel', data: '2026-12-06', descricao: 'Aluguel', valor: -350000, tipo: 'despesa', certeza: 'previsto' },
];
const dados: DadosDoSimulador = { hoje, ate, cartoes: [cartao], recorrencias, recebimentos: recebimentosPrevistos(movimentos) };
const rascunhos: Rascunho[] = [
  { chave: 1, tipo: 'gasto', valor: 60000, data: hoje, descricao: '' },
  { chave: 2, tipo: 'compra-parcelada', valor: 100000, parcelas: 3, cartaoId: 'c1', data: hoje, descricao: '' },
  { chave: 3, tipo: 'cancelar-recorrencia', recorrenciaId: 'r1', aPartirDe: hoje },
  { chave: 4, tipo: 'adiar', movimentoId: 'salario', novaData: '2026-12-20' },
];
const VALOR_NA_TELA = /R\$\s?\d/;

function formulario(r: Rascunho, oculto: boolean): string {
  const props = { r, posicao: 1, montagem: montarHipotese(r, dados), dados, faturas: [], oculto, focar: false, voltar: '/projecao' };
  return renderToStaticMarkup(createElement(FormularioDaHipotese, { ...props, aoMudar: () => {}, aoRemover: () => {} }));
}

describe('modo de valores ocultos no simulador', () => {
  it.each(rascunhos.map((r) => [r.tipo, r] as const))('%s: mostra valores só quando não estão ocultos', (tipo, r) => {
    if (tipo !== 'gasto') expect(formulario(r, false)).toMatch(VALOR_NA_TELA);
    expect(formulario(r, true)).not.toMatch(VALOR_NA_TELA);
  });

  it('resultado e gráfico também escondem os valores', () => {
    const hipoteses = rascunhos.flatMap((r) => {
      const m = montarHipotese(r, dados);
      return m.ok ? [m.hipotese] : [];
    });
    const resultado = simular({ hoje, saldoAtual: 100000, movimentos }, hipoteses, ate);
    expect(renderToStaticMarkup(createElement(Resultado, { resultado, oculto: false }))).toMatch(VALOR_NA_TELA);
    expect(renderToStaticMarkup(createElement(Resultado, { resultado, oculto: true }))).not.toMatch(VALOR_NA_TELA);
  });
});
