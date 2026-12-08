import 'server-only';
import { and, asc, eq, gte, inArray, isNull, lt, lte, ne, or, type SQL, sql } from 'drizzle-orm';
import { faturaDaCompra } from '@/dominio/cartao';
import type { FormaDePagamento } from '@/dominio/contas';
import { adicionarDias, adicionarMeses, inicioDoMes } from '@/dominio/datas';
import {
  custoAnual,
  custoMensal,
  diaCabeNoInicio,
  FREQUENCIAS,
  type Frequencia,
  ocorrenciasEntre,
  periodoJaPago,
  proximaOcorrencia,
} from '@/dominio/recorrencia';
import { categoria, conta, lancamento, recorrencia } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio, naoEncontrado } from '../erros';
import { exigirCategoria, type TipoDeCategoria } from './categorias';
import { type Conta, obterConta } from './contas';

/**
 * As ocorrências de cada série existem como lançamentos pendentes até 12 meses à frente,
 * o alcance da projeção. Assim listas, calendário, faturas e projeção leem uma tabela só.
 * `geradaAte` marca até onde a série já foi gerada: uma ocorrência excluída pelo usuário
 * ("pular este mês") não volta na próxima extensão.
 */
export const HORIZONTE_EM_MESES = 12;

type LinhaDaSerie = typeof recorrencia.$inferSelect;

export interface DadosDaRecorrencia {
  tipo: TipoDeCategoria;
  descricao: string;
  valor: number;
  contaId: string;
  categoriaId: string;
  formaDePagamento: FormaDePagamento | null;
  frequencia: Frequencia;
  inicio: string;
  fim: string | null;
  observacoes: string | null;
  /** Só quando o início cai num mês curto (boas-vindas); sem ele, vale o dia do início. */
  diaPreferido?: number;
}

function horizonte(hoje: string): string {
  return adicionarMeses(hoje, HORIZONTE_EM_MESES);
}

/**
 * Teto de ocorrências que uma série nova grava de uma vez: do início do mês até o horizonte, no máximo
 * 31 + 366 dias. O teto diário de gravações conta as linhas antes de gravar (limitarEscritas).
 */
export function ocorrenciasNoHorizonte(frequencia: Frequencia): number {
  const regra = FREQUENCIAS[frequencia];
  return 'dias' in regra ? Math.floor((31 + 366) / regra.dias) + 1 : HORIZONTE_EM_MESES / regra.meses + 1;
}

async function obterSerie({ tx, usuarioId }: Escopo, id: string): Promise<LinhaDaSerie> {
  const [linha] = await tx
    .select()
    .from(recorrencia)
    .where(and(eq(recorrencia.id, id), eq(recorrencia.usuarioId, usuarioId)));
  return linha ?? naoEncontrado('essa conta fixa');
}

async function validar(escopo: Escopo, dados: DadosDaRecorrencia): Promise<Conta> {
  const c = await obterConta(escopo, dados.contaId);
  if (c.arquivada) throw new ErroDeNegocio(`A conta ${c.nome} está arquivada.`);
  if (c.cartao && dados.tipo === 'receita') throw new ErroDeNegocio('Receitas entram em contas, não em cartões.');
  await exigirCategoria(escopo, dados.categoriaId, dados.tipo);
  if (dados.fim && dados.fim < dados.inicio) throw new ErroDeNegocio('A data final precisa ser depois do início.');
  if (dados.diaPreferido && !diaCabeNoInicio(dados.inicio, dados.diaPreferido)) {
    throw new ErroDeNegocio(`O primeiro vencimento precisa cair no dia ${dados.diaPreferido}.`);
  }
  return c;
}

/**
 * Cria as ocorrências que faltam até o horizonte. Ocorrências de meses anteriores ao atual
 * não são inventadas: o passado vem dos lançamentos reais. No cartão, a cobrança cuja data
 * já chegou nasce efetivada, porque o emissor cobra sem pedir confirmação.
 */
