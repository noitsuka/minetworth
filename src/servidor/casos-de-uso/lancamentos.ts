import 'server-only';
import { and, desc, eq, getTableColumns, gte, ilike, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { faturaDaCompra } from '@/dominio/cartao';
import { adicionarMeses, inicioDoMes, mesesEntre, separarData } from '@/dominio/datas';
import { distribuirParcelas } from '@/dominio/dinheiro';
import type { FormaDePagamento, TipoDeConta } from '@/dominio/contas';
import type { Frequencia } from '@/dominio/recorrencia';
import { categoria, conta, lancamento } from '../banco/esquema';
import type { Escopo } from '../banco/transacao';
import { ErroDeNegocio, naoEncontrado } from '../erros';
import { exigirCategoria, type TipoDeCategoria } from './categorias';
import { type Conta, obterConta } from './contas';
import { criarRecorrencia } from './recorrencias';

export type Lancamento = typeof lancamento.$inferSelect;

/** Maior número de parcelas aceito num lançamento (carnês e financiamentos longos). */
export const MAXIMO_DE_PARCELAS = 480;

export function exigirContaAtiva(c: Conta): void {
  if (c.arquivada) throw new ErroDeNegocio(`A conta ${c.nome} está arquivada. Reative-a para lançar nela.`);
}

/** O usuário pode mover uma compra para a fatura anterior ou para as duas seguintes, como o banco às vezes faz. */
function faturaEscolhida(c: Conta, dataCompra: string, escolhida: string | null): string {
  if (!c.cartao) throw new Error('Fatura pedida para uma conta que não é cartão.');
  const calculada = faturaDaCompra(c.cartao, dataCompra);
  if (!escolhida) return calculada;
  const distancia = mesesEntre(calculada, escolhida);
  if (separarData(escolhida).dia !== 1 || distancia < -1 || distancia > 2) {
    throw new ErroDeNegocio('Escolha uma fatura próxima da data da compra.');
  }
  return escolhida;
}

export async function obterLancamento({ tx, usuarioId }: Escopo, id: string): Promise<Lancamento> {
  const [linha] = await tx
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.id, id), eq(lancamento.usuarioId, usuarioId)));
  return linha ?? naoEncontrado('esse lançamento');
}

// Consulta

export interface FiltroDeLancamentos {
  de: string;
  ate: string;
  contaId?: string;
  categoriaId?: string;
  tipo?: 'receita' | 'despesa' | 'transferencia';
  situacao?: 'efetivados' | 'pendentes';
  busca?: string;
  limite?: number;
}

export interface LancamentoDetalhado extends Lancamento {
  conta: { nome: string; tipo: TipoDeConta; cor: string };
  categoria: { nome: string; cor: string } | null;
  /** Na transferência, a conta do outro lado. */
  contraparte: { id: string; nome: string; tipo: TipoDeConta } | null;
}

