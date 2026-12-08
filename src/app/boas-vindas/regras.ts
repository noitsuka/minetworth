import { z } from 'zod';
import { ROTULOS_DOS_TIPOS, type TipoDeConta } from '@/dominio/contas';
import { adicionarMeses, diasNoMes, montarData, separarData } from '@/dominio/datas';
import { diaDaSerie, type RegraDeRecorrencia } from '@/dominio/recorrencia';

/** O dia vem vazio na tela: vazio pede o dia, e não "use um dia de 1 a 31". */
export const zDia = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.coerce.number('Informe o dia.').int('Use um dia de 1 a 31.').min(1, 'Use um dia de 1 a 31.').max(31, 'Use um dia de 1 a 31.'),
);

/** Nas boas-vindas e em Nova conta o nome é opcional: sem nome digitado, a conta leva o nome do tipo. */
export function nomeDaConta(nome: string | null, tipo: TipoDeConta): string {
  return nome ?? ROTULOS_DOS_TIPOS[tipo];
}

/*
 * Primeira data das séries criadas nas boas-vindas. O saldo informado no passo 1 já
 * contém o que entrou e saiu da conta até hoje: uma ocorrência deste mês que já aconteceu
 * não pode nascer pendente, senão o livre para gastar conta o mesmo dinheiro duas vezes.
 */

/** Data com o dia pedido no mês de hoje ou no seguinte (dia 31 vira o último dia em meses curtos). */
function dataNoMes(hoje: string, dia: number, proximoMes = false): string {
  const base = proximoMes ? adicionarMeses(hoje, 1) : hoje;
  const { ano, mes } = separarData(base);
  return montarData(ano, mes, Math.min(dia, diasNoMes(ano, mes)));
}

/** Com "Já recebi o deste mês", começa no mês seguinte; sem a caixa, neste mês, mesmo atrasada. */
export function inicioDaRenda(hoje: string, dia: number, jaRecebi: boolean): string {
  return dataNoMes(hoje, dia, jaRecebi);
}

/** Se o vencimento deste mês já passou, a conta já saiu do saldo informado: começa no mês seguinte. */
export function inicioDaContaFixa(hoje: string, dia: number): string {
  const desteMes = dataNoMes(hoje, dia);
  return desteMes < hoje ? dataNoMes(hoje, dia, true) : desteMes;
}

interface SerieExistente extends RegraDeRecorrencia {
  tipo: string;
  descricao: string;
  valor: number;
  conta: { id: string };
}

/** Quem volta a um passo já salvo e envia de novo não cria a mesma série duas vezes. */
export function serieRepetida<S extends SerieExistente>(
  existentes: readonly S[],
  nova: { tipo: string; descricao: string; valor: number; diaPreferido: number; contaId: string },
): S | undefined {
  return existentes.find(
    (s) =>
      s.tipo === nova.tipo &&
      s.descricao === nova.descricao &&
      s.valor === nova.valor &&
      s.conta.id === nova.contaId &&
      // O mês pode ter virado entre os dois envios (31/03 e 30/04); o dia da série é o mesmo.
      diaDaSerie(s) === nova.diaPreferido,
  );
}

/**
 * Reenviar a renda trocando "Já recebi o deste mês" muda o início da série já criada: a
 * ocorrência deste mês sai da conta ou volta a ela. Com ocorrência paga, a série já está em uso.
 */
export function mudaOInicio(existente: { inicio: string; ocorrenciasPagas: number }, inicio: string): boolean {
  return existente.inicio !== inicio && existente.ocorrenciasPagas === 0;
}
