import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgPolicy,
  pgRole,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/*
 * Tabelas de autenticação no formato que o Better Auth espera (nomes em inglês por
 * contrato da biblioteca). As colunas viram snake_case pelo `casing` do Drizzle.
 */

const quando = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const user = pgTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  /** Só contas anteriores ao cadastro por nome de usuário; apagado quando a conta escolhe o nome. */
  email: text().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  twoFactorEnabled: boolean().default(false),
  /** Normalizado (servidor/nome-de-usuario.ts). Vazio só em conta antiga que ainda não escolheu. */
  username: text().unique(),
  displayUsername: text(),
  /** Versões dos termos de uso e da política de privacidade em vigor no cadastro, e quando ele aconteceu. Vazio nas contas anteriores a esse registro. */
  versaoDosTermos: text(),
  versaoDaPolitica: text(),
  termosAceitosEm: timestamp({ withTimezone: true }),
  createdAt: quando(),
  updatedAt: quando(),
});

export const session = pgTable(
  'session',
  {
    id: text().primaryKey(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    token: text().notNull().unique(),
    createdAt: quando(),
    updatedAt: quando(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [index().on(t.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: quando(),
    updatedAt: quando(),
  },
  (t) => [index().on(t.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: quando(),
    updatedAt: quando(),
  },
  (t) => [index().on(t.identifier)],
);

export const twoFactor = pgTable(
  'two_factor',
  {
    id: text().primaryKey(),
    secret: text().notNull(),
    backupCodes: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    verified: boolean().default(true),
    failedVerificationCount: integer().default(0),
    lockedUntil: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.secret), index().on(t.userId)],
);

/**
 * Códigos de recuperação de senha, diferentes dos códigos do 2FA. O banco guarda só o verificador
 * (HMAC, ver servidor/codigos-de-recuperacao.ts), nunca o código. Acesso como o das tabelas do
 * Better Auth: o papel de login da aplicação, sem RLS; o papel minetworth_app não enxerga a tabela.
 */
export const codigoDeRecuperacao = pgTable(
  'codigo_de_recuperacao',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    verificador: text().notNull(),
    usadoEm: timestamp({ withTimezone: true }),
    criadoEm: quando(),
  },
  (t) => [index().on(t.usuarioId)],
);

/*
 * Dados financeiros.
 *
 * Isolamento entre usuários, em três camadas:
 * 1. Toda consulta da aplicação filtra por usuario_id da sessão (nunca do cliente).
 * 2. Chaves estrangeiras compostas (usuario_id, id): um lançamento não consegue
 *    apontar para a conta de outra pessoa, mesmo que alguém descubra o UUID dela.
 * 3. Row-Level Security: o papel minetworth_app só enxerga linhas cujo usuario_id é
 *    igual a app.usuario_id, definido no início de cada transação.
 */

export const papelDaAplicacao = pgRole('minetworth_app').existing();

const usuarioId = () =>
  text()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

const somenteDoUsuario = pgPolicy('somente_do_usuario', {
  as: 'permissive',
  for: 'all',
  to: papelDaAplicacao,
  using: sql`usuario_id = (select current_setting('app.usuario_id', true))`,
  withCheck: sql`usuario_id = (select current_setting('app.usuario_id', true))`,
});

export const tipoDeCategoria = pgEnum('tipo_de_categoria', ['receita', 'despesa']);

export const tipoDeConta = pgEnum('tipo_de_conta', [
  'corrente',
  'poupanca',
  'dinheiro',
  'carteira_digital',
  'pagamento',
  'investimento',
  'outra',
  'cartao_credito',
]);

export const tipoDeLancamento = pgEnum('tipo_de_lancamento', ['receita', 'despesa', 'transferencia', 'ajuste']);

export const formaDePagamento = pgEnum('forma_de_pagamento', [
  'pix',
  'debito',
  'boleto',
  'dinheiro',
  'transferencia',
  'debito_automatico',
  'outra',
]);

export const frequencia = pgEnum('frequencia', [
  'semanal',
  'quinzenal',
  'mensal',
  'bimestral',
  'trimestral',
  'semestral',
  'anual',
]);

export const situacaoDaRecorrencia = pgEnum('situacao_da_recorrencia', ['ativa', 'pausada', 'encerrada']);

export const situacaoDaMeta = pgEnum('situacao_da_meta', ['ativa', 'concluida', 'arquivada']);

const centavos = () => bigint({ mode: 'number' });
const dataCivil = () => date({ mode: 'string' });

export const categoria = pgTable(
  'categoria',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: usuarioId(),
    nome: text().notNull(),
    tipo: tipoDeCategoria().notNull(),
    cor: text().notNull(),
    arquivada: boolean().notNull().default(false),
    criadaEm: quando(),
  },
  (t) => [
    unique('categoria_do_usuario').on(t.usuarioId, t.id),
    uniqueIndex('categoria_nome_unico').on(t.usuarioId, t.tipo, sql`lower(${t.nome})`),
    check('categoria_nome_tamanho', sql`char_length(${t.nome}) between 1 and 40`),
    somenteDoUsuario,
  ],
);

/** Contas e cartões de crédito. O cartão é uma conta cujo saldo negativo é a dívida com o emissor. */
export const conta = pgTable(
  'conta',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: usuarioId(),
    nome: text().notNull(),
    tipo: tipoDeConta().notNull(),
    cor: text().notNull(),
    limite: centavos(),
    diaFechamento: smallint(),
    diaVencimento: smallint(),
    arquivada: boolean().notNull().default(false),
    criadaEm: quando(),
  },
  (t) => [
    unique('conta_do_usuario').on(t.usuarioId, t.id),
    check('conta_nome_tamanho', sql`char_length(${t.nome}) between 1 and 40`),
    check(
      'conta_dados_de_cartao',
      sql`(${t.tipo} = 'cartao_credito') = (${t.limite} is not null and ${t.diaFechamento} is not null and ${t.diaVencimento} is not null)`,
    ),
    check('conta_dias_do_cartao', sql`${t.diaFechamento} between 1 and 31 and ${t.diaVencimento} between 1 and 31`),
    check('conta_limite', sql`${t.limite} between 0 and 99999999999`),
    somenteDoUsuario,
  ],
);

/** Regra de uma série. As ocorrências são lançamentos pendentes gerados até `geradaAte`. */
export const recorrencia = pgTable(
  'recorrencia',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: usuarioId(),
    tipo: tipoDeCategoria().notNull(),
    descricao: text().notNull(),
    valor: centavos().notNull(),
    contaId: uuid().notNull(),
    categoriaId: uuid().notNull(),
    formaDePagamento: formaDePagamento(),
    frequencia: frequencia().notNull(),
    inicio: dataCivil().notNull(),
    fim: dataCivil(),
    /** Dia do mês quando o início cai num mês curto (salário do dia 31 que começa em 30/04); nulo, vale o dia do início. */
    diaPreferido: smallint(),
    situacao: situacaoDaRecorrencia().notNull().default('ativa'),
    geradaAte: dataCivil(),
    observacoes: text(),
    criadaEm: quando(),
  },
  (t) => [
    unique('recorrencia_do_usuario').on(t.usuarioId, t.id),
    foreignKey({ columns: [t.usuarioId, t.contaId], foreignColumns: [conta.usuarioId, conta.id] }),
    foreignKey({ columns: [t.usuarioId, t.categoriaId], foreignColumns: [categoria.usuarioId, categoria.id] }),
    check('recorrencia_valor', sql`${t.valor} between 1 and 99999999999`),
    check('recorrencia_periodo', sql`${t.fim} is null or ${t.fim} >= ${t.inicio}`),
    check('recorrencia_dia_preferido', sql`${t.diaPreferido} between 1 and 31`),
    check('recorrencia_descricao_tamanho', sql`char_length(${t.descricao}) between 1 and 120`),
    somenteDoUsuario,
  ],
);