async function gerarOcorrencias(escopo: Escopo, serie: LinhaDaSerie, c: Conta, pagas: string[] = []): Promise<number> {
  const { tx, usuarioId, hoje } = escopo;
  if (serie.situacao !== 'ativa') return 0;
  const ate = horizonte(hoje);
  const piso = inicioDoMes(hoje);
  const de = serie.geradaAte ? adicionarDias(serie.geradaAte, 1) : serie.inicio > piso ? serie.inicio : piso;
  const datas = de <= ate ? ocorrenciasEntre(serie, de, ate).filter((d) => !periodoJaPago(serie.frequencia, d, pagas)) : [];

  if (datas.length > 0) {
    const sinal = serie.tipo === 'despesa' ? -1 : 1;
    await tx
      .insert(lancamento)
      .values(
        datas.map((data) => ({
          usuarioId,
          contaId: c.id,
          tipo: serie.tipo,
          descricao: serie.descricao,
          valor: sinal * serie.valor,
          data,
          efetivado: c.cartao ? data <= hoje : false,
          categoriaId: serie.categoriaId,
          formaDePagamento: c.cartao ? null : serie.formaDePagamento,
          fatura: c.cartao ? faturaDaCompra(c.cartao, data) : null,
          recorrenciaId: serie.id,
          dataPrevista: data,
          observacoes: serie.observacoes,
        })),
      )
      .onConflictDoNothing();
  }
  await tx.update(recorrencia).set({ geradaAte: ate }).where(eq(recorrencia.id, serie.id));
  return datas.length;
}

export async function criarRecorrencia(
  escopo: Escopo,
  dados: DadosDaRecorrencia & { primeiraJaEfetivada: boolean },
): Promise<string> {
  const { tx, usuarioId, hoje } = escopo;
  const c = await validar(escopo, dados);
  const [serie] = await tx
    .insert(recorrencia)
    .values({
      usuarioId,
      tipo: dados.tipo,
      descricao: dados.descricao,
      valor: dados.valor,
      contaId: c.id,
      categoriaId: dados.categoriaId,
      formaDePagamento: c.cartao ? null : dados.formaDePagamento,
      frequencia: dados.frequencia,
      inicio: dados.inicio,
      fim: dados.fim,
      diaPreferido: dados.diaPreferido ?? null,
      observacoes: dados.observacoes,
    })
    .returning();
  if (!serie) throw new Error('Série não criada.');
  await gerarOcorrencias(escopo, serie, c);

  if (dados.primeiraJaEfetivada && !c.cartao) {
    const [primeira] = await tx
      .select({ id: lancamento.id })
      .from(lancamento)
      .where(and(eq(lancamento.recorrenciaId, serie.id), lte(lancamento.data, hoje)))
      .orderBy(asc(lancamento.data))
      .limit(1);
    if (primeira) await tx.update(lancamento).set({ efetivado: true }).where(eq(lancamento.id, primeira.id));
  }
  return serie.id;
}

const pendentesDesde = (serieId: string, data: string) =>
  and(eq(lancamento.recorrenciaId, serieId), eq(lancamento.efetivado, false), gte(lancamento.data, data));

/** Apaga ocorrências com os estornos delas, como a exclusão de uma compra. */
async function apagarOcorrencias({ tx }: Escopo, onde: SQL | undefined): Promise<void> {
  await tx.delete(lancamento).where(inArray(lancamento.estornoDeId, tx.select({ id: lancamento.id }).from(lancamento).where(onde)));
  await tx.delete(lancamento).where(onde);
}

/**
 * Editar a série vale de hoje em diante. Lançamentos já pagos ficam como estavam. Se só
 * mudam valor ou descrição, as pendentes futuras são atualizadas no lugar. Se a regra de
 * datas ou a conta muda, as pendentes são recriadas desde o início do mês: a cobrança do
 * mês continua devida (atrasada, se a nova data já passou), e o mês que já tem ocorrência
 * paga não ganha outra.
 */
