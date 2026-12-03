'use client';

import { Scale } from 'lucide-react';
import { useActionState } from 'react';
import { Botao } from '@/componentes/botao';
import { CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import type { EstadoDoFormulario } from '../../resultado';
import { ajustarSaldoDaConta } from '../acoes';
import estilos from '../contas.module.css';
import { lerRetorno } from '../formulario-de-conta';

export function AjustarSaldo({ id }: { id: string }) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(ajustarSaldoDaConta, null);
  const { erroGeral, erro } = lerRetorno(estado);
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
      <form action={acao} className={estilos.formulario}>
        {erroGeral}
        <input type="hidden" name="id" value={id} />
        <CampoValor rotulo="Saldo no extrato" name="saldo" permitirNegativo erro={erro('saldo')} ajuda="No cheque especial, use o sinal de menos." />
        <Botao type="submit" disabled={pendente}>
          {pendente ? 'Ajustando…' : 'Ajustar saldo'}
        </Botao>
      </form>
    </Dialogo>
  );
}