export const divida = pgTable(
  'divida',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: usuarioId(),
    credor: text().notNull(),
    descricao: text(),
    valorOriginal: centavos().notNull(),
    pagoAntesDoCadastro: centavos().notNull().default(0),
    saldoInformado: centavos(),
    saldoInformadoEm: dataCivil(),
    /** Texto livre como o credor informa ("2,99% a.m. + IOF"). Não entra em cálculo. */
    encargos: text(),
    quitadaEm: dataCivil(),
    criadaEm: quando(),
  },
  (t) => [
    unique('divida_do_usuario').on(t.usuarioId, t.id),
    check('divida_valor_original', sql`${t.valorOriginal} between 1 and 99999999999`),
    check('divida_pago_antes', sql`${t.pagoAntesDoCadastro} >= 0`),
    check('divida_saldo_informado', sql`(${t.saldoInformado} is null) = (${t.saldoInformadoEm} is null) and coalesce(${t.saldoInformado}, 0) >= 0`),
    check('divida_credor_tamanho', sql`char_length(${t.credor}) between 1 and 60`),
    somenteDoUsuario,
  ],
);

/**
 * Livro de lançamentos. O saldo de uma conta é a soma de `valor` dos lançamentos
 * efetivados: positivo entra, negativo sai. Não existe coluna de saldo para manter
 * sincronizada. Uma transferência são duas linhas com o mesmo `transferenciaId` que
 * somam zero (garantido por gatilho no banco); o pagamento de fatura é uma
 * transferência da conta para o cartão, por isso não conta como despesa.
 */
