-- Conta por nome de usuário, sem e-mail. Nenhuma conta nem dado financeiro é apagado: o e-mail das
-- contas antigas fica até cada uma escolher o nome (o UNIQUE continua e aceita vários NULL).
-- codigo_de_recuperacao segue as tabelas do Better Auth: sem GRANT ao minetworth_app e sem RLS; o
-- papel de login da aplicação recebe acesso no passo 4 de docs/IMPLANTACAO.md.
-- rate_limit era do limitador HTTP do Better Auth, que deixou de ter rota; os limites ficam em limite_de_taxa.
CREATE TABLE "codigo_de_recuperacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"verificador" text NOT NULL,
	"usado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "username" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "display_username" text;--> statement-breakpoint
ALTER TABLE "codigo_de_recuperacao" ADD CONSTRAINT "codigo_de_recuperacao_usuario_id_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "codigo_de_recuperacao_usuario_id_index" ON "codigo_de_recuperacao" USING btree ("usuario_id");--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_username_unique" UNIQUE("username");--> statement-breakpoint
DROP TABLE "rate_limit";
