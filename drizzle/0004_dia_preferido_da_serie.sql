-- Dia do mês da série quando o início cai num mês curto: salário do dia 31 que começa em
-- 30/04 volta ao 31 em maio. Nulo vale o dia do início, então as séries que já existem
-- seguem como estavam, sem preencher nada.
ALTER TABLE "recorrencia" ADD COLUMN "dia_preferido" smallint;--> statement-breakpoint
ALTER TABLE "recorrencia" ADD CONSTRAINT "recorrencia_dia_preferido" CHECK ("recorrencia"."dia_preferido" between 1 and 31);