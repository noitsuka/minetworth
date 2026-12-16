import 'server-only';
import { and, asc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { type CicloDoCartao, cicloEhValido, faturaAtual, parcelasQueFaltam, ultimaFaturaFechada } from '@/dominio/cartao';
import type { Cor } from '@/dominio/categorias';
import type { TipoDeConta } from '@/dominio/contas';
import { conta, lancamento, meta, recorrencia } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio, naoEncontrado } from '../erros';

export interface Conta {
  id: string;
  nome: string;
  tipo: TipoDeConta;
  cor: Cor;
  arquivada: boolean;
  /** Preenchido só nos cartões de crédito. */
  cartao: (CicloDoCartao & { limite: number }) | null;
}

export interface ContaComSaldo extends Conta {
  /** Soma dos lançamentos efetivados até hoje. No cartão é negativo: o que se deve ao emissor. */
  saldo: number;
  /** No cartão: limite tomado por compras já feitas, inclusive parcelas futuras. */
  limiteUtilizado: number;
}

function montarConta(linha: typeof conta.$inferSelect): Conta {
  const { limite, diaFechamento, diaVencimento } = linha;
  return {
    id: linha.id,
    nome: linha.nome,
    tipo: linha.tipo,
    cor: linha.cor as Cor,
    arquivada: linha.arquivada,
    cartao:
      linha.tipo === 'cartao_credito' && limite !== null && diaFechamento !== null && diaVencimento !== null
        ? { limite, diaFechamento, diaVencimento }
        : null,
  };
}

export async function obterConta({ tx, usuarioId }: Escopo, id: string): Promise<Conta> {
  const [linha] = await tx
    .select()
    .from(conta)
    .where(and(eq(conta.id, id), eq(conta.usuarioId, usuarioId)));
  return linha ? montarConta(linha) : naoEncontrado('essa conta');
}

export async function listarContas(
  { tx, usuarioId, hoje }: Escopo,
  opcoes: { incluirArquivadas?: boolean } = {},
): Promise<ContaComSaldo[]> {
  const linhas = await tx
    .select({
      conta,
      saldo: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${lancamento.efetivado} and ${lancamento.data} <= ${hoje}), 0)`.mapWith(
        Number,
      ),
      comprometido: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${lancamento.efetivado}), 0)`.mapWith(Number),
    })
    .from(conta)
    .leftJoin(lancamento, eq(lancamento.contaId, conta.id))
    .where(and(eq(conta.usuarioId, usuarioId), opcoes.incluirArquivadas ? undefined : eq(conta.arquivada, false)))
    .groupBy(conta.id)
    .orderBy(sql`${conta.tipo} = 'cartao_credito'`, asc(conta.arquivada), asc(conta.nome));

  return linhas.map(({ conta: c, saldo, comprometido }) => ({
    ...montarConta(c),
    saldo,
    limiteUtilizado: c.tipo === 'cartao_credito' ? Math.max(-comprometido, 0) : 0,
  }));
}

export interface NovaConta {
  nome: string;
  tipo: Exclude<TipoDeConta, 'cartao_credito'>;
  cor: Cor;
  saldoInicial: number;
}

/** O saldo inicial vira um lançamento de ajuste: o saldo continua sendo só a soma do livro. */
export async function criarConta(escopo: Escopo, dados: NovaConta): Promise<string> {
  const { tx, usuarioId, hoje } = escopo;
  const [criada] = await tx
    .insert(conta)
    .values({ usuarioId, nome: dados.nome, tipo: dados.tipo, cor: dados.cor })
    .returning({ id: conta.id });
  if (!criada) throw new Error('Conta não criada.');
  if (dados.saldoInicial !== 0) {
    await tx.insert(lancamento).values({
      usuarioId,
      contaId: criada.id,
      tipo: 'ajuste',
      descricao: 'Saldo inicial',
      valor: dados.saldoInicial,
      data: hoje,
      efetivado: true,
    });
  }
  return criada.id;
}