export async function editarRecorrencia(escopo: Escopo, id: string, dados: DadosDaRecorrencia): Promise<void> {
  const { tx, hoje } = escopo;
  const atual = await obterSerie(escopo, id);
  if (dados.tipo !== atual.tipo) throw new ErroDeNegocio('Uma conta fixa de despesa não pode virar receita. Crie uma conta fixa de receita.');
  const c = await validar(escopo, dados);
  const mudouRegra =
    dados.frequencia !== atual.frequencia ||
    dados.inicio !== atual.inicio ||
    (dados.fim ?? null) !== atual.fim ||
    dados.contaId !== atual.contaId;

  const [atualizada] = await tx
    .update(recorrencia)
    .set({
      descricao: dados.descricao,
      valor: dados.valor,
      contaId: c.id,
      categoriaId: dados.categoriaId,
      formaDePagamento: c.cartao ? null : dados.formaDePagamento,
      frequencia: dados.frequencia,
      inicio: dados.inicio,
      fim: dados.fim,
      // O formulário não tem campo de dia: o dia guardado vale enquanto o início não muda.
      diaPreferido: dados.inicio === atual.inicio ? atual.diaPreferido : (dados.diaPreferido ?? null),
      observacoes: dados.observacoes,
      ...(mudouRegra && { geradaAte: null }),
    })
    .where(eq(recorrencia.id, id))
    .returning();
  if (!atualizada) return naoEncontrado('essa conta fixa');

  if (mudouRegra) {
    // Só a série ativa é gerada de novo; pausada ou encerrada, a atrasada do mês continua devida.
    await apagarOcorrencias(escopo, pendentesDesde(id, atualizada.situacao === 'ativa' ? inicioDoMes(hoje) : hoje));
    const pagas = await tx
      .select({ data: lancamento.dataPrevista })
      .from(lancamento)
      .where(and(eq(lancamento.recorrenciaId, id), eq(lancamento.efetivado, true)));
    await gerarOcorrencias(escopo, atualizada, c, pagas.map((p) => p.data!));
  } else {
    await tx
      .update(lancamento)
      .set({
        descricao: dados.descricao,
        valor: (dados.tipo === 'despesa' ? -1 : 1) * dados.valor,
        categoriaId: dados.categoriaId,
        formaDePagamento: c.cartao ? null : dados.formaDePagamento,
        observacoes: dados.observacoes,
        atualizadoEm: new Date(),
      })
      .where(pendentesDesde(id, hoje));
  }
}

/** Pausar some com as ocorrências futuras pendentes; as atrasadas continuam, porque ainda são devidas. */
export async function pausarRecorrencia(escopo: Escopo, id: string): Promise<void> {
  await obterSerie(escopo, id);
  await escopo.tx.update(recorrencia).set({ situacao: 'pausada' }).where(eq(recorrencia.id, id));
  await apagarOcorrencias(escopo, pendentesDesde(id, escopo.hoje));
}

export async function retomarRecorrencia(escopo: Escopo, id: string): Promise<void> {
  const serie = await obterSerie(escopo, id);
  if (serie.situacao === 'encerrada') throw new ErroDeNegocio('Esta conta fixa foi encerrada. Para ela voltar a aparecer nos próximos meses, crie uma nova conta fixa.');
  // A conta pode ter sido arquivada durante a pausa, e conta arquivada não recebe lançamentos.
  const c = await obterConta(escopo, serie.contaId);
  if (c.arquivada) {
    throw new ErroDeNegocio(`A conta ${c.nome} está arquivada. Para retomar, reative-a ou escolha outra conta ao editar esta conta fixa.`);
  }
  const [ativa] = await escopo.tx
    .update(recorrencia)
    .set({ situacao: 'ativa', geradaAte: adicionarDias(escopo.hoje, -1) })
    .where(eq(recorrencia.id, id))
    .returning();
  // A regra pode ter mudado durante a pausa: o mês que já tem ocorrência, paga ou atrasada, não ganha outra.
  const ocorrencias = await escopo.tx
    .select({ data: lancamento.dataPrevista })
    .from(lancamento)
    .where(eq(lancamento.recorrenciaId, id));
  if (ativa) await gerarOcorrencias(escopo, ativa, c, ocorrencias.map((o) => o.data!));
}

/**
 * Encerrar define a data final e remove o que estava previsto depois dela. Com data final
 * futura, a série segue ativa até lá: a rotina diária continua gerando as ocorrências que
 * ainda vão acontecer, e a tela já a mostra como encerrada depois do fim.
 */
export async function encerrarRecorrencia(escopo: Escopo, id: string, fim: string): Promise<void> {
  const serie = await obterSerie(escopo, id);
  if (fim < serie.inicio) throw new ErroDeNegocio('A data final precisa ser depois do início.');
  // Estender o fim pediria gerar o intervalo que já foi apagado; a edição da série faz isso.
  if (serie.fim && fim > serie.fim) {
    throw new ErroDeNegocio('Essa conta fixa já termina antes dessa data. Para estender, edite a data final.');
  }
  await escopo.tx
    .update(recorrencia)
    .set({ fim, ...(fim < escopo.hoje && { situacao: 'encerrada' as const }) })
    .where(eq(recorrencia.id, id));
  await apagarOcorrencias(escopo, pendentesDesde(id, adicionarDias(fim, 1)));
}