export async function listarLancamentos(
  { tx, usuarioId }: Escopo,
  filtro: FiltroDeLancamentos,
): Promise<LancamentoDetalhado[]> {
  const busca = filtro.busca?.trim().replace(/[\\%_]/g, (c) => `\\${c}`);

  const linhas = await tx
    .select({
      ...getTableColumns(lancamento),
      contaNome: conta.nome,
      contaTipo: conta.tipo,
      contaCor: conta.cor,
      categoriaNome: categoria.nome,
      categoriaCor: categoria.cor,
    })
    .from(lancamento)
    .innerJoin(conta, eq(conta.id, lancamento.contaId))
    .leftJoin(categoria, eq(categoria.id, lancamento.categoriaId))
    .where(
      and(
        eq(lancamento.usuarioId, usuarioId),
        gte(lancamento.data, filtro.de),
        lte(lancamento.data, filtro.ate),
        filtro.contaId
          ? eq(lancamento.contaId, filtro.contaId)
          : // Sem filtro de conta, cada transferência aparece uma vez, pela perna que sai.
            or(ne(lancamento.tipo, 'transferencia'), sql`${lancamento.valor} < 0`),
        filtro.categoriaId ? eq(lancamento.categoriaId, filtro.categoriaId) : undefined,
        filtro.tipo ? eq(lancamento.tipo, filtro.tipo) : undefined,
        // Compra no cartão não fica pendente: quem paga é a fatura, como no "A pagar" do painel.
        filtro.situacao === 'efetivados' ? eq(lancamento.efetivado, true) : undefined,
        filtro.situacao === 'pendentes' ? and(eq(lancamento.efetivado, false), isNull(lancamento.fatura)) : undefined,
        busca ? ilike(lancamento.descricao, `%${busca}%`) : undefined,
      ),
    )
    .orderBy(desc(lancamento.data), desc(lancamento.criadoEm), desc(lancamento.id))
    .limit(Math.min(filtro.limite ?? 500, 2000));

  // A outra perna de cada transferência, numa segunda consulta só com os ids da página.
  const transferencias = [...new Set(linhas.map((l) => l.transferenciaId).filter((id): id is string => id !== null))];
  const pernas = transferencias.length
    ? await tx
        .select({ transferenciaId: lancamento.transferenciaId, id: lancamento.id, contaId: conta.id, nome: conta.nome, tipo: conta.tipo })
        .from(lancamento)
        .innerJoin(conta, eq(conta.id, lancamento.contaId))
        .where(and(eq(lancamento.usuarioId, usuarioId), inArray(lancamento.transferenciaId, transferencias)))
    : [];

  return linhas.map(({ contaNome, contaTipo, contaCor, categoriaNome, categoriaCor, ...l }) => {
    const outra = l.transferenciaId ? pernas.find((p) => p.transferenciaId === l.transferenciaId && p.id !== l.id) : undefined;
    return {
      ...l,
      conta: { nome: contaNome, tipo: contaTipo, cor: contaCor },
      categoria: categoriaNome && categoriaCor ? { nome: categoriaNome, cor: categoriaCor } : null,
      contraparte: outra ? { id: outra.contaId, nome: outra.nome, tipo: outra.tipo } : null,
    };
  });
}

// Receitas e despesas

export interface NovoLancamento {
  tipo: TipoDeCategoria;
  descricao: string;
  /** Valor total, positivo. Parcelado, é dividido entre as parcelas. */
  valor: number;
  data: string;
  contaId: string;
  categoriaId: string;
  /** Pago ou recebido. No cartão é ignorado: a compra existe a partir da data dela. */
  efetivado: boolean;
  formaDePagamento: FormaDePagamento | null;
  parcelas: number;
  /** Só no cartão, para mover a compra de fatura. */
  fatura: string | null;
  observacoes: string | null;
  etiquetas: string[];
  dividaId?: string | null;
  /** Ocorrência de uma conta fixa gravada fora da geração da série (uma parcela só). */
  recorrenciaId?: string | null;
}

/**
 * Compra parcelada no cartão: cada parcela vai para uma fatura seguida e todas ocupam o
 * limite desde a compra. Parcelado em conta (carnê, boleto): a primeira parcela segue a
 * escolha de pago ou pendente e as demais ficam pendentes, uma por mês.
 */
