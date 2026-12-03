-- Permissões do papel minetworth_app: só leitura e escrita de dados financeiros.
-- Ele não altera estrutura e não enxerga as tabelas de autenticação; as linhas
-- visíveis são filtradas pelas políticas de RLS criadas na migração anterior.
GRANT USAGE ON SCHEMA public TO minetworth_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  categoria, conta, recorrencia, divida, lancamento, meta, movimento_de_meta, orcamento, preferencia
  TO minetworth_app;--> statement-breakpoint

-- Uma transferência são duas linhas com o mesmo transferencia_id cuja soma é zero:
-- dinheiro não pode surgir nem sumir ao passar de uma conta para outra.
-- O gatilho é adiado para o fim da transação, quando as duas linhas já existem.
CREATE FUNCTION verificar_transferencia() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  alvo uuid;
  linhas integer;
  contas integer;
  soma bigint;
BEGIN
  FOREACH alvo IN ARRAY ARRAY[OLD.transferencia_id, NEW.transferencia_id] LOOP
    CONTINUE WHEN alvo IS NULL;
    SELECT count(*), count(DISTINCT conta_id), coalesce(sum(valor), 0)
      INTO linhas, contas, soma
      FROM lancamento
     WHERE transferencia_id = alvo;
    IF linhas <> 0 AND (linhas <> 2 OR contas <> 2 OR soma <> 0) THEN
      RAISE EXCEPTION 'Transferência % inconsistente: % lançamentos em % contas, soma %', alvo, linhas, contas, soma
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NULL;
END
$$;--> statement-breakpoint

CREATE CONSTRAINT TRIGGER transferencia_equilibrada
  AFTER INSERT OR UPDATE OR DELETE ON lancamento
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION verificar_transferencia();