/** Excluir a série remove o que está pendente e preserva o que já foi pago, desligado dela. */
export async function excluirRecorrencia(escopo: Escopo, id: string): Promise<void> {
  const { tx } = escopo;
  await obterSerie(escopo, id);
  await apagarOcorrencias(escopo, and(eq(lancamento.recorrenciaId, id), eq(lancamento.efetivado, false)));
  await tx
    .update(lancamento)
    .set({ recorrenciaId: null, dataPrevista: null })
    .where(eq(lancamento.recorrenciaId, id));
  await tx.delete(recorrencia).where(eq(recorrencia.id, id));
}

export interface ResumoDaRecorrencia {
  id: string;
  tipo: TipoDeCategoria;
  descricao: string;
  valor: number;
  frequencia: Frequencia;
  inicio: string;
  fim: string | null;
  diaPreferido: number | null;
  situacao: LinhaDaSerie['situacao'];
  formaDePagamento: FormaDePagamento | null;
  observacoes: string | null;
  conta: { id: string; nome: string; ehCartao: boolean };
  categoria: { id: string; nome: string; cor: string };
  proximaData: string | null;
  /** As três próximas, como a tela de detalhe mostra. */
  proximasDatas: string[];
  custoMensal: number;
  custoAnual: number;
  ultimoPagamento: { data: string; valor: number } | null;
  pagoNosUltimos12Meses: number;
  ocorrenciasPagas: number;
}

/**
 * Até `geradaAte` as ocorrências já são lançamentos: valem as pendentes reais, mesmo movidas
 * ou puladas. Depois dele, a regra.
 */
function proximasDatas(serie: LinhaDaSerie, pendentes: string[], hoje: string): string[] {
  if (serie.situacao !== 'ativa') return [];
  const datas = pendentes.slice(0, 3);
  const desde = serie.geradaAte && serie.geradaAte >= hoje ? adicionarDias(serie.geradaAte, 1) : hoje;
  for (let d = proximaOcorrencia(serie, desde); d && datas.length < 3; d = proximaOcorrencia(serie, adicionarDias(d, 1))) datas.push(d);
  // Uma pendente movida para depois de geradaAte viria depois das datas da regra.
  return datas.sort().slice(0, 3);
}