export async function registrarLancamento(escopo: Escopo, dados: NovoLancamento): Promise<string[]> {
  const { tx, usuarioId, hoje } = escopo;
  const destino = await obterConta(escopo, dados.contaId);
  exigirContaAtiva(destino);
  await exigirCategoria(escopo, dados.categoriaId, dados.tipo);

  if (!Number.isInteger(dados.parcelas) || dados.parcelas < 1 || dados.parcelas > MAXIMO_DE_PARCELAS) {
    throw new ErroDeNegocio(`Escolha de 1 a ${MAXIMO_DE_PARCELAS} parcelas.`);
  }
  const cartao = destino.cartao;
  if (cartao && dados.tipo === 'receita') {
    throw new ErroDeNegocio('Receitas entram em contas. Para um crédito na fatura, use "Estornar" na compra.');
  }

  const sinal = dados.tipo === 'despesa' ? -1 : 1;
  const parcelamentoId = dados.parcelas > 1 ? crypto.randomUUID() : null;
  const primeiraFatura = cartao ? faturaEscolhida(destino, dados.data, dados.fatura) : null;
  const diaDaCompra = separarData(dados.data).dia;

  const linhas = distribuirParcelas(dados.valor, dados.parcelas).map((valor, i) => ({
    usuarioId,
    contaId: destino.id,
    tipo: dados.tipo,
    descricao: dados.descricao,
    valor: sinal * valor,
    data: adicionarMeses(dados.data, i, diaDaCompra),
    efetivado: cartao ? dados.data <= hoje : i === 0 && dados.efetivado,
    categoriaId: dados.categoriaId,
    formaDePagamento: cartao ? null : dados.formaDePagamento,
    fatura: primeiraFatura ? adicionarMeses(primeiraFatura, i) : null,
    parcelamentoId,
    parcela: parcelamentoId ? i + 1 : null,
    totalDeParcelas: parcelamentoId ? dados.parcelas : null,
    dividaId: dados.dividaId ?? null,
    recorrenciaId: dados.recorrenciaId ?? null,
    dataPrevista: dados.recorrenciaId ? dados.data : null,
    observacoes: dados.observacoes,
    etiquetas: dados.etiquetas,
  }));

  const criados = await tx.insert(lancamento).values(linhas).returning({ id: lancamento.id });
  return criados.map((c) => c.id);
}

/**
 * "Repetir" no formulário de lançamento cria uma conta fixa a partir do lançamento informado.
 * A série só gera ocorrências do mês atual em diante; um lançamento de mês anterior é
 * gravado à parte, já ligado a ela, para não sumir do saldo e do histórico.
 */
export async function registrarComRepeticao(
  escopo: Escopo,
  dados: Omit<NovoLancamento, 'parcelas'>,
  frequencia: Frequencia,
): Promise<string> {
  const doPassado = dados.data < inicioDoMes(escopo.hoje);
  const serieId = await criarRecorrencia(escopo, {
    tipo: dados.tipo,
    descricao: dados.descricao,
    valor: dados.valor,
    contaId: dados.contaId,
    categoriaId: dados.categoriaId,
    formaDePagamento: dados.formaDePagamento,
    frequencia,
    inicio: dados.data,
    fim: null,
    observacoes: dados.observacoes,
    primeiraJaEfetivada: !doPassado && dados.efetivado && dados.data <= escopo.hoje,
  });
  if (doPassado) await registrarLancamento(escopo, { ...dados, parcelas: 1, recorrenciaId: serieId });
  return serieId;
}

export interface EdicaoDeLancamento {
  descricao: string;
  valor: number;
  data: string;
  contaId: string;
  categoriaId: string | null;
  efetivado: boolean;
  formaDePagamento: FormaDePagamento | null;
  fatura: string | null;
  observacoes: string | null;
  etiquetas: string[];
  /** Em compra parcelada, leva descrição, categoria, observações, etiquetas e valor também às parcelas seguintes. */
  aplicarAsProximas?: boolean;
  /** Na transferência, as contas dos dois lados. Sem elas, ficam as gravadas. */
  origemId?: string | null;
  destinoId?: string | null;
}

/** Despesa paga com estorno não volta a pendente: o estorno continuaria no saldo, dinheiro que não existe. */
async function exigirSemEstorno(escopo: Escopo, id: string): Promise<void> {
  if (await totalEstornado(escopo, id)) {
    throw new ErroDeNegocio('Esta despesa tem estorno. Para ela voltar a ficar a pagar, exclua o estorno antes.');
  }
}

/**
 * Corrige um lançamento sem desfazer a consistência: o saldo é recalculado a partir do
 * livro, então basta a linha estar certa. Valor e data mudam só a linha editada; numa
 * transferência, as duas pernas mudam juntas.
 */
