import 'server-only';
import { type SQLWrapper, and, asc, eq, getTableColumns, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { faturaDaCompra } from '@/dominio/cartao';
import { diferencaEmDias, ehDataValida } from '@/dominio/datas';
import { MAXIMO_DE_TRANSACOES, type TransacaoImportada, ehTransacaoValida } from '@/dominio/importacao/arquivo';
import { gerarCsvDeLancamentos } from '@/dominio/importacao/exportacao';
import {
  categoria,
  conta,
  divida,
  lancamento,
  meta,
  movimentoDeMeta,
  orcamento,
  preferencia,
  recorrencia,
} from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio, naoEncontrado } from '../erros';
import { exigirCategoria } from './categorias';
import { type Conta, obterConta } from './contas';

// Importação

/**
 * Crédito em cartão (pagamento da fatura, estorno) não entra pela importação: o pagamento é
 * uma transferência da conta para o cartão, e receita em cartão contaria dinheiro que não entrou.
 * Prevista é a transação que casa com um lançamento pendente da conta (uma conta fixa, por
 * exemplo): importá-la efetiva o pendente, em vez de criar outro lançamento.
 */
export type SituacaoNaImportacao = 'nova' | 'prevista' | 'duplicada' | 'credito_no_cartao';

export interface TransacaoNaPrevia extends TransacaoImportada {
  situacao: SituacaoNaImportacao;
}

/** As transações voltam do navegador entre a prévia e a confirmação; por isso são conferidas de novo aqui. */
async function contaParaImportar(escopo: Escopo, contaId: string, transacoes: TransacaoImportada[]): Promise<Conta> {
  if (transacoes.length === 0) throw new ErroDeNegocio('O arquivo não tem transações para importar.');
  if (transacoes.length > MAXIMO_DE_TRANSACOES) {
    throw new ErroDeNegocio(`Importe no máximo ${MAXIMO_DE_TRANSACOES.toLocaleString('pt-BR')} transações por vez.`);
  }
  if (!transacoes.every(ehTransacaoValida)) throw new ErroDeNegocio('Os dados da importação vieram alterados. Envie o arquivo de novo.');
  const c = await obterConta(escopo, contaId);
  if (c.arquivada) throw new ErroDeNegocio(`A conta ${c.nome} está arquivada. Reative-a para importar nela.`);
  return c;
}

const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const chave = (t: { data: string; valor: number; descricao: string }) => `${t.data}|${t.valor}|${normalizar(t.descricao)}`;
// A descrição de uma transferência é escrita pelo app ("Pagamento da fatura de dezembro") e nunca bate com a do banco.
const chaveDeTransferencia = (t: { data: string; valor: number }) => `transferencia|${t.data}|${t.valor}`;
// Só a linha do banco com cara de transferência casa com uma: compra no débito de mesmo valor no mesmo dia
// não some. "PAG*" é o prefixo da maquininha do PagSeguro, não um pagamento.
const PARECE_TRANSFERENCIA =
  /\b(pix|ted|doc|transf|transferencia|pagamento|pagto|pgto|pag(?! ?\*)|fatura|boleto|aplic|aplicacao|resgate|saque|deposito)\b/;
// O pagamento de fatura só casa com linha que fale dela: um PIX de compra do mesmo valor no mesmo dia não o leva.
const PARECE_FATURA = /\b(fatura|fat|cartao)\b/;
// No cartão, a única transferência que sai é a devolução de crédito, que o banco descreve como devolução ou saldo credor.
const PARECE_DEVOLUCAO = /\b(devol\w*|credor)\b/;

interface Existente {
  id: string;
  data: string;
  valor: number;
  descricao: string;
  idExterno: string | null;
  efetivado: boolean;
  transferenciaId: string | null;
  importadoData: string | null;
  importadoValor: number | null;
  pagamentoDeFatura: boolean;
}