export async function listarRecorrencias(escopo: Escopo): Promise<ResumoDaRecorrencia[]> {
  const { tx, usuarioId, hoje } = escopo;
  const umAnoAtras = adicionarMeses(hoje, -12);
  const linhas = await tx
    .select({
      serie: recorrencia,
      contaNome: conta.nome,
      contaTipo: conta.tipo,
      categoriaNome: categoria.nome,
      categoriaCor: categoria.cor,
      pendentes: sql<string[] | null>`array_agg(${lancamento.data}::text order by ${lancamento.data}) filter (where not ${lancamento.efetivado} and ${lancamento.data} >= ${hoje})`,
      ultimaData: sql<string | null>`max(${lancamento.data}) filter (where ${lancamento.efetivado})`,
      pagoNoAno: sql<number>`coalesce(abs(sum(${lancamento.valor}) filter (where ${lancamento.efetivado} and ${lancamento.data} > ${umAnoAtras})), 0)`.mapWith(
        Number,
      ),
      pagas: sql<number>`count(${lancamento.id}) filter (where ${lancamento.efetivado})`.mapWith(Number),
    })
    .from(recorrencia)
    .innerJoin(conta, eq(conta.id, recorrencia.contaId))
    .innerJoin(categoria, eq(categoria.id, recorrencia.categoriaId))
    .leftJoin(lancamento, eq(lancamento.recorrenciaId, recorrencia.id))
    .where(eq(recorrencia.usuarioId, usuarioId))
    .groupBy(recorrencia.id, conta.id, categoria.id)
    .orderBy(asc(recorrencia.situacao), asc(recorrencia.descricao));

  const ultimos = await tx
    .selectDistinctOn([lancamento.recorrenciaId], {
      recorrenciaId: lancamento.recorrenciaId,
      data: lancamento.data,
      valor: lancamento.valor,
    })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.efetivado, true), sql`${lancamento.recorrenciaId} is not null`))
    .orderBy(lancamento.recorrenciaId, sql`${lancamento.data} desc`);

  return linhas.map(({ serie, contaNome, contaTipo, categoriaNome, categoriaCor, pendentes, pagoNoAno, pagas }) => {
    const ultimo = ultimos.find((u) => u.recorrenciaId === serie.id);
    const proximas = proximasDatas(serie, pendentes ?? [], hoje);
    return {
      id: serie.id,
      tipo: serie.tipo,
      descricao: serie.descricao,
      valor: serie.valor,
      frequencia: serie.frequencia,
      inicio: serie.inicio,
      fim: serie.fim,
      diaPreferido: serie.diaPreferido,
      situacao: serie.situacao,
      formaDePagamento: serie.formaDePagamento,
      observacoes: serie.observacoes,
      conta: { id: serie.contaId, nome: contaNome, ehCartao: contaTipo === 'cartao_credito' },
      categoria: { id: serie.categoriaId, nome: categoriaNome, cor: categoriaCor },
      proximaData: proximas[0] ?? null,
      proximasDatas: proximas,
      custoMensal: custoMensal(serie.valor, serie.frequencia),
      custoAnual: custoAnual(serie.valor, serie.frequencia),
      ultimoPagamento: ultimo ? { data: ultimo.data, valor: Math.abs(ultimo.valor) } : null,
      pagoNosUltimos12Meses: pagoNoAno,
      ocorrenciasPagas: pagas,
    };
  });
}

/**
 * Rotina diária, rodada no primeiro acesso de cada dia (ver sessao.ts):
 * 1. estende as séries ativas até o horizonte;
 * 2. efetiva pagamentos de fatura agendados cuja data chegou, nas duas pernas;
 * 3. efetiva cobranças no cartão cuja data chegou (assinaturas e compras agendadas);
 * 4. efetiva débitos automáticos vencidos.
 * Todas as etapas são idempotentes; rodar duas vezes no mesmo dia não muda nada.
 */
export async function sincronizarAgendamentos(escopo: Escopo): Promise<void> {
  const { tx, usuarioId, hoje } = escopo;
  const series = await tx
    .select()
    .from(recorrencia)
    .where(
      and(
        eq(recorrencia.usuarioId, usuarioId),
        eq(recorrencia.situacao, 'ativa'),
        or(isNull(recorrencia.geradaAte), lt(recorrencia.geradaAte, horizonte(hoje))),
      ),
    );
  for (const serie of series) {
    await gerarOcorrencias(escopo, serie, await obterConta(escopo, serie.contaId));
  }

  const cartoes = tx
    .select({ id: conta.id })
    .from(conta)
    .where(and(eq(conta.usuarioId, usuarioId), eq(conta.tipo, 'cartao_credito')));
  const comprasJaFeitas = tx
    .select({ id: lancamento.parcelamentoId })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.parcela, 1), lte(lancamento.data, hoje)));
  const pagamentosQueChegaram = tx
    .select({ id: lancamento.transferenciaId })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.tipo, 'transferencia'),
        eq(lancamento.efetivado, false),
        inArray(lancamento.contaId, cartoes),
        lte(lancamento.data, hoje),
      ),
    );

  // Efetivar só a perna do cartão quitaria a dívida sem tirar o dinheiro da conta.
  await tx
    .update(lancamento)
    .set({ efetivado: true })
    .where(and(eq(lancamento.usuarioId, usuarioId), inArray(lancamento.transferenciaId, pagamentosQueChegaram)));

  await tx
    .update(lancamento)
    .set({ efetivado: true })
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.efetivado, false),
        ne(lancamento.tipo, 'transferencia'),
        inArray(lancamento.contaId, cartoes),
        or(lte(lancamento.data, hoje), inArray(lancamento.parcelamentoId, comprasJaFeitas)),
      ),
    );

  await tx
    .update(lancamento)
    .set({ efetivado: true })
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.efetivado, false),
        eq(lancamento.formaDePagamento, 'debito_automatico'),
        lte(lancamento.data, hoje),
      ),
    );
}
