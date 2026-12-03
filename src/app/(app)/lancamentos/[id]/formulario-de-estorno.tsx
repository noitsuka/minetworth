'use client';

import { Undo2 } from 'lucide-react';
import { useActionState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoTexto, CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import { textoDoValor } from '@/componentes/valor';
import type { EstadoDoFormulario } from '../../resultado';
import { estornar } from '../acoes';
import estilos from '../lancamentos.module.css';

/** Estorno total ou parcial de uma despesa: crédito ligado à compra original, que continua no histórico. */
export function FormularioDeEstorno({ id, hoje, maximo, noCartao }: { id: string; hoje: string; maximo: number; noCartao: boolean }) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(estornar, null);
  return (
    <Dialogo
      rotuloDoBotao={
        <>
          <Undo2 aria-hidden />
          Estornar
        </>
      }
      titulo="Registrar estorno"
      descricao={
        noCartao
          ? 'O valor volta como crédito na fatura e reduz o gasto da categoria. A compra original continua no histórico.'
          : 'O valor volta para a conta e reduz o gasto da categoria. A despesa original continua no histórico.'
      }
    >
      {estado?.ok ? (
        <Aviso tom="sucesso" papel="status">
          {estado.mensagem}
        </Aviso>
      ) : (
        <form action={acao} className={estilos.estorno}>
          {estado && !estado.ok && estado.erro && (
            <Aviso tom="alerta" papel="alert">
              {estado.erro}
            </Aviso>
          )}
          <input type="hidden" name="id" value={id} />
          <CampoValor rotulo="Valor estornado" name="valor" valorInicial={maximo} erro={estado && !estado.ok ? estado.campos?.valor : undefined} ajuda={`Até ${textoDoValor(maximo)}.`} />
          <CampoTexto rotulo="Data do estorno" name="data" type="date" defaultValue={hoje} />
          <Botao type="submit" disabled={pendente}>
            {pendente ? 'Registrando…' : 'Registrar estorno'}
          </Botao>
        </form>
      )}
    </Dialogo>
  );
}