type Marcada = TransacaoNaPrevia & { pendente?: Existente };

/**
 * Há banco que numera o FITID por arquivo, e a cobrança do mês seguinte pode repetir FITID e
 * descrição. Por isso o FITID igual só basta com a data e o valor que o arquivo trouxe na
 * importação, que valem mesmo depois de a pessoa renomear e corrigir o lançamento. O importado
 * antes de guardá-los segue a regra antiga: mesma data e mesmo valor (pode ter renomeado) ou mesma
 * descrição até uma semana de distância (pode ter corrigido a data ou o valor).
 */
const mesmaTransacao = (e: Existente, t: TransacaoImportada) =>
  e.importadoData !== null
    ? e.importadoData === t.data && e.importadoValor === t.valor
    : (e.data === t.data && e.valor === t.valor) ||
      (normalizar(e.descricao) === normalizar(t.descricao) && Math.abs(diferencaEmDias(e.data, t.data)) <= 7);

/** O que a conferência e a importação leem: os lançamentos da conta no período do arquivo e os de mesmo FITID. */
function lidosNaConferencia(usuarioId: string, contaId: string, transacoes: TransacaoImportada[]) {
  const datas = transacoes.map((t) => t.data).sort();
  const ids = transacoes.flatMap((t) => (t.idExterno ? [t.idExterno] : []));
  return and(
    eq(lancamento.usuarioId, usuarioId),
    eq(lancamento.contaId, contaId),
    or(and(gte(lancamento.data, datas[0]!), lte(lancamento.data, datas.at(-1)!)), ids.length ? inArray(lancamento.idExterno, ids) : undefined),
  );
}

/**
 * Bytes que uma leitura tira do banco, para o teto diário do app contar antes de ler (limitarBytesLidos). O Postgres
 * manda cada linha com 7 bytes de cabeçalho e cada campo como texto, com 4 bytes de tamanho; row(campos)::text tem os
 * mesmos textos, com aspas quando precisa, mais parênteses e vírgulas (n + 1 bytes): por linha, faltam no máximo
 * 3n + 6. Os 1.000 bytes por consulta cobrem a descrição das colunas. Conferido contra o protocolo em dados.test.ts.
 */
const bytesDasLinhas = (campos: SQLWrapper[]) =>
  sql<number>`1000 + coalesce(sum(octet_length(row(${sql.join(campos, sql`, `)})::text) + ${3 * campos.length + 6}), 0)`.mapWith(Number);

const lidosDeCadaLancamento = {
  id: lancamento.id,
  data: lancamento.data,
  valor: lancamento.valor,
  descricao: lancamento.descricao,
  idExterno: lancamento.idExterno,
  efetivado: lancamento.efetivado,
  transferenciaId: lancamento.transferenciaId,
  importadoData: lancamento.importadoData,
  importadoValor: lancamento.importadoValor,
  // Entrar no cartão separa o pagamento da devolução de crédito, que sai dele. Coluna sem interpolar: no select o Drizzle omite a tabela e ela viraria a de o.
  pagamentoDeFatura: sql<boolean>`exists (
    select 1 from lancamento o where o.transferencia_id = lancamento.transferencia_id and o.fatura is not null and o.valor > 0
  )`,
};

/**
 * Quantos bytes a conferência ou a importação deste arquivo vão ler: um arquivo com duas datas distantes traz todos os
 * lançamentos da conta.
 */
export async function bytesDaConferencia(escopo: Escopo, dados: { contaId: string; transacoes: TransacaoImportada[] }): Promise<number> {
  const c = await contaParaImportar(escopo, dados.contaId, dados.transacoes);
  const [linha] = await escopo.tx
    .select({ bytes: bytesDasLinhas(Object.values(lidosDeCadaLancamento)) })
    .from(lancamento)
    .where(lidosNaConferencia(escopo.usuarioId, c.id, dados.transacoes));
  return linha?.bytes ?? 0;
}

