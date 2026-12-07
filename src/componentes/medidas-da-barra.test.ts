import { describe, expect, it } from 'vitest';
import { medirBarra } from './medidas-da-barra';

describe('medirBarra', () => {
  it('neutra por padrão, limitada a 100% e sem tique', () => {
    expect(medirBarra({ proporcao: 1.3 })).toMatchObject({ usado: 100, excesso: 0, pendente: 0, tique: null, nivel: 'neutro', valorAtual: 100 });
  });

  it('consumo: âmbar a partir do limiar e alerta só acima de 100%', () => {
    expect(medirBarra({ proporcao: 0.79, tom: 'consumo' }).nivel).toBe('neutro');
    expect(medirBarra({ proporcao: 0.8, tom: 'consumo' }).nivel).toBe('atencao');
    expect(medirBarra({ proporcao: 1, tom: 'consumo' }).nivel).toBe('atencao');
    expect(medirBarra({ proporcao: 0.5, tom: 'consumo', limiar: 0.5 }).nivel).toBe('atencao');
  });

  it('consumo acima de 100%: a escala vai até o valor, o tique marca o limite e o excesso fica à parte', () => {
    const m = medirBarra({ proporcao: 1.25, tom: 'consumo' });
    expect(m).toMatchObject({ usado: 80, excesso: 20, tique: 80, nivel: 'alerta', valorAtual: 100, textoPadrao: '125%' });
  });

  it('pendente vem depois do usado, na mesma escala, e nunca passa do trilho', () => {
    expect(medirBarra({ proporcao: 0.6, pendente: 0.2 })).toMatchObject({ usado: 60, pendente: 20 });
    expect(medirBarra({ proporcao: 0.9, pendente: 0.3 }).pendente).toBeCloseTo(10);
    const consumo = medirBarra({ proporcao: 0.9, pendente: 0.3, tom: 'consumo' });
    expect(consumo.usado + consumo.pendente).toBeCloseTo(100);
    expect(consumo.tique).toBeCloseTo(100 / 1.2);
  });

  it('tique passado pela tela e valores negativos', () => {
    expect(medirBarra({ proporcao: 0.4, marca: 0.75 }).tique).toBe(75);
    expect(medirBarra({ proporcao: -0.2 })).toMatchObject({ usado: 0, valorAtual: 0, textoPadrao: '0%' });
    // O mesmo arredondamento do aria-valuenow: o leitor de tela não ouve um número e lê outro.
    expect(medirBarra({ proporcao: 0.5649 })).toMatchObject({ valorAtual: 56, textoPadrao: '56%' });
    expect(medirBarra({ proporcao: 0.565 })).toMatchObject({ valorAtual: 57, textoPadrao: '57%' });
    expect(medirBarra({ proporcao: 0.999 })).toMatchObject({ valorAtual: 100, textoPadrao: '100%' });
  });
});
