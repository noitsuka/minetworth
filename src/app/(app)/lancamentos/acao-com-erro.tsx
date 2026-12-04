'use client';

import { CircleAlert } from 'lucide-react';
import { type ReactNode, useActionState } from 'react';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import type { EstadoDoFormulario } from '../resultado';
import estilos from './lancamentos.module.css';

/**
 * Formulário de um botão só (duplicar, marcar como pendente): se a regra recusar, o motivo
 * aparece logo abaixo do botão, em vez da tela de erro. `children` é o botão de envio.
 */
export function AcaoComErro({
  acao,
  campos,
  children,
}: {
  acao: (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;
  campos: Record<string, string>;
  children: ReactNode;
}) {
  const [estado, despachar] = useActionState(acao, null);
  const erro = estado && !estado.ok ? (estado.erro ?? 'Não foi possível concluir agora. Tente de novo.') : undefined;
  const formulario = useFocoNoErro(estado, Boolean(erro));
  return (
    <form ref={formulario} action={despachar}>
      {Object.entries(campos).map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      {children}
      {erro && (
        <p role="alert" className={estilos.erroDaAcao}>
          <CircleAlert aria-hidden />
          {erro}
        </p>
      )}
    </form>
  );
}