/**
 * Cada lançamento da conta absorve no máximo uma transação do arquivo, então duas compras
 * iguais no mesmo dia continuam sendo duas. Primeiro casa o FITID; depois data, valor e
 * descrição, que pegam o lançamento digitado à mão e o banco que troca o FITID a cada download.
 * Transferência casa por data e valor, e só com linha de PIX, TED, pagamento e afins; o pagamento
 * de fatura, só com linha que fale de fatura ou cartão, e essa linha o prefere a outra transferência.
 */
async function marcar({ tx, usuarioId }: Escopo, c: Conta, transacoes: TransacaoImportada[]): Promise<Marcada[]> {
  const existentes: Existente[] = await tx
    .select(lidosDeCadaLancamento)
    .from(lancamento)
    .where(lidosNaConferencia(usuarioId, c.id, transacoes));

  const chaveDe = (e: Existente) => (e.transferenciaId ? chaveDeTransferencia(e) : chave(e));
  // Efetivados primeiro: havendo um igual já pago e outro pendente, a transação é a já paga.
  existentes.sort((a, b) => Number(b.efetivado) - Number(a.efetivado));
  const livres = new Map<string, Existente[]>();
  for (const e of existentes) livres.set(chaveDe(e), [...(livres.get(chaveDe(e)) ?? []), e]);
  const retirar = (e: Existente) => {
    const lista = livres.get(chaveDe(e))!;
    if (lista.includes(e)) lista.splice(lista.indexOf(e), 1);
  };
  const casar = (t: TransacaoImportada, e: Existente | undefined): Marcada =>
    !e ? { ...t, situacao: 'nova' } : e.efetivado ? { ...t, situacao: 'duplicada' } : { ...t, situacao: 'prevista', pendente: e };
  const porId = new Map(existentes.flatMap((e) => (e.idExterno ? [[e.idExterno, e] as const] : [])));
  const idsVistos = new Set<string>();

  const pelaIdentificacao = transacoes.map((t): Marcada | TransacaoImportada => {
    if (c.cartao && t.valor > 0) return { ...t, situacao: 'credito_no_cartao' };
    if (!t.idExterno) return t;
    if (idsVistos.has(t.idExterno)) return { ...t, situacao: 'duplicada' };
    idsVistos.add(t.idExterno);
    const existente = porId.get(t.idExterno);
    if (!existente) return t;
    // Outra transação com o mesmo FITID entra sem ele, que o índice único da conta recusaria.
    if (!mesmaTransacao(existente, t)) return { ...t, idExterno: null };
    retirar(existente);
    return casar(t, existente);
  });
  const transferencia = (t: TransacaoImportada) => {
    const descricao = normalizar(t.descricao);
    if (!PARECE_TRANSFERENCIA.test(descricao) && !(c.cartao && PARECE_DEVOLUCAO.test(descricao))) return undefined;
    const lista = livres.get(chaveDeTransferencia(t)) ?? [];
    const achado =
      (PARECE_FATURA.test(descricao) ? lista.find((e) => e.pagamentoDeFatura) : undefined) ??
      lista.find((e) => !e.pagamentoDeFatura);
    if (achado) retirar(achado);
    return achado;
  };
  return pelaIdentificacao.map((t) => ('situacao' in t ? t : casar(t, livres.get(chave(t))?.shift() ?? transferencia(t))));
}

export async function prepararImportacao(
  escopo: Escopo,
  dados: { contaId: string; transacoes: TransacaoImportada[] },
): Promise<TransacaoNaPrevia[]> {
  const c = await contaParaImportar(escopo, dados.contaId, dados.transacoes);
  return (await marcar(escopo, c, dados.transacoes)).map(({ pendente: _, ...t }) => t);
}

export interface ConfirmacaoDeImportacao {
  contaId: string;
  transacoes: TransacaoImportada[];
  categoriaDeDespesaId: string;
  categoriaDeReceitaId: string;
}

