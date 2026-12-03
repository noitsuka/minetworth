import 'server-only';
import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { CATEGORIA_DE_DIVIDAS } from '@/dominio/categorias';
import { type ResumoDaDivida, resumirDivida } from '@/dominio/planejamento';
import { divida, lancamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio, naoEncontrado } from '../erros';
import { categoriaPeloNome } from './categorias';
import { obterConta } from './contas';
import { registrarLancamento } from './lancamentos';

export type Divida = typeof divida.$inferSelect;

export interface SaldoInformado {
  valor: number;
  data: string;
}

export interface CronogramaDaDivida {
  quantidade: number;
  valorDaParcela: number;
  primeiroVencimento: string;
  contaId: string;
  /** Sem escolha, "Dívidas e empréstimos". */
  categoriaId?: string | null;
}

export interface NovaDivida {
  credor: string;
  descricao?: string | null;
  valorOriginal: number;
  pagoAntesDoCadastro?: number;
  saldoInformado?: SaldoInformado | null;
  encargos?: string | null;
  /** Só as parcelas que faltam; as pagas antes do cadastro entram em `pagoAntesDoCadastro`. */
  cronograma?: CronogramaDaDivida | null;
}

export interface PagamentoDeDivida {
  valor: number;
  data: string;
  contaId: string;
}

export interface DividaResumida extends Divida {
  resumo: ResumoDaDivida;
  proximaParcela: { id: string; data: string; valor: number } | null;
}

const daDivida = (id: string, usuarioId: string) => and(eq(divida.id, id), eq(divida.usuarioId, usuarioId));

async function obterDivida({ tx, usuarioId }: Escopo, id: string): Promise<Divida> {
  const [linha] = await tx.select().from(divida).where(daDivida(id, usuarioId));
  return linha ?? naoEncontrado('essa dívida');
}

async function obterDividaEmAberto(escopo: Escopo, id: string): Promise<Divida> {
  const d = await obterDivida(escopo, id);
  if (d.quitadaEm) throw new ErroDeNegocio('Essa dívida já foi quitada.');
  return d;
}

const parcelasPendentes = ({ usuarioId }: Escopo, dividaId: string) =>
  and(eq(lancamento.dividaId, dividaId), eq(lancamento.usuarioId, usuarioId), eq(lancamento.efetivado, false));

const descricaoDosLancamentos = (d: Divida) => (d.descricao ? `${d.credor}: ${d.descricao}` : d.credor).slice(0, 120);

function exigirSaldoAteHoje({ hoje }: Escopo, saldo: SaldoInformado | null | undefined): void {
  if (saldo && saldo.data > hoje) throw new ErroDeNegocio('O saldo informado precisa ser de hoje ou de uma data passada.');
}

/** Pago no cartão, o valor viraria dívida da fatura em vez de sair de uma conta. */
async function exigirContaDePagamento(escopo: Escopo, contaId: string): Promise<void> {
  if ((await obterConta(escopo, contaId)).cartao) {
    throw new ErroDeNegocio('Escolha uma conta para pagar a dívida; cartão de crédito não serve aqui.');
  }
}

async function categoriaDeDividas(escopo: Escopo): Promise<string> {
  const id = await categoriaPeloNome(escopo, CATEGORIA_DE_DIVIDAS, 'despesa');
  if (!id) {
    throw new ErroDeNegocio(
      `Não encontramos a categoria "${CATEGORIA_DE_DIVIDAS}". Crie uma categoria de despesa com esse nome ou escolha outra.`,
    );
  }
  return id;
}

/** Pagamentos seguem a categoria das parcelas da dívida, para caírem no mesmo orçamento. */
async function categoriaDosPagamentos(escopo: Escopo, dividaId: string): Promise<string> {
  const [ultimo] = await escopo.tx
    .select({ categoriaId: lancamento.categoriaId })
    .from(lancamento)
    .where(and(eq(lancamento.dividaId, dividaId), eq(lancamento.usuarioId, escopo.usuarioId)))
    .orderBy(desc(lancamento.data))
    .limit(1);
  return ultimo?.categoriaId ?? categoriaDeDividas(escopo);
}

async function pagar(escopo: Escopo, d: Divida, pagamento: PagamentoDeDivida): Promise<string> {
  await exigirContaDePagamento(escopo, pagamento.contaId);
  const [id] = await registrarLancamento(escopo, {
    tipo: 'despesa',
    descricao: descricaoDosLancamentos(d),
    valor: pagamento.valor,
    data: pagamento.data,
    contaId: pagamento.contaId,
    categoriaId: await categoriaDosPagamentos(escopo, d.id),
    efetivado: true,
    formaDePagamento: null,
    parcelas: 1,
    fatura: null,
    observacoes: null,
    etiquetas: [],
    dividaId: d.id,
  });
  if (!id) throw new Error('Pagamento não registrado.');
  return id;
}