export async function editarLancamento(escopo: Escopo, id: string, dados: EdicaoDeLancamento): Promise<void> {
  const { tx, usuarioId, hoje } = escopo;
  const atual = await obterLancamento(escopo, id);

  if (atual.tipo === 'transferencia') {
    return editarTransferencia(escopo, atual, dados);
  }

  const destino = atual.contaId === dados.contaId ? await obterConta(escopo, atual.contaId) : await obterConta(escopo, dados.contaId);
  if (destino.id !== atual.contaId) {
    exigirContaAtiva(destino);
    if (atual.parcelamentoId) throw new ErroDeNegocio('Parcelas não mudam de conta. Exclua a compra e lance de novo.');
    // Compra e estorno ficam na mesma conta: separados, o crédito ficaria onde a compra não está.
    if (atual.estornoDeId) throw new ErroDeNegocio('O estorno fica na mesma conta da compra estornada.');
    if (await totalEstornado(escopo, id)) {
      throw new ErroDeNegocio('Esta compra tem estorno. Para trocar a conta, exclua o estorno, troque a conta e estorne de novo.');
    }
  }
  if (atual.tipo === 'receita' || atual.tipo === 'despesa') {
    if (!dados.categoriaId) throw new ErroDeNegocio('Escolha uma categoria.');
    await exigirCategoria(escopo, dados.categoriaId, atual.tipo);
    if (destino.cartao && atual.tipo === 'receita') throw new ErroDeNegocio('Receitas entram em contas, não em cartões.');
  }

  // A compra parcelada antiga é ajuste com parcelamento: o valor é o da parcela, que sai, como numa compra.
  const valor =
    atual.tipo === 'ajuste' && !atual.parcelamentoId
      ? dados.valor
      : atual.estornoDeId || atual.tipo === 'receita'
        ? Math.abs(dados.valor)
        : -Math.abs(dados.valor);
  const proximas = Boolean(atual.parcelamentoId && atual.parcela && dados.aplicarAsProximas);

  if (atual.estornoDeId) {
    const compra = await obterLancamento(escopo, atual.estornoDeId);
    if (valor > -compra.valor - (await totalEstornado(escopo, compra.id, atual.id))) {
      throw new ErroDeNegocio('O estorno não pode passar do valor da compra que ainda não foi estornado.');
    }
    if (!compra.parcelamentoId && dados.data < compra.data) throw new ErroDeNegocio('A data do estorno não pode ser anterior à da compra.');
  } else if (atual.tipo === 'despesa') {
    // Como em estornarLancamento: o estorno de uma compra que ainda não aconteceu criaria dinheiro.
    if (!atual.parcelamentoId && dados.data !== atual.data) {
      const [primeiro] = await tx
        .select({ data: lancamento.data })
        .from(lancamento)
        .where(and(eq(lancamento.estornoDeId, id), eq(lancamento.usuarioId, usuarioId)))
        .orderBy(lancamento.data)
        .limit(1);
      if (primeiro && (dados.data > hoje || dados.data > primeiro.data)) {
        throw new ErroDeNegocio('Esta compra tem estorno: ela não pode ficar depois de hoje nem depois do estorno. Para mudar a data, exclua o estorno antes.');
      }
    }
    const compras = proximas
      ? (
          await tx
            .select({ id: lancamento.id })
            .from(lancamento)
            .where(and(eq(lancamento.parcelamentoId, atual.parcelamentoId!), eq(lancamento.usuarioId, usuarioId), gte(lancamento.parcela, atual.parcela!)))
        ).map((l) => l.id)
      : [id];
    if ([...(await estornadoPorCompra(escopo, compras)).values()].some((total) => total > -valor)) {
      throw new ErroDeNegocio('O valor não pode ficar menor que os estornos já registrados para esta compra.');
    }
  }

  // A fatura gravada vale enquanto a compra fica na mesma data e no mesmo cartão. Mudou, a
  // fatura é recalculada, mesmo que o formulário reenvie a antiga.
  const mesmaCompra = atual.contaId === destino.id && atual.data === dados.data;
  const escolhida = dados.fatura && (mesmaCompra || dados.fatura !== atual.fatura) ? dados.fatura : null;
  const fatura = destino.cartao
    ? escolhida
      ? faturaEscolhida(destino, dados.data, escolhida)
      : mesmaCompra && atual.fatura
        ? atual.fatura
        : faturaDaCompra(destino.cartao, dados.data)
    : null;
  const efetivado = destino.cartao ? dados.data <= hoje || atual.efetivado : dados.efetivado;
  if (atual.efetivado && !efetivado) await exigirSemEstorno(escopo, id);

  await tx
    .update(lancamento)
    .set({
      descricao: dados.descricao,
      valor,
      data: dados.data,
      contaId: destino.id,
      categoriaId: atual.tipo === 'ajuste' ? null : dados.categoriaId,
      efetivado,
      formaDePagamento: destino.cartao ? null : dados.formaDePagamento,
      fatura,
      observacoes: dados.observacoes,
      etiquetas: dados.etiquetas,
      atualizadoEm: new Date(),
    })
    .where(and(eq(lancamento.id, id), eq(lancamento.usuarioId, usuarioId)));

  // "Esta e as próximas", como nos apps brasileiros: as parcelas anteriores ficam como estavam.
  if (atual.parcelamentoId && atual.parcela && dados.aplicarAsProximas) {
    await tx
      .update(lancamento)
      .set({
        descricao: dados.descricao,
        categoriaId: dados.categoriaId,
        valor,
        observacoes: dados.observacoes,
        etiquetas: dados.etiquetas,
        atualizadoEm: new Date(),
      })
      .where(
        and(
          eq(lancamento.parcelamentoId, atual.parcelamentoId),
          eq(lancamento.usuarioId, usuarioId),
          gte(lancamento.parcela, atual.parcela),
        ),
      );
  }
}

