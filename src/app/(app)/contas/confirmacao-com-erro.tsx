'use client';

import { CircleAlert } from 'lucide-react';
import { type ReactNode, useActionState } from 'react';
import { Botao, type VarianteDeBotao } from '@/componentes/botao';
import { Dialogo } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import type { EstadoDoFormulario } from '../resultado';
import estilos from './contas.module.css';

/**
 * Confirmação de uma ação que a regra de negócio pode recusar (excluir conta com
 * transferências, por exemplo): o motivo aparece no próprio diálogo, no lugar da descrição.
 * O vermelho fica para o que apaga dados; quem só move valores passa outra variante.
 */
export function ConfirmacaoComErro({
  acao,
  campos,
  rotulo,
  titulo,
  descricao,
  confirmar,
  varianteDoBotao = 'fantasma',
  varianteDoConfirmar = 'perigo',
}: {
  acao: (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;
  campos: Record<string, string>;
  rotulo: ReactNode;
  titulo: string;
  descricao: ReactNode;
  confirmar: string;
  varianteDoBotao?: VarianteDeBotao;
  varianteDoConfirmar?: VarianteDeBotao;
}) {
  const [estado, despachar] = useActionState(acao, null);
  const erro = estado && !estado.ok ? estado.erro : undefined;
  return (
    <Dialogo
      rotuloDoBotao={rotulo}
      varianteDoBotao={varianteDoBotao}
      titulo={titulo}
      descricao={
        erro ? (
          <span role="alert" className={estilos.erroNaConfirmacao}>
            <CircleAlert aria-hidden />
            {erro}
          </span>
        ) : (
          descricao
        )
      }
    >
      {(fechar) => (
        <form action={despachar} className={estilosDoDialogo.acoes}>
          {Object.entries(campos).map(([nome, valor]) => (
            <input key={nome} type="hidden" name={nome} value={valor} />
          ))}
          {/* Botão comum: um submit com formMethod="dialog" ainda dispara a Server Action no React. */}
          <Botao variante="secundario" onClick={fechar}>
            Cancelar
          </Botao>
          {/* Sem desabilitar no envio: o foco fica no botão e o motivo da recusa é anunciado pela descrição. */}
          <Botao type="submit" variante={varianteDoConfirmar}>
            {confirmar}
          </Botao>
        </form>
      )}
    </Dialogo>
  );
}