export interface CompraParceladaAntiga {
  descricao: string;
  valorDaParcela: number;
  /** A parcela que está na fatura atual, como o banco mostra ("5 de 10"). */
  parcela: number;
  totalDeParcelas: number;
}

/**
 * Como o cartão está no dia do cadastro. Tudo entra como ajuste: são compras de antes do app, que
 * ocupam o limite e chegam às faturas, mas não contam como gasto de nenhum mês nos relatórios.
 */
export interface SituacaoDoCartao {
  /**
   * O que falta pagar da última fatura fechada. Zero quando ela já foi paga antes do cadastro: esse
   * pagamento já saiu do saldo informado da conta, e registrá-lo de novo tiraria o dinheiro duas vezes.
   */
  faltaPagarDaFechada?: number;
  /** Compras feitas desde o fechamento, que já estão na fatura atual. */
  gastosDaAtual?: number;
  /** Compras parceladas antigas: entram só as parcelas que faltam, da fatura atual em diante. */
  parceladas?: CompraParceladaAntiga[];
}

export interface NovoCartao extends CicloDoCartao, SituacaoDoCartao {
  nome: string;
  cor: Cor;
  limite: number;
}

/**
 * As parcelas que faltam de uma compra parcelada antiga, como ajustes ligados por um parcelamento:
 * "Cancelar parcelas futuras" e "Excluir todas as parcelas" valem para elas como para uma compra nova.
 */
export function linhasDaCompraParceladaAntiga(
  { usuarioId, hoje }: Pick<Escopo, 'usuarioId' | 'hoje'>,
  cartao: { id: string } & CicloDoCartao,
  compra: CompraParceladaAntiga,
): (typeof lancamento.$inferInsert)[] {
  if (!(compra.parcela >= 1 && compra.parcela <= compra.totalDeParcelas)) {
    throw new ErroDeNegocio('A parcela atual não pode passar do total de parcelas.');
  }
  const parcelamentoId = crypto.randomUUID();
  return parcelasQueFaltam(cartao, hoje, compra).map((p) => ({
    usuarioId,
    contaId: cartao.id,
    tipo: 'ajuste' as const,
    descricao: compra.descricao,
    valor: -compra.valorDaParcela,
    data: p.data,
    efetivado: true,
    fatura: p.fatura,
    parcelamentoId,
    parcela: p.parcela,
    totalDeParcelas: compra.totalDeParcelas,
  }));
}

export function validarCiclo(ciclo: CicloDoCartao): void {
  if (!cicloEhValido(ciclo)) {
    throw new ErroDeNegocio(
      'Confira os dias: o vencimento precisa cair pelo menos 4 dias depois do melhor dia de compra.',
    );
  }
}

export async function criarCartao({ tx, usuarioId, hoje }: Escopo, dados: NovoCartao): Promise<string> {
  validarCiclo(dados);
  const [criado] = await tx
    .insert(conta)
    .values({
      usuarioId,
      nome: dados.nome,
      tipo: 'cartao_credito',
      cor: dados.cor,
      limite: dados.limite,
      diaFechamento: dados.diaFechamento,
      diaVencimento: dados.diaVencimento,
    })
    .returning({ id: conta.id });
  if (!criado) throw new Error('Cartão não criado.');
  const ajuste = { usuarioId, contaId: criado.id, tipo: 'ajuste' as const, data: hoje, efetivado: true };
  const linhas: (typeof lancamento.$inferInsert)[] = [];
  if (dados.faltaPagarDaFechada && dados.faltaPagarDaFechada > 0) {
    linhas.push({ ...ajuste, descricao: 'Saldo da fatura ao cadastrar o cartão', valor: -dados.faltaPagarDaFechada, fatura: ultimaFaturaFechada(dados, hoje) });
  }
  if (dados.gastosDaAtual && dados.gastosDaAtual > 0) {
    linhas.push({ ...ajuste, descricao: 'Compras de antes do cadastro do cartão', valor: -dados.gastosDaAtual, fatura: faturaAtual(dados, hoje) });
  }
  for (const compra of dados.parceladas ?? []) {
    linhas.push(...linhasDaCompraParceladaAntiga({ usuarioId, hoje }, { id: criado.id, ...dados }, compra));
  }
  if (linhas.length > 0) await tx.insert(lancamento).values(linhas);
  return criado.id;
}