export const lancamento = pgTable(
  'lancamento',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: usuarioId(),
    contaId: uuid().notNull(),
    tipo: tipoDeLancamento().notNull(),
    descricao: text().notNull(),
    valor: centavos().notNull(),
    data: dataCivil().notNull(),
    efetivado: boolean().notNull(),
    categoriaId: uuid(),
    formaDePagamento: formaDePagamento(),
    /** Fatura (AAAA-MM-01 do vencimento) quando a conta é um cartão. */
    fatura: dataCivil(),
    transferenciaId: uuid(),
    parcelamentoId: uuid(),
    parcela: smallint(),
    totalDeParcelas: smallint(),
    recorrenciaId: uuid(),
    dataPrevista: dataCivil(),
    dividaId: uuid(),
    estornoDeId: uuid(),
    observacoes: text(),
    etiquetas: text().array().notNull().default(sql`'{}'::text[]`),
    idExterno: text(),
    loteDeImportacao: uuid(),
    /** Data e valor da transação no arquivo importado, que a pessoa não edita: reconhecem a mesma transação ao reimportar. */
    importadoData: dataCivil(),
    importadoValor: centavos(),
    criadoEm: quando(),
    atualizadoEm: quando(),
  },
  (t) => [
    unique('lancamento_do_usuario').on(t.usuarioId, t.id),
    foreignKey({ columns: [t.usuarioId, t.contaId], foreignColumns: [conta.usuarioId, conta.id] }),
    foreignKey({ columns: [t.usuarioId, t.categoriaId], foreignColumns: [categoria.usuarioId, categoria.id] }),
    foreignKey({ columns: [t.usuarioId, t.recorrenciaId], foreignColumns: [recorrencia.usuarioId, recorrencia.id] }),
    foreignKey({ columns: [t.usuarioId, t.dividaId], foreignColumns: [divida.usuarioId, divida.id] }),
    foreignKey({
      columns: [t.usuarioId, t.estornoDeId],
      foreignColumns: [t.usuarioId, t.id] as [AnyPgColumn, AnyPgColumn],
    }),
    check('lancamento_valor', sql`${t.valor} <> 0 and abs(${t.valor}) <= 99999999999`),
    check('lancamento_receita_entra', sql`${t.tipo} <> 'receita' or ${t.valor} > 0`),
    check('lancamento_despesa_sai', sql`${t.tipo} <> 'despesa' or ${t.valor} < 0 or ${t.estornoDeId} is not null`),
    check('lancamento_categoria', sql`(${t.tipo} in ('receita', 'despesa')) = (${t.categoriaId} is not null)`),
    check('lancamento_transferencia', sql`(${t.tipo} = 'transferencia') = (${t.transferenciaId} is not null)`),
    check(
      'lancamento_parcelas',
      sql`(${t.parcelamentoId} is null and ${t.parcela} is null and ${t.totalDeParcelas} is null)
        or (${t.parcelamentoId} is not null and ${t.parcela} between 1 and ${t.totalDeParcelas} and ${t.totalDeParcelas} <= 480)`,
    ),
    check('lancamento_ocorrencia', sql`(${t.recorrenciaId} is null) = (${t.dataPrevista} is null)`),
    check('lancamento_fatura_no_dia_1', sql`${t.fatura} is null or extract(day from ${t.fatura}) = 1`),
    check('lancamento_descricao_tamanho', sql`char_length(${t.descricao}) between 1 and 120`),
    check('lancamento_etiquetas', sql`cardinality(${t.etiquetas}) <= 10`),
    check('lancamento_importado', sql`(${t.importadoData} is null) = (${t.importadoValor} is null)`),
    unique('lancamento_ocorrencia_unica').on(t.recorrenciaId, t.dataPrevista),
    uniqueIndex('lancamento_id_externo_unico').on(t.contaId, t.idExterno).where(sql`${t.idExterno} is not null`),
    index('lancamento_usuario_data').on(t.usuarioId, t.data),
    index('lancamento_conta_data').on(t.contaId, t.data),
    index('lancamento_conta_fatura').on(t.contaId, t.fatura).where(sql`${t.fatura} is not null`),
    index('lancamento_transferencia').on(t.transferenciaId).where(sql`${t.transferenciaId} is not null`),
    index('lancamento_parcelamento').on(t.parcelamentoId).where(sql`${t.parcelamentoId} is not null`),
    index('lancamento_divida').on(t.dividaId).where(sql`${t.dividaId} is not null`),
    somenteDoUsuario,
  ],
);

