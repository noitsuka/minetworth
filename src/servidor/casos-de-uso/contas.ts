import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import { type CicloDoCartao, cicloEhValido, faturaAtual } from '@/dominio/cartao';
import type { Cor } from '@/dominio/categorias';
import type { TipoDeConta } from '@/dominio/contas';
import { conta, lancamento, recorrencia } from '../banco/esquema';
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

export interface NovoCartao extends CicloDoCartao {
  nome: string;
  cor: Cor;
  limite: number;
  /** O que já está na fatura aberta ao cadastrar. Entra como ajuste: são compras antigas, não gastos deste mês. */
  saldoDaFaturaAtual?: number;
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
  if (dados.saldoDaFaturaAtual && dados.saldoDaFaturaAtual > 0) {
    await tx.insert(lancamento).values({
      usuarioId,
      contaId: criado.id,
      tipo: 'ajuste',
      descricao: 'Saldo da fatura ao cadastrar o cartão',
      valor: -dados.saldoDaFaturaAtual,
      data: hoje,
      efetivado: true,
      fatura: faturaAtual(dados, hoje),
    });
  }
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

export async function definirArquivamento(escopo: Escopo, id: string, arquivada: boolean): Promise<void> {
  await obterConta(escopo, id);
  await escopo.tx
    .update(conta)
    .set({ arquivada })
    .where(and(eq(conta.id, id), eq(conta.usuarioId, escopo.usuarioId)));
}

/**
 * Excluir apaga a conta e todos os lançamentos dela. Transferências com outras contas
 * impedem a exclusão: apagar uma perna mudaria o saldo da outra conta sem aviso.
 */
export async function excluirConta(escopo: Escopo, id: string): Promise<void> {
  const { tx, usuarioId } = escopo;
  await obterConta(escopo, id);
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
  // Estornos apontam para a compra original; saem primeiro para a chave estrangeira permitir.
  await tx
    .delete(lancamento)
    .where(and(eq(lancamento.contaId, id), eq(lancamento.usuarioId, usuarioId), sql`${lancamento.estornoDeId} is not null`));
  await tx.delete(lancamento).where(and(eq(lancamento.contaId, id), eq(lancamento.usuarioId, usuarioId)));
  await tx.delete(recorrencia).where(and(eq(recorrencia.contaId, id), eq(recorrencia.usuarioId, usuarioId)));
  await tx.delete(conta).where(and(eq(conta.id, id), eq(conta.usuarioId, usuarioId)));
}
