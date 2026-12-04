import { describe, expect, it } from 'vitest';
import type { Movimento } from '@/dominio/projecao';
import { type CartaoSimulado, type RecorrenciaSimulada, simular } from '@/dominio/simulacao';
import {
  type DadosDoSimulador,
  dataCurta,
  linkParaRegistrar,
  montarHipotese,
  novoRascunho,
  type Rascunho,
  recebimentosPrevistos,
  resumoDoResultado,
  textoDasIncompletas,
  textoDasParcelas,
} from './hipoteses';

const hoje = '2026-12-03';
const ate = '2027-02-28';
const cartao: CartaoSimulado = { id: 'c1', nome: 'Cartão', ciclo: { diaFechamento: 3, diaVencimento: 10 } };
const streaming: RecorrenciaSimulada = { id: 'r1', descricao: 'Streaming', valor: 5590, tipo: 'despesa', inicio: '2026-01-15', frequencia: 'mensal' };
const movimentos: Movimento[] = [
  { id: 'salario', data: '2026-12-05', descricao: 'Salário', valor: 300000, tipo: 'receita', certeza: 'previsto' },
  { id: 'reembolso', data: '2026-11-28', descricao: 'Reembolso', valor: 20000, tipo: 'receita', certeza: 'previsto' },
  { id: 'aluguel', data: '2026-12-06', descricao: 'Aluguel', valor: -150000, tipo: 'despesa', certeza: 'previsto' },
  { id: 'agendado', data: '2026-12-20', descricao: 'Já recebido', valor: 1000, tipo: 'receita', certeza: 'confirmado' },
];
const dados: DadosDoSimulador = { hoje, ate, cartoes: [cartao], recorrencias: [streaming], recebimentos: recebimentosPrevistos(movimentos) };
const espacos = (texto: string) => texto.replace(/\s/g, ' ');

describe('recebimentosPrevistos', () => {
  it('só entradas ainda previstas, em ordem de data', () => {
    expect(dados.recebimentos.map((m) => m.id)).toEqual(['reembolso', 'salario']);
  });
});

describe('novoRascunho', () => {
  it('começa hoje, no primeiro cartão, na primeira série e no primeiro recebimento', () => {
    expect(novoRascunho('gasto', dados, 1)).toEqual({ chave: 1, tipo: 'gasto', valor: null, data: hoje, descricao: '' });
    expect(novoRascunho('compra-parcelada', dados, 2)).toMatchObject({ cartaoId: 'c1', parcelas: 3, data: hoje });
    expect(novoRascunho('cancelar-recorrencia', dados, 3)).toMatchObject({ recorrenciaId: 'r1', aPartirDe: hoje });
    // O reembolso já está atrasado, então a sugestão conta a partir de hoje.
    expect(novoRascunho('adiar', dados, 4)).toMatchObject({ movimentoId: 'reembolso', novaData: '2026-12-10' });
  });
});

