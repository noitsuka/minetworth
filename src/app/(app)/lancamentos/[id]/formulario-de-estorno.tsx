'use client';

import { Undo2 } from 'lucide-react';
import { useActionState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoTexto, CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { textoDoValor } from '@/componentes/valor';
import type { EstadoDoFormulario } from '../../resultado';
import { estornar } from '../acoes';
import estilos from '../lancamentos.module.css';

/**
 * Estorno total ou parcial de uma despesa: crédito ligado à compra original, que continua no
 * histórico. Deu certo, a ação volta para esta página com o aviso, e a página remonta o diálogo.
 */
export function FormularioDeEstorno({
  id,
  hoje,
  maximo,
  noCartao,
  voltar,
}: {
  id: string;
  hoje: string;
  /** O que ainda dá para estornar da compra. */
  maximo: number;
  noCartao: boolean;
  voltar?: string | undefined;
}) {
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
      {(fechar) => <Formulario id={id} hoje={hoje} maximo={maximo} voltar={voltar} aoCancelar={fechar} />}
    </Dialogo>
  );
}

/** Dentro do diálogo, e não em FormularioDeEstorno, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function Formulario({
  id,
  hoje,
  maximo,
  voltar,
  aoCancelar,
}: {
  id: string;
  hoje: string;
  maximo: number;
  voltar?: string | undefined;
  aoCancelar: () => void;
}) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(estornar, null);
  const recusado = estado && !estado.ok ? estado : null;
  const formulario = useFocoNoErro(estado, Boolean(recusado));
  return (
    <form ref={formulario} action={acao} className={estilos.estorno} noValidate>
      {recusado?.erro && (
        <Aviso tom="alerta" papel="alert">
          {recusado.erro}
        </Aviso>
      )}
      <input type="hidden" name="id" value={id} />
      {voltar && <input type="hidden" name="voltar" value={voltar} />}
      <CampoValor rotulo="Valor estornado" name="valor" valorInicial={maximo} erro={recusado?.campos?.valor} ajuda={`Até ${textoDoValor(maximo)}.`} />
      <CampoTexto rotulo="Data do estorno" name="data" type="date" defaultValue={recusado?.valores?.data || hoje} erro={recusado?.campos?.data} />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={aoCancelar}>
          Cancelar
        </Botao>
        <Botao type="submit" disabled={pendente}>
          {pendente ? 'Registrando…' : 'Registrar estorno'}
        </Botao>
      </div>
    </form>
  );
}
