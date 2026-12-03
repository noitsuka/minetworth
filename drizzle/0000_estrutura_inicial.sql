-- Papel sem login usado pela aplicação nas transações de cada usuário (ver servidor/banco/cliente.ts).
-- Precisa existir antes das políticas de RLS abaixo.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'minetworth_app') THEN
    CREATE ROLE minetworth_app NOLOGIN;
  END IF;
END
$$;--> statement-breakpoint
CREATE TYPE "public"."forma_de_pagamento" AS ENUM('pix', 'debito', 'boleto', 'dinheiro', 'transferencia', 'debito_automatico', 'outra');--> statement-breakpoint
CREATE TYPE "public"."frequencia" AS ENUM('semanal', 'quinzenal', 'mensal', 'bimestral', 'trimestral', 'semestral', 'anual');--> statement-breakpoint
CREATE TYPE "public"."situacao_da_meta" AS ENUM('ativa', 'concluida', 'arquivada');--> statement-breakpoint
CREATE TYPE "public"."situacao_da_recorrencia" AS ENUM('ativa', 'pausada', 'encerrada');--> statement-breakpoint
CREATE TYPE "public"."tipo_de_categoria" AS ENUM('receita', 'despesa');--> statement-breakpoint
CREATE TYPE "public"."tipo_de_conta" AS ENUM('corrente', 'poupanca', 'dinheiro', 'carteira_digital', 'pagamento', 'investimento', 'outra', 'cartao_credito');--> statement-breakpoint
CREATE TYPE "public"."tipo_de_lancamento" AS ENUM('receita', 'despesa', 'transferencia', 'ajuste');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"nome" text NOT NULL,
	"tipo" "tipo_de_categoria" NOT NULL,
	"cor" text NOT NULL,
	"arquivada" boolean DEFAULT false NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categoria_do_usuario" UNIQUE("usuario_id","id"),
	CONSTRAINT "categoria_nome_tamanho" CHECK (char_length("categoria"."nome") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "categoria" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "conta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"nome" text NOT NULL,
	"tipo" "tipo_de_conta" NOT NULL,
	"cor" text NOT NULL,
	"limite" bigint,
	"dia_fechamento" smallint,
	"dia_vencimento" smallint,
	"arquivada" boolean DEFAULT false NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conta_do_usuario" UNIQUE("usuario_id","id"),
	CONSTRAINT "conta_nome_tamanho" CHECK (char_length("conta"."nome") between 1 and 40),
	CONSTRAINT "conta_dados_de_cartao" CHECK (("conta"."tipo" = 'cartao_credito') = ("conta"."limite" is not null and "conta"."dia_fechamento" is not null and "conta"."dia_vencimento" is not null)),
	CONSTRAINT "conta_dias_do_cartao" CHECK ("conta"."dia_fechamento" between 1 and 31 and "conta"."dia_vencimento" between 1 and 31),
	CONSTRAINT "conta_limite" CHECK ("conta"."limite" between 0 and 99999999999)
);
--> statement-breakpoint
ALTER TABLE "conta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "divida" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"credor" text NOT NULL,
	"descricao" text,
	"valor_original" bigint NOT NULL,
	"pago_antes_do_cadastro" bigint DEFAULT 0 NOT NULL,
	"saldo_informado" bigint,
	"saldo_informado_em" date,
	"encargos" text,
	"quitada_em" date,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "divida_do_usuario" UNIQUE("usuario_id","id"),
	CONSTRAINT "divida_valor_original" CHECK ("divida"."valor_original" between 1 and 99999999999),
	CONSTRAINT "divida_pago_antes" CHECK ("divida"."pago_antes_do_cadastro" >= 0),
	CONSTRAINT "divida_saldo_informado" CHECK (("divida"."saldo_informado" is null) = ("divida"."saldo_informado_em" is null) and coalesce("divida"."saldo_informado", 0) >= 0),
	CONSTRAINT "divida_credor_tamanho" CHECK (char_length("divida"."credor") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "divida" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lancamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"conta_id" uuid NOT NULL,
	"tipo" "tipo_de_lancamento" NOT NULL,
	"descricao" text NOT NULL,
	"valor" bigint NOT NULL,
	"data" date NOT NULL,
	"efetivado" boolean NOT NULL,
	"categoria_id" uuid,
	"forma_de_pagamento" "forma_de_pagamento",
	"fatura" date,
	"transferencia_id" uuid,
	"parcelamento_id" uuid,
	"parcela" smallint,
	"total_de_parcelas" smallint,
	"recorrencia_id" uuid,
	"data_prevista" date,
	"divida_id" uuid,
	"estorno_de_id" uuid,
	"observacoes" text,
	"etiquetas" text[] DEFAULT '{}'::text[] NOT NULL,
	"id_externo" text,
	"lote_de_importacao" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lancamento_do_usuario" UNIQUE("usuario_id","id"),
	CONSTRAINT "lancamento_ocorrencia_unica" UNIQUE("recorrencia_id","data_prevista"),
	CONSTRAINT "lancamento_valor" CHECK ("lancamento"."valor" <> 0 and abs("lancamento"."valor") <= 99999999999),
	CONSTRAINT "lancamento_receita_entra" CHECK ("lancamento"."tipo" <> 'receita' or "lancamento"."valor" > 0),
	CONSTRAINT "lancamento_despesa_sai" CHECK ("lancamento"."tipo" <> 'despesa' or "lancamento"."valor" < 0 or "lancamento"."estorno_de_id" is not null),
	CONSTRAINT "lancamento_categoria" CHECK (("lancamento"."tipo" in ('receita', 'despesa')) = ("lancamento"."categoria_id" is not null)),
	CONSTRAINT "lancamento_transferencia" CHECK (("lancamento"."tipo" = 'transferencia') = ("lancamento"."transferencia_id" is not null)),
	CONSTRAINT "lancamento_parcelas" CHECK (("lancamento"."parcelamento_id" is null and "lancamento"."parcela" is null and "lancamento"."total_de_parcelas" is null)
        or ("lancamento"."parcelamento_id" is not null and "lancamento"."parcela" between 1 and "lancamento"."total_de_parcelas" and "lancamento"."total_de_parcelas" <= 480)),
	CONSTRAINT "lancamento_ocorrencia" CHECK (("lancamento"."recorrencia_id" is null) = ("lancamento"."data_prevista" is null)),
	CONSTRAINT "lancamento_fatura_no_dia_1" CHECK ("lancamento"."fatura" is null or extract(day from "lancamento"."fatura") = 1),
	CONSTRAINT "lancamento_descricao_tamanho" CHECK (char_length("lancamento"."descricao") between 1 and 120),
	CONSTRAINT "lancamento_etiquetas" CHECK (cardinality("lancamento"."etiquetas") <= 10)
);
--> statement-breakpoint
ALTER TABLE "lancamento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "limite_de_taxa" (
	"chave" text PRIMARY KEY NOT NULL,
	"contagem" integer NOT NULL,
	"janela_iniciada_em" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"nome" text NOT NULL,
	"valor_alvo" bigint NOT NULL,
	"data_alvo" date,
	"cor" text NOT NULL,
	"situacao" "situacao_da_meta" DEFAULT 'ativa' NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meta_do_usuario" UNIQUE("usuario_id","id"),
	CONSTRAINT "meta_valor_alvo" CHECK ("meta"."valor_alvo" between 1 and 99999999999),
	CONSTRAINT "meta_nome_tamanho" CHECK (char_length("meta"."nome") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "meta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "movimento_de_meta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"meta_id" uuid NOT NULL,
	"valor" bigint NOT NULL,
	"data" date NOT NULL,
	"observacao" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movimento_de_meta_valor" CHECK ("movimento_de_meta"."valor" <> 0 and abs("movimento_de_meta"."valor") <= 99999999999)
);
--> statement-breakpoint
ALTER TABLE "movimento_de_meta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "orcamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"categoria_id" uuid NOT NULL,
	"inicio" date NOT NULL,
	"valor" bigint NOT NULL,
	CONSTRAINT "orcamento_por_mes" UNIQUE("usuario_id","categoria_id","inicio"),
	CONSTRAINT "orcamento_valor" CHECK ("orcamento"."valor" between 0 and 99999999999),
	CONSTRAINT "orcamento_inicio_no_dia_1" CHECK (extract(day from "orcamento"."inicio") = 1)
);
--> statement-breakpoint
ALTER TABLE "orcamento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "preferencia" (
	"usuario_id" text PRIMARY KEY NOT NULL,
	"moeda" text DEFAULT 'BRL' NOT NULL,
	"fuso" text DEFAULT 'America/Sao_Paulo' NOT NULL,
	"ocultar_valores" boolean DEFAULT false NOT NULL,
	"concluiu_boas_vindas" boolean DEFAULT false NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "preferencia" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "recorrencia" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"tipo" "tipo_de_categoria" NOT NULL,
	"descricao" text NOT NULL,
	"valor" bigint NOT NULL,
	"conta_id" uuid NOT NULL,
	"categoria_id" uuid NOT NULL,
	"forma_de_pagamento" "forma_de_pagamento",
	"frequencia" "frequencia" NOT NULL,
	"inicio" date NOT NULL,
	"fim" date,
	"situacao" "situacao_da_recorrencia" DEFAULT 'ativa' NOT NULL,
	"gerada_ate" date,
	"observacoes" text,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recorrencia_do_usuario" UNIQUE("usuario_id","id"),
	CONSTRAINT "recorrencia_valor" CHECK ("recorrencia"."valor" between 1 and 99999999999),
	CONSTRAINT "recorrencia_periodo" CHECK ("recorrencia"."fim" is null or "recorrencia"."fim" >= "recorrencia"."inicio"),
	CONSTRAINT "recorrencia_descricao_tamanho" CHECK (char_length("recorrencia"."descricao") between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "recorrencia" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "two_factor" (
	"id" text PRIMARY KEY NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"user_id" text NOT NULL,
	"verified" boolean DEFAULT true,
	"failed_verification_count" integer DEFAULT 0,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"two_factor_enabled" boolean DEFAULT false,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categoria" ADD CONSTRAINT "categoria_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conta" ADD CONSTRAINT "conta_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "divida" ADD CONSTRAINT "divida_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_usuario_id_conta_id_conta_usuario_id_id_fk" FOREIGN KEY ("usuario_id","conta_id") REFERENCES "public"."conta"("usuario_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_usuario_id_categoria_id_categoria_usuario_id_id_fk" FOREIGN KEY ("usuario_id","categoria_id") REFERENCES "public"."categoria"("usuario_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_usuario_id_recorrencia_id_recorrencia_usuario_id_id_fk" FOREIGN KEY ("usuario_id","recorrencia_id") REFERENCES "public"."recorrencia"("usuario_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_usuario_id_divida_id_divida_usuario_id_id_fk" FOREIGN KEY ("usuario_id","divida_id") REFERENCES "public"."divida"("usuario_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_usuario_id_estorno_de_id_lancamento_usuario_id_id_fk" FOREIGN KEY ("usuario_id","estorno_de_id") REFERENCES "public"."lancamento"("usuario_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta" ADD CONSTRAINT "meta_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimento_de_meta" ADD CONSTRAINT "movimento_de_meta_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimento_de_meta" ADD CONSTRAINT "movimento_de_meta_usuario_id_meta_id_meta_usuario_id_id_fk" FOREIGN KEY ("usuario_id","meta_id") REFERENCES "public"."meta"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orcamento" ADD CONSTRAINT "orcamento_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orcamento" ADD CONSTRAINT "orcamento_usuario_id_categoria_id_categoria_usuario_id_id_fk" FOREIGN KEY ("usuario_id","categoria_id") REFERENCES "public"."categoria"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preferencia" ADD CONSTRAINT "preferencia_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recorrencia" ADD CONSTRAINT "recorrencia_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recorrencia" ADD CONSTRAINT "recorrencia_usuario_id_conta_id_conta_usuario_id_id_fk" FOREIGN KEY ("usuario_id","conta_id") REFERENCES "public"."conta"("usuario_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recorrencia" ADD CONSTRAINT "recorrencia_usuario_id_categoria_id_categoria_usuario_id_id_fk" FOREIGN KEY ("usuario_id","categoria_id") REFERENCES "public"."categoria"("usuario_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_index" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "categoria_nome_unico" ON "categoria" USING btree ("usuario_id","tipo",lower("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_id_externo_unico" ON "lancamento" USING btree ("conta_id","id_externo") WHERE "lancamento"."id_externo" is not null;--> statement-breakpoint
CREATE INDEX "lancamento_usuario_data" ON "lancamento" USING btree ("usuario_id","data");--> statement-breakpoint
CREATE INDEX "lancamento_conta_data" ON "lancamento" USING btree ("conta_id","data");--> statement-breakpoint
CREATE INDEX "lancamento_conta_fatura" ON "lancamento" USING btree ("conta_id","fatura") WHERE "lancamento"."fatura" is not null;--> statement-breakpoint
CREATE INDEX "lancamento_transferencia" ON "lancamento" USING btree ("transferencia_id") WHERE "lancamento"."transferencia_id" is not null;--> statement-breakpoint
CREATE INDEX "lancamento_parcelamento" ON "lancamento" USING btree ("parcelamento_id") WHERE "lancamento"."parcelamento_id" is not null;--> statement-breakpoint
CREATE INDEX "lancamento_divida" ON "lancamento" USING btree ("divida_id") WHERE "lancamento"."divida_id" is not null;--> statement-breakpoint
CREATE INDEX "movimento_de_meta_meta_id_data_index" ON "movimento_de_meta" USING btree ("meta_id","data");--> statement-breakpoint
CREATE INDEX "session_user_id_index" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "two_factor_secret_index" ON "two_factor" USING btree ("secret");--> statement-breakpoint
CREATE INDEX "two_factor_user_id_index" ON "two_factor" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_index" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "categoria" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "conta" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "divida" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "lancamento" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "meta" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "movimento_de_meta" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "orcamento" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "preferencia" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));--> statement-breakpoint
CREATE POLICY "somente_do_usuario" ON "recorrencia" AS PERMISSIVE FOR ALL TO "minetworth_app" USING (usuario_id = (select current_setting('app.usuario_id', true))) WITH CHECK (usuario_id = (select current_setting('app.usuario_id', true)));