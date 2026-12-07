'use client';

import { Scale } from 'lucide-react';
import { useActionState } from 'react';
import { Botao } from '@/componentes/botao';
import { CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import type { EstadoDoFormulario } from '../../resultado';
import { ajustarSaldoDaConta } from '../acoes';
import estilos from '../contas.module.css';
import { BotoesDoFormulario, lerRetorno } from '../../retorno-do-formulario';

/** `saldo` vem preenchido para a pessoa só corrigir; com os valores ocultos, vem vazio. */
export function AjustarSaldo({ id, saldo }: { id: string; saldo: number | null }) {
  return (
    <Dialogo
      rotuloDoBotao={
        <>
          <Scale aria-hidden />
          Ajustar saldo
        </>
      }
      titulo="Ajustar saldo"
      descricao="Informe o saldo que o banco mostra hoje. A diferença entra como um ajuste de saldo, que não conta como receita nem como despesa."
    >
      {(fechar) => <FormularioDeAjuste id={id} saldo={saldo} aoCancelar={fechar} />}
    </Dialogo>
  );
}

/** Dentro do diálogo, e não em AjustarSaldo, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function FormularioDeAjuste({ id, saldo, aoCancelar }: { id: string; saldo: number | null; aoCancelar: () => void }) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(ajustarSaldoDaConta, null);
  const { erroGeral, erro, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      <input type="hidden" name="id" value={id} />
      <CampoValor
        rotulo="Saldo no extrato"
        name="saldo"
        permitirNegativo
        valorInicial={saldo}
        erro={erro('saldo')}
        ajuda="No cheque especial, use o sinal de menos."
      />
      <BotoesDoFormulario aoCancelar={aoCancelar}>
        <Botao type="submit" pendente={pendente} rotuloPendente="Ajustando…">
          Ajustar saldo
        </Botao>
      </BotoesDoFormulario>
    </form>
  );
}