export const meta = pgTable(
  'meta',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: usuarioId(),
    nome: text().notNull(),
    valorAlvo: centavos().notNull(),
    dataAlvo: dataCivil(),
    cor: text().notNull(),
    situacao: situacaoDaMeta().notNull().default('ativa'),
    /** Onde o dinheiro está guardado. Sem conta, conta como dinheiro nas contas do dia a dia. */
    contaId: uuid(),
    criadaEm: quando(),
  },
  (t) => [
    unique('meta_do_usuario').on(t.usuarioId, t.id),
    // A migração restringe o "set null" a conta_id: anular usuario_id quebraria o not null.
    foreignKey({ columns: [t.usuarioId, t.contaId], foreignColumns: [conta.usuarioId, conta.id] }).onDelete('set null'),
    check('meta_valor_alvo', sql`${t.valorAlvo} between 1 and 99999999999`),
    check('meta_nome_tamanho', sql`char_length(${t.nome}) between 1 and 60`),
    somenteDoUsuario,
  ],
);

/**
 * Aportes (positivos) e retiradas (negativos) de uma meta. Separam dinheiro sem tirá-lo
 * das contas: guardar R$ 200 para a viagem não é despesa.
 */
export const movimentoDeMeta = pgTable(
  'movimento_de_meta',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: usuarioId(),
    metaId: uuid().notNull(),
    valor: centavos().notNull(),
    data: dataCivil().notNull(),
    observacao: text(),
    criadoEm: quando(),
  },
  (t) => [
    foreignKey({ columns: [t.usuarioId, t.metaId], foreignColumns: [meta.usuarioId, meta.id] }).onDelete('cascade'),
    check('movimento_de_meta_valor', sql`${t.valor} <> 0 and abs(${t.valor}) <= 99999999999`),
    index().on(t.metaId, t.data),
    somenteDoUsuario,
  ],
);

/** Limite por categoria que vale do mês `inicio` em diante, até outra definição o substituir. */
export const orcamento = pgTable(
  'orcamento',
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: usuarioId(),
    categoriaId: uuid().notNull(),
    inicio: dataCivil().notNull(),
    valor: centavos().notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.usuarioId, t.categoriaId], foreignColumns: [categoria.usuarioId, categoria.id] }).onDelete(
      'cascade',
    ),
    unique('orcamento_por_mes').on(t.usuarioId, t.categoriaId, t.inicio),
    check('orcamento_valor', sql`${t.valor} between 0 and 99999999999`),
    check('orcamento_inicio_no_dia_1', sql`extract(day from ${t.inicio}) = 1`),
    somenteDoUsuario,
  ],
);

export const preferencia = pgTable(
  'preferencia',
  {
    usuarioId: usuarioId().primaryKey(),
    moeda: text().notNull().default('BRL'),
    fuso: text().notNull().default('America/Sao_Paulo'),
    ocultarValores: boolean().notNull().default(false),
    concluiuBoasVindas: boolean().notNull().default(false),
    /** Último dia em que a rotina diária de agendamentos rodou (ver casos-de-uso/recorrencias.ts). */
    sincronizadoEm: dataCivil(),
    atualizadaEm: quando(),
  },
  () => [somenteDoUsuario],
);

/** Contador de tentativas por chave (HMAC de IP, nome de usuário, e-mail de conta antiga ou conta), em janelas fixas. Ver servidor/limite-de-taxa.ts. */
export const limiteDeTaxa = pgTable('limite_de_taxa', {
  chave: text().primaryKey(),
  contagem: integer().notNull(),
  janelaIniciadaEm: timestamp({ withTimezone: true }).notNull(),
});