/** Marca como pago (ou recebido) e, opcionalmente, corrige data e valor reais, como numa conta de luz. */
export async function definirEfetivado(
  escopo: Escopo,
  id: string,
  efetivado: boolean,
  correcao: { data?: string; valor?: number } = {},
): Promise<void> {
  const { tx, usuarioId } = escopo;
  const atual = await obterLancamento(escopo, id);
  const c = await obterConta(escopo, atual.contaId);
  if (c.cartao) throw new ErroDeNegocio('Compras no cartão são pagas pela fatura.');
  if (atual.efetivado && !efetivado) await exigirSemEstorno(escopo, id);
  // Pendente, o pagamento devolveria a dívida ao cartão com a fatura ainda paga, e a rotina diária o efetivaria de novo.
  const pernas = atual.transferenciaId && !efetivado ? await pernasDaTransferencia(escopo, atual.transferenciaId) : null;
  if (pernas?.entrada.fatura) {
    throw new ErroDeNegocio('Pagamento de fatura não volta a ficar a pagar: a data diz se ele já foi feito. Para agendar, mude a data; se não houve pagamento, exclua.');
  }
  // A perna da conta numa devolução de crédito não é do cartão, mas mudaria as duas.
  if (pernas?.saida.fatura) {
    throw new ErroDeNegocio('Devolução de crédito do cartão não fica a receber: a data diz quando o dinheiro voltou. Se não houve devolução, exclua.');
  }

  const alvo = atual.transferenciaId ? eq(lancamento.transferenciaId, atual.transferenciaId) : eq(lancamento.id, id);
  await tx
    .update(lancamento)
    .set({
      efetivado,
      ...(correcao.data && { data: correcao.data }),
      ...(correcao.valor && !atual.transferenciaId && { valor: Math.sign(atual.valor) * Math.abs(correcao.valor) }),
      atualizadoEm: new Date(),
    })
    .where(and(alvo, eq(lancamento.usuarioId, usuarioId)));
}