describe('montarHipotese', () => {
  it('sem valor a hipótese não entra, e o motivo aponta o campo', () => {
    expect(montarHipotese(novoRascunho('gasto', dados, 1), dados)).toEqual({ ok: false, campo: 'valor', mensagem: 'Informe o valor.' });
    expect(montarHipotese({ chave: 1, tipo: 'receita', valor: 0, data: hoje, descricao: '' }, dados)).toMatchObject({ ok: false, campo: 'valor' });
  });

  it('gasto e receita precisam de uma data entre hoje e o fim do período', () => {
    const gasto = { chave: 1, tipo: 'gasto', valor: 5000, data: hoje, descricao: '' } satisfies Rascunho;
    for (const data of ['2026-12-02', '2027-03-01', '2027-02-31']) {
      expect(montarHipotese({ ...gasto, data }, dados)).toEqual({ ok: false, campo: 'data', mensagem: 'Escolha uma data entre hoje e 28 de fev de 2027.' });
    }
    expect(montarHipotese({ ...gasto, descricao: '  Celular ' }, dados)).toEqual({
      ok: true,
      hipotese: { tipo: 'gasto', descricao: 'Celular', valor: 5000, data: hoje },
    });
    expect(montarHipotese(gasto, dados)).toMatchObject({ ok: true, hipotese: { descricao: 'Gasto' } });
  });

  it('compra parcelada exige cartão, data no período e ao menos um centavo por parcela', () => {
    const compra = { chave: 2, tipo: 'compra-parcelada', valor: 360000, parcelas: 6, cartaoId: 'c1', data: hoje, descricao: 'Notebook' } satisfies Rascunho;
    expect(montarHipotese(compra, dados)).toEqual({
      ok: true,
      hipotese: { tipo: 'compra-parcelada', descricao: 'Notebook', valor: 360000, parcelas: 6, data: hoje, cartao },
    });
    expect(montarHipotese({ ...compra, valor: 5 }, dados)).toMatchObject({ ok: false, campo: 'valor' });
    expect(montarHipotese({ ...compra, parcelas: 25 }, dados)).toMatchObject({ ok: false, campo: 'parcelas' });
    expect(montarHipotese({ ...compra, cartaoId: 'outro' }, dados)).toMatchObject({ ok: false, campo: 'cartaoId' });
    expect(montarHipotese({ ...compra, data: '2026-12-02' }, dados)).toMatchObject({ ok: false, campo: 'data' });
    expect(montarHipotese({ ...compra, data: '2027-01-15' }, dados)).toMatchObject({ ok: true, hipotese: { data: '2027-01-15' } });
  });

  it('atrasar pede uma data depois da prevista, ou depois de hoje se já atrasou', () => {
    const adiar = { chave: 3, tipo: 'adiar', movimentoId: 'salario', novaData: '2026-12-05' } satisfies Rascunho;
    expect(montarHipotese(adiar, dados)).toEqual({ ok: false, campo: 'novaData', mensagem: 'Escolha uma data a partir de 6 de dez.' });
    expect(montarHipotese({ ...adiar, novaData: '2026-12-06' }, dados)).toMatchObject({ ok: true });
    expect(montarHipotese({ ...adiar, movimentoId: 'reembolso', novaData: hoje }, dados)).toMatchObject({ ok: false, campo: 'novaData' });
    expect(montarHipotese({ ...adiar, movimentoId: 'agendado', novaData: '2027-01-10' }, dados)).toMatchObject({ ok: false, campo: 'movimentoId' });
  });

  it('cancelar conta fixa só com uma série da lista e a partir de uma data do período', () => {
    const cancelar = { chave: 4, tipo: 'cancelar-recorrencia', recorrenciaId: 'r1', aPartirDe: '2027-01-01' } satisfies Rascunho;
    expect(montarHipotese(cancelar, dados)).toEqual({
      ok: true,
      hipotese: { tipo: 'cancelar-recorrencia', recorrencia: streaming, aPartirDe: '2027-01-01' },
    });
    expect(montarHipotese({ ...cancelar, recorrenciaId: '' }, dados)).toMatchObject({ ok: false, campo: 'recorrenciaId' });
    expect(montarHipotese({ ...cancelar, aPartirDe: '2026-11-30' }, dados)).toMatchObject({ ok: false, campo: 'aPartirDe' });
  });
});

