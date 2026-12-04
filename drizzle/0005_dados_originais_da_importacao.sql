-- Data e valor da transação como vieram no arquivo importado. Com o mesmo FITID, são eles que
-- reconhecem a transação ao reimportar, mesmo depois de a pessoa renomear e corrigir o lançamento.
-- Nulos no que não veio de importação e no que foi importado antes: esses seguem a regra antiga.
-- O GRANT da 0001 é por tabela e a política de RLS é por linha, então já cobrem as colunas novas.
ALTER TABLE "lancamento" ADD COLUMN "importado_data" date;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "importado_valor" bigint;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_importado" CHECK (("lancamento"."importado_data" is null) = ("lancamento"."importado_valor" is null));