/**
 * Grava as novas, efetivadas e com o mesmo lote, para a importação poder ser desfeita de uma
 * vez, e efetiva os pendentes que as previstas confirmam (as duas pernas, numa transferência).
 */
export async function confirmarImportacao(
  escopo: Escopo,
  dados: ConfirmacaoDeImportacao,
): Promise<{ loteId: string; importadas: number; efetivadas: number }> {
  const { tx, usuarioId } = escopo;
  const c = await contaParaImportar(escopo, dados.contaId, dados.transacoes);
  const marcadas = await marcar(escopo, c, dados.transacoes);
  const novas = marcadas.filter((t) => t.situacao === 'nova');
  const pendentes = marcadas.flatMap((t) => (t.pendente ? [t.pendente] : []));
  if (pendentes.length > 0) {
    const transferencias = pendentes.flatMap((p) => (p.transferenciaId ? [p.transferenciaId] : []));
    await tx
      .update(lancamento)
      .set({ efetivado: true, atualizadoEm: new Date() })
      .where(
        and(
          eq(lancamento.usuarioId, usuarioId),
          or(
            inArray(lancamento.id, pendentes.map((p) => p.id)),
            transferencias.length ? inArray(lancamento.transferenciaId, transferencias) : undefined,
          ),
        ),
      );
  }
  if (novas.some((t) => t.valor < 0)) await exigirCategoria(escopo, dados.categoriaDeDespesaId, 'despesa');
  if (novas.some((t) => t.valor > 0)) await exigirCategoria(escopo, dados.categoriaDeReceitaId, 'receita');

  const loteId = crypto.randomUUID();
  const linhas = novas.map((t) => ({
    usuarioId,
    contaId: c.id,
    tipo: t.valor > 0 ? ('receita' as const) : ('despesa' as const),
    descricao: t.descricao,
    valor: t.valor,
    data: t.data,
    efetivado: true,
    categoriaId: t.valor > 0 ? dados.categoriaDeReceitaId : dados.categoriaDeDespesaId,
    fatura: c.cartao ? faturaDaCompra(c.cartao, t.data) : null,
    idExterno: t.idExterno,
    loteDeImportacao: loteId,
    importadoData: t.data,
    importadoValor: t.valor,
  }));

  let importadas = 0;
  // Em blocos: 5.000 linhas num comando só chegariam perto do limite de 65.535 parâmetros do Postgres.
  for (let i = 0; i < linhas.length; i += 1000) {
    const gravadas = await tx
      .insert(lancamento)
      .values(linhas.slice(i, i + 1000))
      .onConflictDoNothing()
      .returning({ id: lancamento.id });
    importadas += gravadas.length;
  }
  return { loteId, importadas, efetivadas: pendentes.length };
}

/** Apaga o lote e os estornos ligados aos lançamentos dele, como na exclusão de um lançamento. */
export async function desfazerImportacao({ tx, usuarioId }: Escopo, loteId: string): Promise<number> {
  const doLote = and(eq(lancamento.usuarioId, usuarioId), eq(lancamento.loteDeImportacao, loteId));
  await tx
    .delete(lancamento)
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        inArray(lancamento.estornoDeId, tx.select({ id: lancamento.id }).from(lancamento).where(doLote)),
      ),
    );
  const apagados = await tx.delete(lancamento).where(doLote).returning({ id: lancamento.id });
  if (apagados.length === 0) naoEncontrado('essa importação');
  return apagados.length;
}

// Exportação

function semUsuario<T extends { usuarioId: string }>(linhas: T[]): Omit<T, 'usuarioId'>[] {
  return linhas.map(({ usuarioId: _, ...resto }) => resto);
}