export interface EdicaoDeConta {
  nome: string;
  cor: Cor;
  tipo?: Exclude<TipoDeConta, 'cartao_credito'>;
  cartao?: CicloDoCartao & { limite: number };
}

/**
 * Mudar o dia de fechamento vale para compras novas. As compras já lançadas continuam
 * na fatura em que estavam, que é o que o banco faz.
 */
export async function editarConta(escopo: Escopo, id: string, dados: EdicaoDeConta): Promise<void> {
  const atual = await obterConta(escopo, id);
  if (atual.cartao && dados.cartao) validarCiclo(dados.cartao);
  await escopo.tx
    .update(conta)
    .set({
      nome: dados.nome,
      cor: dados.cor,
      ...(atual.cartao
        ? dados.cartao && {
            limite: dados.cartao.limite,
            diaFechamento: dados.cartao.diaFechamento,
            diaVencimento: dados.cartao.diaVencimento,
          }
        : dados.tipo && { tipo: dados.tipo }),
    })
    .where(and(eq(conta.id, id), eq(conta.usuarioId, escopo.usuarioId)));
}

/**
 * Arquivada, a conta sai da projeção, do painel e dos formulários, e não recebe mais
 * pagamentos. Por isso só se arquiva o que não tem mais dinheiro a acompanhar: conta
 * zerada, cartão sem nada a pagar (parcelas futuras incluídas), sem conta fixa ativa e
 * sem lançamento pendente.
 */
export async function definirArquivamento(escopo: Escopo, id: string, arquivada: boolean): Promise<void> {
  const { tx, usuarioId, hoje } = escopo;
  const c = await obterConta(escopo, id);
  if (arquivada) {
    // Na conta, o saldo é o de hoje, como a tela mostra; o efetivado com data futura ainda pesa
    // na projeção, como o pendente. No cartão, as parcelas futuras nascem efetivadas e são dívida.
    const noSaldo = c.cartao ? sql`${lancamento.efetivado}` : sql`${lancamento.efetivado} and ${lancamento.data} <= ${hoje}`;
    const [livro] = await tx
      .select({
        saldo: sql<number>`coalesce(sum(${lancamento.valor}) filter (where ${noSaldo}), 0)`.mapWith(Number),
        pendentes: sql<number>`count(*) filter (where not (${noSaldo}))`.mapWith(Number),
      })
      .from(lancamento)
      .where(and(eq(lancamento.contaId, id), eq(lancamento.usuarioId, usuarioId)));
    const saldo = livro?.saldo ?? 0;
    // Sem o valor: a recusa aparece mesmo com "Ocultar valores" ligado.
    if (c.cartao && saldo < 0) {
      throw new ErroDeNegocio('Este cartão ainda tem valores a pagar, contando as parcelas futuras. Registre o pagamento antes de arquivar.');
    }
    // Crédito de pagamento a mais ou de estorno também é dinheiro: arquivar o tiraria do patrimônio e da projeção.
    if (c.cartao && saldo > 0) {
      throw new ErroDeNegocio(
        'Este cartão tem crédito, de um pagamento a mais ou de um estorno. Use o crédito em compras ou devolva-o para uma conta em "Devolver crédito", na página do cartão, antes de arquivar.',
      );
    }
    if (!c.cartao && saldo !== 0) {
      throw new ErroDeNegocio('Esta conta ainda tem saldo. Transfira o dinheiro ou acerte o saldo antes de arquivar.');
    }
    const [serie] = await tx
      .select({ descricao: recorrencia.descricao })
      .from(recorrencia)
      .where(
        and(
          eq(recorrencia.contaId, id),
          eq(recorrencia.usuarioId, usuarioId),
          eq(recorrencia.situacao, 'ativa'),
          or(isNull(recorrencia.fim), gte(recorrencia.fim, hoje)),
        ),
      )
      .limit(1);
    const este = c.cartao ? 'este cartão' : 'esta conta';
    if (serie) {
      throw new ErroDeNegocio(`A conta fixa ${serie.descricao} usa ${este}. Encerre essa conta fixa ou mude a conta dela antes de arquivar.`);
    }
    if (livro && livro.pendentes > 0) {
      throw new ErroDeNegocio(
        c.cartao
          ? // Compra no cartão não é marcada como paga: a data decide, e quem paga é a fatura.
            'Há lançamentos com data futura neste cartão, como compras ou pagamentos agendados. Espere a data chegar, exclua ou mude a data deles antes de arquivar.'
          : // Marcar como pago não resolve o de data futura: efetivado, ele continua fora do saldo de hoje.
            'Há lançamentos a pagar, a receber ou com data futura nesta conta. Exclua ou mude a conta deles antes de arquivar. Os que vencem até hoje também podem ser marcados como pagos ou recebidos.',
      );
    }
  }
  await tx
    .update(conta)
    .set({ arquivada })
    .where(and(eq(conta.id, id), eq(conta.usuarioId, usuarioId)));
}

