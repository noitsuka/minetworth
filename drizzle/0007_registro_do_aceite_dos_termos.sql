-- Registro do aceite: versão dos termos de uso e da política de privacidade em vigor no cadastro, e quando
-- ele aconteceu (servidor/conta-por-usuario.ts). Só acrescenta colunas que aceitam vazio: nenhuma conta muda,
-- e as anteriores ficam sem registro, porque o app não sabe qual versão elas viram.
ALTER TABLE "user" ADD COLUMN "versao_dos_termos" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "versao_da_politica" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "termos_aceitos_em" timestamp with time zone;