/** Portabilidade (LGPD, art. 18, V): tudo o que o usuário cadastrou, sem as tabelas de autenticação. */
export async function exportarDados({ tx, usuarioId }: Escopo) {
  return {
    contas: semUsuario(await tx.select().from(conta).where(eq(conta.usuarioId, usuarioId))),
    categorias: semUsuario(await tx.select().from(categoria).where(eq(categoria.usuarioId, usuarioId))),
    lancamentos: semUsuario(
      await tx
        .select()
        .from(lancamento)
        .where(eq(lancamento.usuarioId, usuarioId))
        .orderBy(asc(lancamento.data), asc(lancamento.criadoEm)),
    ),
    contasFixas: semUsuario(await tx.select().from(recorrencia).where(eq(recorrencia.usuarioId, usuarioId))),
    dividas: semUsuario(await tx.select().from(divida).where(eq(divida.usuarioId, usuarioId))),
    metas: semUsuario(await tx.select().from(meta).where(eq(meta.usuarioId, usuarioId))),
    movimentosDeMetas: semUsuario(await tx.select().from(movimentoDeMeta).where(eq(movimentoDeMeta.usuarioId, usuarioId))),
    orcamentos: semUsuario(await tx.select().from(orcamento).where(eq(orcamento.usuarioId, usuarioId))),
    preferencias: semUsuario(await tx.select().from(preferencia).where(eq(preferencia.usuarioId, usuarioId)))[0] ?? null,
  };
}

const doPeriodo = (usuarioId: string, periodo: { de: string; ate: string }) =>
  and(eq(lancamento.usuarioId, usuarioId), gte(lancamento.data, periodo.de), lte(lancamento.data, periodo.ate));

const colunasDoCsv = {
  data: lancamento.data,
  descricao: lancamento.descricao,
  valor: lancamento.valor,
  tipo: lancamento.tipo,
  conta: conta.nome,
  categoria: categoria.nome,
  efetivado: lancamento.efetivado,
  fatura: lancamento.fatura,
  observacoes: lancamento.observacoes,
};

/**
 * Quantos bytes a exportação vai ler, para o teto diário do app contar antes: as tabelas de exportarDados inteiras
 * (JSON) ou os lançamentos do período com os nomes da conta e da categoria (CSV). Cada tabela conta, e não só os
 * lançamentos: categorias, metas e movimentos também crescem sem limite de quantidade.
 */
export async function bytesDaExportacao({ tx, usuarioId }: Escopo, periodo?: { de: string; ate: string }): Promise<number> {
  if (periodo) {
    const [linha] = await tx
      .select({ bytes: bytesDasLinhas(Object.values(colunasDoCsv)) })
      .from(lancamento)
      .innerJoin(conta, eq(conta.id, lancamento.contaId))
      .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
      .where(doPeriodo(usuarioId, periodo));
    return linha?.bytes ?? 0;
  }
  let bytes = 0;
  for (const tabela of [conta, categoria, lancamento, recorrencia, divida, meta, movimentoDeMeta, orcamento, preferencia]) {
    const [linha] = await tx
      .select({ bytes: bytesDasLinhas(Object.values(getTableColumns(tabela))) })
      .from(tabela)
      .where(eq(tabela.usuarioId, usuarioId));
    bytes += linha?.bytes ?? 0;
  }
  return bytes;
}

/** Todos os lançamentos do período, as duas pernas de cada transferência, na ordem do extrato. */
export async function exportarLancamentosCsv({ tx, usuarioId }: Escopo, periodo: { de: string; ate: string }): Promise<string> {
  if (!ehDataValida(periodo.de) || !ehDataValida(periodo.ate) || periodo.de > periodo.ate) {
    throw new ErroDeNegocio('Escolha um período válido.');
  }
  const linhas = await tx
    .select(colunasDoCsv)
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(doPeriodo(usuarioId, periodo))
    .orderBy(asc(lancamento.data), asc(lancamento.criadoEm));
  return gerarCsvDeLancamentos(linhas);
}