/** Copia um lançamento avulso para hoje. Útil para gastos que se repetem sem data certa. */
export async function duplicarLancamento(escopo: Escopo, id: string): Promise<string> {
  const original = await obterLancamento(escopo, id);
  if (original.tipo !== 'receita' && original.tipo !== 'despesa') {
    throw new ErroDeNegocio('Só receitas e despesas podem ser duplicadas.');
  }
  // O estorno é um crédito gravado como despesa: copiado, viraria uma despesa negativa solta.
  if (original.estornoDeId) throw new ErroDeNegocio('Estornos não podem ser duplicados. Para outro estorno, use "Estornar" na compra.');
  if (!original.categoriaId) throw new Error('Receita ou despesa sem categoria.');
  const [novo] = await registrarLancamento(escopo, {
    tipo: original.tipo,
    descricao: original.descricao,
    valor: Math.abs(original.valor),
    data: escopo.hoje,
    contaId: original.contaId,
    categoriaId: original.categoriaId,
    efetivado: true,
    formaDePagamento: original.formaDePagamento,
    parcelas: 1,
    fatura: null,
    observacoes: original.observacoes,
    etiquetas: original.etiquetas,
  });
  if (!novo) throw new Error('Cópia não criada.');
  return novo;
}

export type AlcanceDaExclusao = 'este' | 'parcelamento';

/**
 * Exclui um lançamento. Transferência sai inteira (as duas pernas). Compra parcelada
 * pode sair inteira ou só a parcela escolhida. Estornos ligados à compra saem com ela.
 */
export async function excluirLancamento(escopo: Escopo, id: string, alcance: AlcanceDaExclusao = 'este'): Promise<number> {
  const { tx, usuarioId } = escopo;
  const atual = await obterLancamento(escopo, id);

  const alvo = atual.transferenciaId
    ? eq(lancamento.transferenciaId, atual.transferenciaId)
    : alcance === 'parcelamento' && atual.parcelamentoId
      ? eq(lancamento.parcelamentoId, atual.parcelamentoId)
      : eq(lancamento.id, id);

  const ids = (
    await tx
      .select({ id: lancamento.id })
      .from(lancamento)
      .where(and(alvo, eq(lancamento.usuarioId, usuarioId)))
  ).map((l) => l.id);

  await tx.delete(lancamento).where(and(inArray(lancamento.estornoDeId, ids), eq(lancamento.usuarioId, usuarioId)));
  const apagados = await tx
    .delete(lancamento)
    .where(and(inArray(lancamento.id, ids), eq(lancamento.usuarioId, usuarioId)))
    .returning({ id: lancamento.id });
  return apagados.length;
}

// Transferências

export interface NovaTransferencia {
  origemId: string;
  destinoId: string;
  valor: number;
  data: string;
  descricao: string;
  efetivado: boolean;
  /** Obrigatória quando o destino é um cartão: a fatura que está sendo paga. */
  fatura: string | null;
}

/**
 * Dinheiro que muda de conta não é receita nem despesa: duas linhas com o mesmo
 * transferenciaId, uma saindo e outra entrando. Pagar a fatura é transferir para o cartão.
 */
export async function registrarTransferencia(escopo: Escopo, dados: NovaTransferencia): Promise<string> {
  const { tx, usuarioId, hoje } = escopo;
  if (dados.origemId === dados.destinoId) throw new ErroDeNegocio('Escolha contas diferentes para origem e destino.');
  const origem = await obterConta(escopo, dados.origemId);
  const destino = await obterConta(escopo, dados.destinoId);
  exigirContaAtiva(origem);
  exigirContaAtiva(destino);
  if (origem.cartao) throw new ErroDeNegocio('Transferências saem de contas, não de cartões.');
  if (destino.cartao && !dados.fatura) throw new Error('Pagamento de cartão sem fatura definida.');

  // Pagamento de fatura acontece na data informada; não existe pagamento "pendente" no cartão.
  const efetivado = destino.cartao ? dados.data <= hoje : dados.efetivado;
  const transferenciaId = crypto.randomUUID();
  const base = { usuarioId, tipo: 'transferencia' as const, descricao: dados.descricao, data: dados.data, efetivado, transferenciaId };
  await tx.insert(lancamento).values([
    { ...base, contaId: origem.id, valor: -dados.valor },
    { ...base, contaId: destino.id, valor: dados.valor, fatura: destino.cartao ? dados.fatura : null },
  ]);
  return transferenciaId;
}

