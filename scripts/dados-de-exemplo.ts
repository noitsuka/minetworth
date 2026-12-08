// Cria a conta "exemplo", com três meses de dados fictícios, para conhecer o app e gerar as
// capturas da landing, e a conta "vazia", sem dados, para os estados vazios das telas.
// Só roda contra banco local.
//
//   npm run exemplo
//
// Todos os nomes, valores e datas são inventados. Os códigos de recuperação das duas contas não
// são mostrados: quem precisar deles gera outros em Configurações, com a senha.

import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { adicionarDias, adicionarMeses, hojeNoFuso, inicioDoMes, montarData, separarData } from '@/dominio/datas';
import { autenticacao } from '@/servidor/autenticacao';
import { banco } from '@/servidor/banco/cliente';
import { lancamento, preferencia, session, user } from '@/servidor/banco/esquema';
import { type Escopo, emTransacaoDoUsuario } from '@/servidor/banco/transacao';
import type { Banco } from '@/servidor/banco/transacao';
import { categoriaPeloNome } from '@/servidor/casos-de-uso/categorias';
import { listarFaturas, pagarFatura } from '@/servidor/casos-de-uso/cartoes';
import { criarCartao, criarConta } from '@/servidor/casos-de-uso/contas';
import { criarDivida } from '@/servidor/casos-de-uso/dividas';
import { registrarLancamento, registrarTransferencia } from '@/servidor/casos-de-uso/lancamentos';
import { criarMeta, registrarMovimentoDeMeta } from '@/servidor/casos-de-uso/metas';
import { garantirDadosIniciais } from '@/servidor/casos-de-uso/novo-usuario';
import { definirOrcamento } from '@/servidor/casos-de-uso/orcamentos';
import { criarRecorrencia } from '@/servidor/casos-de-uso/recorrencias';
import { zerarTentativas } from '@/servidor/limite-de-taxa';

const SENHA = process.env.SENHA_DO_EXEMPLO ?? 'exemplo local do minetworth';
const SENHA_DA_VAZIA = 'conta vazia local da auditoria';

const url = new URL(process.env.DATABASE_URL ?? '');
if (process.env.NODE_ENV === 'production' || !['127.0.0.1', 'localhost'].includes(url.hostname)) {
  throw new Error('Os dados de exemplo só podem ser criados num banco local.');
}

