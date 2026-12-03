'use client';

import { CircleAlert } from 'lucide-react';
import { type ComponentProps, useActionState } from 'react';
import { ConfirmarAcao } from '@/componentes/dialogo';
import type { EstadoDoFormulario } from '../resultado';
import estilos from './contas.module.css';

/**
 * ConfirmarAcao para ações que a regra de negócio pode recusar (excluir conta com
 * transferências, por exemplo): o motivo aparece no próprio diálogo, no lugar da descrição.
 */
export function ConfirmacaoComErro({
  acao,
  descricao,
  ...props
}: Omit<ComponentProps<typeof ConfirmarAcao>, 'acao'> & {
  acao: (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;
}) {
  const [estado, despachar] = useActionState(acao, null);
  const erro = estado && !estado.ok ? estado.erro : undefined;
  return (
    <ConfirmarAcao
      {...props}
      acao={despachar}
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
    />
  );
}