/** As duas pernas de uma transferência: a que sai e a que entra. */
export async function pernasDaTransferencia(
  { tx, usuarioId }: Escopo,
  transferenciaId: string,
): Promise<{ saida: Lancamento; entrada: Lancamento }> {
  const pernas = await tx
    .select()
    .from(lancamento)
    .where(and(eq(lancamento.transferenciaId, transferenciaId), eq(lancamento.usuarioId, usuarioId)));
  const saida = pernas.find((p) => p.valor < 0);
  const entrada = pernas.find((p) => p.valor > 0);
  if (!saida || !entrada) throw new Error('Transferência incompleta.');
  return { saida, entrada };
}

async function editarTransferencia(escopo: Escopo, perna: Lancamento, dados: EdicaoDeLancamento): Promise<void> {
  const { tx, hoje } = escopo;
  const { saida, entrada } = await pernasDaTransferencia(escopo, perna.transferenciaId!);
  // O formulário só oferece contas como origem: salvar tiraria a perna do cartão.
  if ((await obterConta(escopo, saida.contaId)).cartao) {
    throw new ErroDeNegocio('Devolução de crédito do cartão não é editada. Para corrigir, exclua e registre de novo pela página do cartão.');
  }
  const origem = await obterConta(escopo, dados.origemId ?? saida.contaId);
  const destino = await obterConta(escopo, dados.destinoId ?? entrada.contaId);
  if (origem.id === destino.id) throw new ErroDeNegocio('Escolha contas diferentes para origem e destino.');
  if (origem.cartao) throw new ErroDeNegocio('Transferências saem de contas, não de cartões.');
  // A fatura paga é do cartão: trocar o cartão, ou transformar uma transferência em pagamento, pede outra fatura.
  if ((destino.cartao || entrada.fatura) && destino.id !== entrada.contaId) {
    throw new ErroDeNegocio('O cartão de um pagamento de fatura não muda, e uma transferência não vira pagamento. Exclua e registre de novo.');
  }
  if (origem.id !== saida.contaId) exigirContaAtiva(origem);
  if (destino.id !== entrada.contaId) exigirContaAtiva(destino);
  const efetivado = destino.cartao ? dados.data <= hoje : dados.efetivado;
  const comum = { descricao: dados.descricao, data: dados.data, efetivado, observacoes: dados.observacoes, atualizadoEm: new Date() };

  await tx.update(lancamento).set({ ...comum, contaId: origem.id, valor: -Math.abs(dados.valor) }).where(eq(lancamento.id, saida.id));
  // A fatura paga não muda: a edição não abre caminho para pagar uma fatura futura.
  await tx.update(lancamento).set({ ...comum, contaId: destino.id, valor: Math.abs(dados.valor) }).where(eq(lancamento.id, entrada.id));
}

// Correções

/** Acerta o saldo de uma conta para o valor do extrato com um lançamento de ajuste, que não é receita nem despesa. */
export async function ajustarSaldo(escopo: Escopo, contaId: string, saldoReal: number): Promise<number> {
  const { tx, usuarioId, hoje } = escopo;
  const c = await obterConta(escopo, contaId);
  if (c.cartao) throw new ErroDeNegocio('O saldo do cartão vem das compras e pagamentos; ajuste as faturas.');
  const [linha] = await tx
    .select({ saldo: sql<number>`coalesce(sum(${lancamento.valor}), 0)`.mapWith(Number) })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.contaId, contaId),
        eq(lancamento.usuarioId, usuarioId),
        eq(lancamento.efetivado, true),
        lte(lancamento.data, hoje),
      ),
    );
  const diferenca = saldoReal - (linha?.saldo ?? 0);
  if (diferenca !== 0) {
    await tx.insert(lancamento).values({
      usuarioId,
      contaId,
      tipo: 'ajuste',
      descricao: 'Ajuste de saldo',
      valor: diferenca,
      data: hoje,
      efetivado: true,
    });
  }
  return diferenca;
}