// Gerador determinístico: os mesmos valores a cada execução.
let semente = 42;
const aleatorio = () => ((semente = (semente * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const entre = (min: number, max: number) => Math.round(min + aleatorio() * (max - min));

const db = banco() as unknown as Banco;
const hoje = hojeNoFuso('America/Sao_Paulo');

/**
 * Recria a conta pelo mesmo cadastro da tela, já com as boas-vindas concluídas. Apaga também a versão
 * antiga, de e-mail, que os bancos locais de antes do cadastro por nome ainda têm, e as contagens de
 * entrada do nome: scripts que entram de novo e de novo esbarrariam nas 10 entradas certas por dia.
 */
async function recriarConta(nomeDeUsuario: string, senha: string, nome: string): Promise<string> {
  const anteriores = await db
    .select({ id: user.id })
    .from(user)
    .where(or(eq(user.username, nomeDeUsuario), eq(user.email, `${nomeDeUsuario}@minetworth.test`)));
  for (const { id } of anteriores) await db.delete(user).where(eq(user.id, id));
  await zerarTentativas(`entrar:sucessos:${nomeDeUsuario}`, `entrar:falhas:${nomeDeUsuario}`);
  await autenticacao().api.criarContaPorUsuario({ body: { nomeDeUsuario, senha } });
  const [criada] = await db.select({ id: user.id }).from(user).where(eq(user.username, nomeDeUsuario));
  const id = criada!.id;
  // O cadastro abre uma sessão que ninguém vai usar; o nome exibido é o das capturas.
  await db.delete(session).where(eq(session.userId, id));
  await db.update(user).set({ name: nome }).where(eq(user.id, id));
  await emTransacaoDoUsuario(db, id, async (tx) => {
    await garantirDadosIniciais(tx, id);
    await tx.update(preferencia).set({ concluiuBoasVindas: true, sincronizadoEm: hoje }).where(eq(preferencia.usuarioId, id));
  });
  return id;
}

await recriarConta('vazia', SENHA_DA_VAZIA, 'Conta vazia');
const usuarioId = await recriarConta('exemplo', SENHA, 'Marina');
const como = <T>(operacao: (e: Escopo) => Promise<T>) => emTransacaoDoUsuario(db, usuarioId, (tx) => operacao({ tx, usuarioId, hoje }));

const categoria = (nome: string, tipo: 'receita' | 'despesa' = 'despesa') =>
  como((e) => categoriaPeloNome(e, nome, tipo)).then((id) => {
    if (!id) throw new Error(`Categoria ${nome} ausente.`);
    return id;
  });

const inicio = adicionarMeses(inicioDoMes(hoje), -3);
const noDia = (mesesAtras: number, dia: number) => {
  const { ano, mes } = separarData(adicionarMeses(inicio, 3 - mesesAtras));
  return montarData(ano, mes, dia);
};

const corrente = await como((e) => criarConta(e, { nome: 'Conta corrente', tipo: 'corrente', cor: 'azul', saldoInicial: 0 }));
const carteira = await como((e) => criarConta(e, { nome: 'Carteira digital', tipo: 'carteira_digital', cor: 'violeta', saldoInicial: 0 }));
const reserva = await como((e) => criarConta(e, { nome: 'Reserva', tipo: 'poupanca', cor: 'jade', saldoInicial: 0 }));
// O saldo inicial vale da data do escopo: o investimento já existia no começo do histórico.
await emTransacaoDoUsuario(db, usuarioId, (tx) =>
  criarConta({ tx, usuarioId, hoje: inicio }, { nome: 'Tesouro Selic', tipo: 'investimento', cor: 'oliva', saldoInicial: 1230000 }),
);
const principal = await como((e) => criarCartao(e, { nome: 'Cartão principal', cor: 'ardosia', limite: 800000, diaFechamento: 3, diaVencimento: 10 }));
const extra = await como((e) => criarCartao(e, { nome: 'Cartão da loja', cor: 'terracota', limite: 250000, diaFechamento: 20, diaVencimento: 28 }));

// Saldo de partida, três meses atrás.
const outrasReceitas = await como((e) => categoriaPeloNome(e, 'Outras receitas', 'receita'));
await como((e) =>
  registrarLancamento(e, {
    tipo: 'receita',
    descricao: 'Saldo de partida',
    valor: 420000,
    data: inicio,
    contaId: corrente,
    categoriaId: outrasReceitas!,
    efetivado: true,
    formaDePagamento: null,
    parcelas: 1,
    fatura: null,
    observacoes: null,
    etiquetas: [],
  }),
);

const ids = {
  salario: await categoria('Salário', 'receita'),
  trabalhos: await categoria('Trabalhos extras', 'receita'),
  moradia: await categoria('Moradia'),
  casa: await categoria('Contas da casa'),
  mercado: await categoria('Mercado'),
  restaurantes: await categoria('Restaurantes e delivery'),
  transporte: await categoria('Transporte'),
  saude: await categoria('Saúde'),
  lazer: await categoria('Lazer'),
  assinaturas: await categoria('Assinaturas'),
  compras: await categoria('Compras'),
  educacao: await categoria('Educação'),
};

type Lancar = { tipo?: 'receita' | 'despesa'; descricao: string; valor: number; data: string; contaId: string; categoriaId: string; parcelas?: number };
const lancar = (l: Lancar) =>
  como((e) =>
    registrarLancamento(e, {
      tipo: l.tipo ?? 'despesa',
      descricao: l.descricao,
      valor: l.valor,
      data: l.data,
      contaId: l.contaId,
      categoriaId: l.categoriaId,
      efetivado: l.data <= hoje,
      formaDePagamento: null,
      parcelas: l.parcelas ?? 1,
      fatura: null,
      observacoes: null,
      etiquetas: [],
    }),
  );

// Três meses de histórico: o que a série recorrente não cria para trás.
for (let m = 3; m >= 1; m--) {
  await lancar({ tipo: 'receita', descricao: 'Salário', valor: 520000, data: noDia(m, 5), contaId: corrente, categoriaId: ids.salario });
  await lancar({ descricao: 'Aluguel', valor: 165000, data: noDia(m, 10), contaId: corrente, categoriaId: ids.moradia });
  await lancar({ descricao: 'Condomínio', valor: 48000, data: noDia(m, 10), contaId: corrente, categoriaId: ids.moradia });
  await lancar({ descricao: 'Energia', valor: entre(18000, 26000), data: noDia(m, 15), contaId: corrente, categoriaId: ids.casa });
  await lancar({ descricao: 'Internet', valor: 11990, data: noDia(m, 12), contaId: corrente, categoriaId: ids.casa });
  for (const semana of [2, 9, 16, 23]) {
    await lancar({ descricao: 'Mercado', valor: entre(18000, 34000), data: noDia(m, semana), contaId: principal, categoriaId: ids.mercado });
  }
  for (const dia of [6, 13, 20, 27]) {
    await lancar({ descricao: 'Corrida de aplicativo', valor: entre(1800, 4200), data: noDia(m, dia), contaId: principal, categoriaId: ids.transporte });
  }
  await lancar({ descricao: 'Restaurante', valor: entre(6000, 14000), data: noDia(m, 18), contaId: principal, categoriaId: ids.restaurantes });
  await lancar({ descricao: 'Delivery', valor: entre(4000, 7000), data: noDia(m, 25), contaId: carteira, categoriaId: ids.restaurantes });
  await lancar({ descricao: 'Farmácia', valor: entre(3000, 9000), data: noDia(m, 14), contaId: carteira, categoriaId: ids.saude });
  await lancar({ descricao: 'Cinema', valor: 6400, data: noDia(m, 21), contaId: extra, categoriaId: ids.lazer });
  await lancar({ descricao: 'Celular', valor: 5990, data: noDia(m, 18), contaId: principal, categoriaId: ids.casa });
  await lancar({ descricao: 'Streaming de filmes', valor: 5590, data: noDia(m, 22), contaId: principal, categoriaId: ids.assinaturas });
  await lancar({ descricao: 'Academia', valor: 9990, data: noDia(m, 5), contaId: extra, categoriaId: ids.lazer });
  await como((e) =>
    registrarTransferencia(e, { origemId: corrente, destinoId: carteira, valor: 40000, data: noDia(m, 6), descricao: 'Recarga da carteira', efetivado: true, fatura: null }),
  );
  await como((e) =>
    registrarTransferencia(e, { origemId: corrente, destinoId: reserva, valor: 50000, data: noDia(m, 6), descricao: 'Guardar na reserva', efetivado: true, fatura: null }),
  );
}
await lancar({ tipo: 'receita', descricao: 'Projeto de design', valor: 90000, data: noDia(2, 22), contaId: corrente, categoriaId: ids.trabalhos });
await lancar({ descricao: 'Geladeira', valor: 360000, data: noDia(2, 8), contaId: principal, categoriaId: ids.compras, parcelas: 10 });
await lancar({ descricao: 'Curso de inglês', valor: 120000, data: noDia(1, 12), contaId: extra, categoriaId: ids.educacao, parcelas: 6 });
await lancar({ descricao: 'Mercado', valor: 21470, data: adicionarDias(hoje, -1) >= inicioDoMes(hoje) ? adicionarDias(hoje, -1) : hoje, contaId: principal, categoriaId: ids.mercado });

// Faturas vencidas pagas no vencimento, como faz a maioria das pessoas.
for (const cartaoId of [principal, extra]) {
  for (const f of await como((e) => listarFaturas(e, cartaoId))) {
    if (f.vencimento < hoje && f.saldo > 0) {
      await como((e) => pagarFatura(e, { cartaoId, fatura: f.fatura, contaId: corrente, valor: f.saldo, data: f.vencimento }));
    }
  }
}

// Contas fixas daqui em diante. O histórico com a mesma descrição passa a ser da série,
// como se ela tivesse gerado esses meses: relatórios e lista contam as contas fixas desde o início.
const serie = async (s: { tipo?: 'receita' | 'despesa'; descricao: string; valor: number; dia: number; contaId: string; categoriaId: string }) => {
  const { ano, mes } = separarData(hoje);
  const id = await como((e) =>
    criarRecorrencia(e, {
      tipo: s.tipo ?? 'despesa',
      descricao: s.descricao,
      valor: s.valor,
      contaId: s.contaId,
      categoriaId: s.categoriaId,
      formaDePagamento: s.contaId !== corrente ? null : s.tipo === 'receita' ? 'transferencia' : 'boleto',
      frequencia: 'mensal',
      inicio: montarData(ano, mes, s.dia),
      fim: null,
      observacoes: null,
      primeiraJaEfetivada: montarData(ano, mes, s.dia) < hoje,
    }),
  );
  await como((e) =>
    e.tx
      .update(lancamento)
      .set({ recorrenciaId: id, dataPrevista: sql`${lancamento.data}` })
      .where(
        and(
          eq(lancamento.usuarioId, usuarioId),
          eq(lancamento.contaId, s.contaId),
          eq(lancamento.descricao, s.descricao),
          isNull(lancamento.recorrenciaId),
          lt(lancamento.data, inicioDoMes(hoje)),
        ),
      ),
  );
};
await serie({ tipo: 'receita', descricao: 'Salário', valor: 520000, dia: 5, contaId: corrente, categoriaId: ids.salario });
await serie({ descricao: 'Aluguel', valor: 165000, dia: 10, contaId: corrente, categoriaId: ids.moradia });
await serie({ descricao: 'Condomínio', valor: 48000, dia: 10, contaId: corrente, categoriaId: ids.moradia });
await serie({ descricao: 'Energia', valor: 22000, dia: 15, contaId: corrente, categoriaId: ids.casa });
await serie({ descricao: 'Internet', valor: 11990, dia: 12, contaId: corrente, categoriaId: ids.casa });
await serie({ descricao: 'Celular', valor: 5990, dia: 18, contaId: principal, categoriaId: ids.casa });
await serie({ descricao: 'Streaming de filmes', valor: 5590, dia: 22, contaId: principal, categoriaId: ids.assinaturas });
await serie({ descricao: 'Academia', valor: 9990, dia: 5, contaId: extra, categoriaId: ids.lazer });

const emergencia = await como((e) => criarMeta(e, { nome: 'Reserva de emergência', valorAlvo: 2000000, dataAlvo: null, cor: 'jade' }));
const viagem = await como((e) => criarMeta(e, { nome: 'Viagem de fim de ano', valorAlvo: 400000, dataAlvo: adicionarMeses(hoje, 8), cor: 'ciano' }));
for (let m = 3; m >= 1; m--) {
  await como((e) => registrarMovimentoDeMeta(e, emergencia, { valor: 50000, data: noDia(m, 6) }));
  await como((e) => registrarMovimentoDeMeta(e, viagem, { valor: 40000, data: noDia(m, 6) }));
}

await como((e) =>
  criarDivida(e, {
    credor: 'Banco do empréstimo',
    descricao: 'Empréstimo pessoal',
    valorOriginal: 933600,
    pagoAntesDoCadastro: 389000,
    encargos: '1,9% a.m.',
    cronograma: { quantidade: 14, valorDaParcela: 38900, primeiroVencimento: montarData(separarData(hoje).ano, separarData(hoje).mes, 20), contaId: corrente },
  }),
);

for (const [categoriaId, valor] of [
  [ids.mercado, 140000],
  [ids.restaurantes, 50000],
  [ids.transporte, 35000],
  [ids.lazer, 30000],
] as const) {
  await como((e) => definirOrcamento(e, { categoriaId, mes: hoje.slice(0, 7), valor, somenteEsteMes: false }));
}

console.info('Contas prontas: "exemplo" (senha em SENHA_DO_EXEMPLO ou no início deste arquivo) e "vazia" (senha no início deste arquivo).');
process.exit(0);