/**
 * Excluir apaga a conta e todos os lançamentos dela. Transferências com outras contas
 * impedem a exclusão: apagar uma perna mudaria o saldo da outra conta sem aviso. Meta
 * guardada na conta também impede: sem conta, ela passaria a descontar do livre para gastar.
 */
export async function excluirConta(escopo: Escopo, id: string): Promise<void> {
  const { tx, usuarioId } = escopo;
  await obterConta(escopo, id);
  const [guardada] = await tx
    .select({ nome: meta.nome })
    .from(meta)
    .where(and(eq(meta.contaId, id), eq(meta.usuarioId, usuarioId)))
    .limit(1);
  if (guardada) {
    throw new ErroDeNegocio(`A meta ${guardada.nome} está guardada nesta conta. Mude a conta da meta ou exclua a meta antes de excluir esta conta.`);
  }
  const [transferencia] = await tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(eq(lancamento.contaId, id), eq(lancamento.usuarioId, usuarioId), eq(lancamento.tipo, 'transferencia')))
    .limit(1);
  if (transferencia) {
    throw new ErroDeNegocio(
      'Esta conta tem transferências com outras contas. Arquive-a em vez de excluir, para não alterar o saldo delas.',
    );
  }
  const daConta = tx.select({ id: lancamento.id }).from(lancamento).where(eq(lancamento.contaId, id));
  const [estornoDeFora] = await tx
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(and(eq(lancamento.usuarioId, usuarioId), ne(lancamento.contaId, id), inArray(lancamento.estornoDeId, daConta)))
    .limit(1);
  if (estornoDeFora) {
    throw new ErroDeNegocio(
      'Uma compra desta conta tem estorno lançado em outra conta. Exclua o estorno ou mude a compra de volta para a conta dele antes de excluir esta.',
    );
  }
  // Estornos apontam para a compra original; saem primeiro para a chave estrangeira permitir.
  await tx
    .delete(lancamento)
    .where(and(eq(lancamento.contaId, id), eq(lancamento.usuarioId, usuarioId), sql`${lancamento.estornoDeId} is not null`));
  await tx.delete(lancamento).where(and(eq(lancamento.contaId, id), eq(lancamento.usuarioId, usuarioId)));
  // Uma série que mudou para esta conta deixou ocorrências na conta anterior: elas ficam lá, desligadas da série.
  const series = tx.select({ id: recorrencia.id }).from(recorrencia).where(eq(recorrencia.contaId, id));
  await tx
    .update(lancamento)
    .set({ recorrenciaId: null, dataPrevista: null })
    .where(and(eq(lancamento.usuarioId, usuarioId), inArray(lancamento.recorrenciaId, series)));
  await tx.delete(recorrencia).where(and(eq(recorrencia.contaId, id), eq(recorrencia.usuarioId, usuarioId)));
  await tx.delete(conta).where(and(eq(conta.id, id), eq(conta.usuarioId, usuarioId)));
}