describe('simulação montada a partir do formulário', () => {
  const rascunhos: Rascunho[] = [
    { chave: 1, tipo: 'gasto', valor: 60000, data: hoje, descricao: '' },
    { chave: 2, tipo: 'adiar', movimentoId: 'salario', novaData: '2026-12-12' },
    { chave: 3, tipo: 'receita', valor: null, data: hoje, descricao: '' },
  ];
  const hipoteses = rascunhos.flatMap((r) => {
    const m = montarHipotese(r, dados);
    return m.ok ? [m.hipotese] : [];
  });
  const resultado = simular({ hoje, saldoAtual: 100000, movimentos }, hipoteses, ate);

  it('empilha as hipóteses completas e ignora as incompletas', () => {
    expect(hipoteses).toHaveLength(2);
    expect(resultado.diferenca).toBe(-60000);
    expect(resultado.cenario.primeiroDiaNegativo).toBe('2026-12-06');
  });

  it('resume o resultado em uma frase, sem valores quando estão ocultos', () => {
    expect(espacos(resumoDoResultado(resultado, false, 0))).toBe(
      'Com as hipóteses, o saldo em 28 de fev de 2027 fica em R$ 2.110,00, R$ 600,00 a menos. ' +
        'Menor saldo: −R$ 900,00 em 6 de dez. Na projeção, R$ 1.200,00 hoje. Fica negativo pela primeira vez em 6 de dez.',
    );
    expect(resumoDoResultado(resultado, true, 0)).toBe('Com as hipóteses, o saldo em 28 de fev de 2027 fica menor. Fica negativo pela primeira vez em 6 de dez.');
  });

  it('avisa quantas hipóteses incompletas ficaram fora da conta', () => {
    expect(resumoDoResultado(resultado, true, 1)).toMatch(/^1 hipótese incompleta fica fora da conta\. Com as hipóteses/);
    expect(textoDasIncompletas(2)).toBe('2 hipóteses incompletas ficam fora da conta');
  });
});

describe('dataCurta', () => {
  it('omite o ano de hoje e mostra os outros', () => {
    expect(dataCurta('2026-12-06', hoje)).toBe('6 de dez');
    expect(dataCurta('2027-01-10', hoje)).toBe('10 de jan de 2027');
    expect(dataCurta('2025-12-30', hoje)).toBe('30 de dez de 2025');
  });
});

describe('linkParaRegistrar', () => {
  it('leva a compra para o formulário de lançamento com os campos preenchidos', () => {
    const compra = { chave: 2, tipo: 'compra-parcelada', valor: 360000, parcelas: 6, cartaoId: 'c1', data: hoje, descricao: ' Notebook ' } satisfies Rascunho;
    const montada = montarHipotese(compra, dados);
    if (!montada.ok) throw new Error(montada.mensagem);
    const url = new URL(linkParaRegistrar(compra, montada.hipotese, '/projecao?horizonte=3') ?? '', 'https://minetworth.test');
    expect(url.pathname).toBe('/lancamentos/novo');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      tipo: 'despesa',
      valor: '360000',
      data: hoje,
      descricao: 'Notebook',
      contaId: 'c1',
      parcelas: '6',
      voltar: '/projecao?horizonte=3',
    });
  });

  it('sem descrição digitada, não manda a padrão; receita não vira lançamento por aqui', () => {
    const gasto = { chave: 1, tipo: 'gasto', valor: 5000, data: hoje, descricao: '' } satisfies Rascunho;
    const receita = { ...gasto, tipo: 'receita' } satisfies Rascunho;
    const [g, r] = [montarHipotese(gasto, dados), montarHipotese(receita, dados)];
    if (!g.ok || !r.ok) throw new Error('hipóteses deveriam estar completas');
    expect(linkParaRegistrar(gasto, g.hipotese, '/projecao')).toBe('/lancamentos/novo?tipo=despesa&valor=5000&data=2026-12-03&voltar=%2Fprojecao');
    expect(linkParaRegistrar(receita, r.hipotese, '/projecao')).toBeNull();
  });
});

describe('textoDasParcelas', () => {
  it('mostra a sobra da divisão na primeira parcela', () => {
    expect(espacos(textoDasParcelas(360000, 6))).toBe('6x de R$ 600,00');
    expect(espacos(textoDasParcelas(10000, 3))).toBe('1x de R$ 33,34 e 2x de R$ 33,33');
    expect(espacos(textoDasParcelas(999, 1))).toBe('1x de R$ 9,99');
  });
});