/** As parcelas do cronograma viram lançamentos pendentes ligados à dívida, um por mês. */
export async function criarDivida(escopo: Escopo, dados: NovaDivida): Promise<string> {
  const { tx, usuarioId } = escopo;
  exigirSaldoAteHoje(escopo, dados.saldoInformado);
  const [criada] = await tx
    .insert(divida)
    .values({
      usuarioId,
      credor: dados.credor,
      descricao: dados.descricao ?? null,
      valorOriginal: dados.valorOriginal,
      pagoAntesDoCadastro: dados.pagoAntesDoCadastro ?? 0,
      saldoInformado: dados.saldoInformado?.valor ?? null,
      saldoInformadoEm: dados.saldoInformado?.data ?? null,
      encargos: dados.encargos ?? null,
    })
    .returning();
  if (!criada) throw new Error('Dívida não criada.');

  const cronograma = dados.cronograma;
  if (cronograma) {
    await exigirContaDePagamento(escopo, cronograma.contaId);
    await registrarLancamento(escopo, {
      tipo: 'despesa',
      descricao: descricaoDosLancamentos(criada),
      valor: cronograma.valorDaParcela * cronograma.quantidade,
      data: cronograma.primeiroVencimento,
      contaId: cronograma.contaId,
      categoriaId: cronograma.categoriaId ?? (await categoriaDeDividas(escopo)),
      efetivado: false,
      formaDePagamento: null,
      parcelas: cronograma.quantidade,
      fatura: null,
      observacoes: null,
      etiquetas: [],
      dividaId: criada.id,
    });
  }
  return criada.id;
}


export async function listarDividas(escopo: Escopo): Promise<DividaResumida[]> {
  const { tx, usuarioId } = escopo;
  const dividas = await tx
    .select()
    .from(divida)
    .where(eq(divida.usuarioId, usuarioId))
    .orderBy(sql`${divida.quitadaEm} is not null`, asc(divida.criadaEm));
  const lancamentos = await tx
    .select({
      id: lancamento.id,
      dividaId: lancamento.dividaId,
      data: lancamento.data,
      valor: lancamento.valor,
      efetivado: lancamento.efetivado,
    })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), isNotNull(lancamento.dividaId)))
    .orderBy(asc(lancamento.data));

  return dividas.map((d) => {
    const parcelas = lancamentos
      .filter((l) => l.dividaId === d.id)
      .map((l) => ({ id: l.id, data: l.data, valor: -l.valor, paga: l.efetivado }));
    const proxima = parcelas.find((p) => !p.paga);
    const resumo = resumirDivida({
      valorOriginal: d.valorOriginal,
      pagoAntesDoCadastro: d.pagoAntesDoCadastro,
      quitadaEm: d.quitadaEm,
      parcelas,
      saldoInformado:
        d.saldoInformado !== null && d.saldoInformadoEm ? { valor: d.saldoInformado, data: d.saldoInformadoEm } : null,
    });
    return {
      ...d,
      resumo,
      proximaParcela: proxima ? { id: proxima.id, data: proxima.data, valor: proxima.valor } : null,
    };
  });
}

/** Para dívidas sem parcelas a pagar; nas outras, a parcela é marcada como paga na lista de lançamentos. */
export async function registrarPagamentoDeDivida(
  escopo: Escopo,
  dividaId: string,
  pagamento: PagamentoDeDivida,
): Promise<string> {
  const d = await obterDividaEmAberto(escopo, dividaId);
  const [pendente] = await escopo.tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(parcelasPendentes(escopo, dividaId))
    .limit(1);
  if (pendente) {
    throw new ErroDeNegocio('Essa dívida tem parcelas a pagar. Marque a parcela como paga na lista de lançamentos.');
  }
  return pagar(escopo, d, pagamento);
}

/** Saldo que o credor informou numa data. Pagamentos feitos depois dela são descontados. */
export async function informarSaldoDevedor(escopo: Escopo, dividaId: string, saldo: SaldoInformado): Promise<void> {
  await obterDividaEmAberto(escopo, dividaId);
  exigirSaldoAteHoje(escopo, saldo);
  await escopo.tx
    .update(divida)
    .set({ saldoInformado: saldo.valor, saldoInformadoEm: saldo.data })
    .where(daDivida(dividaId, escopo.usuarioId));
}

/** Também para quitação antecipada: o pagamento final, se houver, substitui as parcelas que faltavam. */
export async function quitarDivida(
  escopo: Escopo,
  dividaId: string,
  quitacao: { data: string; valorFinal?: number | null; contaId?: string | null },
): Promise<void> {
  const { tx, usuarioId } = escopo;
  const d = await obterDividaEmAberto(escopo, dividaId);
  if (quitacao.valorFinal) {
    if (!quitacao.contaId) throw new ErroDeNegocio('Escolha a conta de onde saiu o pagamento final.');
    await pagar(escopo, d, { valor: quitacao.valorFinal, data: quitacao.data, contaId: quitacao.contaId });
  }
  await tx.delete(lancamento).where(parcelasPendentes(escopo, dividaId));
  await tx.update(divida).set({ quitadaEm: quitacao.data }).where(daDivida(dividaId, usuarioId));
}

/** Os pagamentos já feitos ficam no extrato, só sem a ligação com a dívida. */
export async function excluirDivida(escopo: Escopo, dividaId: string): Promise<void> {
  const { tx, usuarioId } = escopo;
  await obterDivida(escopo, dividaId);
  await tx.delete(lancamento).where(parcelasPendentes(escopo, dividaId));
  await tx
    .update(lancamento)
    .set({ dividaId: null })
    .where(and(eq(lancamento.dividaId, dividaId), eq(lancamento.usuarioId, usuarioId)));
  await tx.delete(divida).where(daDivida(dividaId, usuarioId));
}
