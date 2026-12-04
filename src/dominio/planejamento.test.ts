import { describe, expect, it } from 'vitest';
import { avaliarMeta, avaliarOrcamento, livreParaGastar, percentualParaBaixo, resumirDivida } from './planejamento';
import { type Movimento, projetarSaldo } from './projecao';

describe('avaliarOrcamento', () => {
  it('classifica pelo percentual consumido', () => {
    expect(avaliarOrcamento(100000, 50000, '2026-11', '2026-12-03').nivel).toBe('ok');
    expect(avaliarOrcamento(100000, 80000, '2026-11', '2026-12-03').nivel).toBe('atencao');
    expect(avaliarOrcamento(100000, 100000, '2026-11', '2026-12-03').nivel).toBe('atencao');
    expect(avaliarOrcamento(100000, 100001, '2026-11', '2026-12-03')).toMatchObject({ nivel: 'estourado', restante: -1 });
  });

  it('projeta o gasto do fim do mês só no mês corrente', () => {
    expect(avaliarOrcamento(150000, 40000, '2026-11', '2026-11-10').projecaoNoFimDoMes).toBe(120000);
    expect(avaliarOrcamento(150000, 40000, '2026-10', '2026-11-10').projecaoNoFimDoMes).toBeNull();
  });

  it('orçamento zerado não divide por zero', () => {
    expect(avaliarOrcamento(0, 0, '2026-12', '2026-12-03')).toMatchObject({ consumido: null, nivel: 'ok' });
    expect(avaliarOrcamento(0, 1, '2026-12', '2026-12-03').nivel).toBe('estourado');
  });

  it('o que já está lançado depois de hoje entra no fim do mês uma vez, fora do ritmo', () => {
    // R$ 300 de parcela do cartão em 20/12, nada gasto até o dia 1º.
    expect(avaliarOrcamento(50000, 30000, '2026-12', '2026-12-01', 30000).projecaoNoFimDoMes).toBe(30000);
    // R$ 100 até o dia 10 de um mês de 31 dias, mais R$ 300 já lançados para o dia 20.
    expect(avaliarOrcamento(150000, 40000, '2026-12', '2026-12-10', 30000).projecaoNoFimDoMes).toBe(61000);
  });
});

describe('percentualParaBaixo', () => {
  it('corta em pontos inteiros sem perder um ponto no arredondamento binário', () => {
    expect([29000, 57000, 58000, 79600, 80000, 100000].map((usado) => percentualParaBaixo(usado / 100000))).toEqual([
      0.29, 0.57, 0.58, 0.79, 0.8, 1,
    ]);
  });
});

describe('avaliarMeta', () => {
  it('divide o que falta pelos meses até a data-alvo, contando o atual', () => {
    const meta = avaliarMeta({ alvo: 1000000, acumulado: 300000, dataAlvo: '2027-06-30', hoje: '2026-12-03', aporteMedioMensal: 50000 });
    expect(meta).toMatchObject({ faltam: 700000, progresso: 0.3, mesesRestantes: 7, aporteMensalNecessario: 100000 });
    expect(meta.previsaoDeConclusao).toBe('2028-01');
  });

  it('meta concluída não pede aporte', () => {
    expect(avaliarMeta({ alvo: 1000, acumulado: 1200, dataAlvo: null, hoje: '2026-12-03', aporteMedioMensal: 0 })).toMatchObject({
      faltam: 0,
      progresso: 1,
      concluida: true,
      aporteMensalNecessario: 0,
      previsaoDeConclusao: null,
    });
  });

  it('prazo vencido não inventa aporte necessário', () => {
    expect(avaliarMeta({ alvo: 1000, acumulado: 0, dataAlvo: '2026-01-01', hoje: '2026-12-03', aporteMedioMensal: 0 })).toMatchObject({
      mesesRestantes: null,
      aporteMensalNecessario: null,
    });
  });
});

describe('resumirDivida', () => {
  const parcelas = [
    { data: '2026-10-10', valor: 22000, paga: true },
    { data: '2026-11-10', valor: 22000, paga: true },
    { data: '2026-12-10', valor: 22000, paga: false },
    { data: '2027-01-10', valor: 22000, paga: false },
  ];

  it('sem informação do credor, o saldo é a soma das parcelas em aberto', () => {
    expect(resumirDivida({ valorOriginal: 132000, pagoAntesDoCadastro: 44000, parcelas })).toEqual({
      pago: 88000,
      restanteNasParcelas: 44000,
      saldoDevedor: 44000,
      origemDoSaldo: 'parcelas',
      previsaoDeQuitacao: '2027-01-10',
      parcelasPagas: 2,
      parcelasRestantes: 2,
    });
  });

  it('com saldo informado, desconta só os pagamentos feitos depois da informação', () => {
    const resumo = resumirDivida({ valorOriginal: 88000, pagoAntesDoCadastro: 0, parcelas, saldoInformado: { valor: 60000, data: '2026-11-01' } });
    expect(resumo).toMatchObject({ saldoDevedor: 38000, origemDoSaldo: 'informado' });
  });

  it('dívida sem cronograma desconta os pagamentos do valor original', () => {
    const pagamentos = [{ data: '2026-11-15', valor: 30000, paga: true }];
    expect(resumirDivida({ valorOriginal: 100000, pagoAntesDoCadastro: 20000, parcelas: pagamentos })).toMatchObject({
      saldoDevedor: 50000,
      origemDoSaldo: 'valor-original',
      previsaoDeQuitacao: null,
    });
  });

  it('dívida quitada não deve nada, mesmo com parcelas que sobraram', () => {
    expect(resumirDivida({ valorOriginal: 88000, pagoAntesDoCadastro: 0, parcelas, quitadaEm: '2026-12-01' })).toMatchObject({
      saldoDevedor: 0,
      origemDoSaldo: 'quitada',
      previsaoDeQuitacao: null,
    });
  });
});

describe('livreParaGastar', () => {
  const movimento = (id: string, data: string, valor: number): Movimento => ({
    id,
    data,
    valor,
    descricao: id,
    tipo: valor > 0 ? 'receita' : 'despesa',
    certeza: 'previsto',
  });

  it('usa o dia mais apertado do mês, não a soma das contas contra o saldo de hoje', () => {
    const projecao = projetarSaldo(
      {
        hoje: '2026-12-03',
        saldoAtual: 234000,
        movimentos: [
          movimento('salário', '2026-12-05', 430000),
          movimento('aluguel', '2026-12-05', -145000),
          movimento('fatura', '2026-12-10', -123640),
        ],
      },
      '2026-12-31',
    );
    expect(livreParaGastar(projecao, 60000)).toBe(174000);
  });

  it('fica negativo quando uma conta vence antes do dinheiro entrar', () => {
    const projecao = projetarSaldo(
      {
        hoje: '2026-12-03',
        saldoAtual: 50000,
        movimentos: [movimento('aluguel', '2026-12-04', -145000), movimento('salário', '2026-12-05', 430000)],
      },
      '2026-12-31',
    );
    expect(livreParaGastar(projecao, 0)).toBe(-95000);
  });
});
