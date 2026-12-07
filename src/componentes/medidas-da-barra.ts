import { formatarPercentual } from '@/dominio/dinheiro';
import { LIMIAR_DE_ATENCAO } from '@/dominio/planejamento';

export type TomDaBarra = 'neutro' | 'marca' | 'consumo';

export interface EntradaDaBarra {
  /** Usado ÷ total. Acima de 1 só aparece no tom consumo. */
  proporcao: number;
  /** O que ainda vai sair (contas pendentes), na mesma proporção do total. */
  pendente?: number | undefined;
  /** Posição do tique (o planejado, um ritmo), na mesma proporção do total. */
  marca?: number | undefined;
  tom?: TomDaBarra | undefined;
  /** Consumo: âmbar a partir daqui. */
  limiar?: number | undefined;
}

export interface MedidasDaBarra {
  /** Larguras em % do trilho. */
  usado: number;
  excesso: number;
  pendente: number;
  /** Posição do tique em % do trilho, ou null sem tique. */
  tique: number | null;
  nivel: 'neutro' | 'marca' | 'atencao' | 'alerta';
  /** aria-valuenow, de 0 a 100. */
  valorAtual: number;
  /** aria-valuetext quando a tela não passa um texto: o percentual real, mesmo acima de 100%. */
  textoPadrao: string;
}

export function medirBarra({ proporcao, pendente = 0, marca, tom = 'neutro', limiar = LIMIAR_DE_ATENCAO }: EntradaDaBarra): MedidasDaBarra {
  const usado = Math.max(proporcao, 0);
  const aSair = Math.max(pendente, 0);
  // Só o consumo mostra o que passou do total: a escala vai até o valor e o tique marca os 100%.
  const escala = tom === 'consumo' ? Math.max(1, usado + aSair) : 1;
  const dentro = Math.min(usado, escala);
  const porcento = (v: number) => (v / escala) * 100;
  const tique = marca ?? (escala > 1 ? 1 : undefined);
  // Pelo decimal escrito, como o Intl de formatarPercentual (0,565 dá 57%), e não pelo binário (56,4999…).
  const inteiro = Math.round(Number((usado * 100).toPrecision(12)));
  return {
    usado: porcento(Math.min(dentro, 1)),
    excesso: porcento(Math.max(dentro - 1, 0)),
    pendente: porcento(Math.min(aSair, escala - dentro)),
    tique: tique === undefined ? null : porcento(Math.min(Math.max(tique, 0), escala)),
    nivel: tom === 'marca' ? 'marca' : tom !== 'consumo' ? 'neutro' : usado > 1 ? 'alerta' : usado >= limiar ? 'atencao' : 'neutro',
    valorAtual: Math.min(inteiro, 100),
    textoPadrao: formatarPercentual(inteiro / 100),
  };
}