/** Quanto já foi estornado de uma compra. `exceto` deixa de fora o estorno que está sendo editado. */
export async function totalEstornado({ tx, usuarioId }: Escopo, compraId: string, exceto?: string): Promise<number> {
  const [linha] = await tx
    .select({ total: sql<number>`coalesce(sum(${lancamento.valor}), 0)`.mapWith(Number) })
    .from(lancamento)
    .where(and(eq(lancamento.estornoDeId, compraId), eq(lancamento.usuarioId, usuarioId), exceto ? ne(lancamento.id, exceto) : undefined));
  return linha?.total ?? 0;
}

/** Quanto já foi estornado de cada compra, numa consulta só. Compra sem estorno fica fora do mapa. */
export async function estornadoPorCompra({ tx, usuarioId }: Escopo, compras: string[]): Promise<Map<string, number>> {
  if (compras.length === 0) return new Map();
  const linhas = await tx
    .select({ compra: lancamento.estornoDeId, total: sql<number>`sum(${lancamento.valor})`.mapWith(Number) })
    .from(lancamento)
    .where(and(inArray(lancamento.estornoDeId, compras), eq(lancamento.usuarioId, usuarioId)))
    .groupBy(lancamento.estornoDeId);
  return new Map(linhas.map((l) => [l.compra!, l.total]));
}

/**
 * Estorno de uma despesa: crédito ligado à original, na mesma categoria, para que os
 * relatórios mostrem o gasto líquido. A original nunca é apagada. Estornos somados não
 * passam do valor da compra.
 */
export async function estornarLancamento(
  escopo: Escopo,
  id: string,
  dados: { valor: number; data: string; fatura: string | null },
): Promise<string> {
  const { tx, usuarioId, hoje } = escopo;
  const original = await obterLancamento(escopo, id);
  if (original.tipo !== 'despesa' || original.valor >= 0) throw new ErroDeNegocio('Só despesas podem ser estornadas.');

  const c = await obterConta(escopo, original.contaId);
  // O estorno vale na hora: o de uma despesa que ainda não saiu da conta, ou de uma compra no
  // cartão com data futura, criaria dinheiro. Parcela futura de compra já feita está efetivada
  // e pode ser estornada; fora do parcelamento, a compra editada para o futuro continua efetivada.
  if (!original.efetivado || (!original.parcelamentoId && original.data > hoje)) {
    throw new ErroDeNegocio(
      c.cartao
        ? 'Essa compra ainda não aconteceu. Para um desconto, corrija o valor; se foi cancelada, exclua.'
        : 'Essa despesa ainda não foi paga. Para um desconto, corrija o valor; se foi cancelada, exclua.',
    );
  }
  if (!original.parcelamentoId && dados.data < original.data) {
    throw new ErroDeNegocio('A data do estorno não pode ser anterior à da compra.');
  }
  if (dados.valor > -original.valor - (await totalEstornado(escopo, id))) {
    throw new ErroDeNegocio('O estorno não pode passar do valor da compra que ainda não foi estornado.');
  }

  const [criado] = await tx
    .insert(lancamento)
    .values({
      usuarioId,
      contaId: c.id,
      tipo: 'despesa',
      descricao: `Estorno: ${original.descricao}`.slice(0, 120),
      valor: dados.valor,
      data: dados.data,
      efetivado: true,
      categoriaId: original.categoriaId,
      fatura: c.cartao ? faturaEscolhida(c, dados.data, dados.fatura) : null,
      estornoDeId: id,
    })
    .returning({ id: lancamento.id });
  if (!criado) throw new Error('Estorno não criado.');
  return criado.id;
}
