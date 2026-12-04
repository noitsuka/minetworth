-- Conta onde o dinheiro da meta está guardado (opcional). Só a reserva guardada nas contas do
-- dia a dia sai do livre para gastar; numa conta de investimento, ela já saiu dele.
-- O "set null" anula só conta_id: com a lista de colunas (Postgres 15+), excluir a conta
-- desliga a meta sem tocar em usuario_id, que é not null e faz parte da chave composta.
ALTER TABLE "meta" ADD COLUMN "conta_id" uuid;--> statement-breakpoint
ALTER TABLE "meta" ADD CONSTRAINT "meta_usuario_id_conta_id_conta_usuario_id_id_fk" FOREIGN KEY ("usuario_id","conta_id") REFERENCES "public"."conta"("usuario_id","id") ON DELETE SET NULL ("conta_id") ON UPDATE no action;
