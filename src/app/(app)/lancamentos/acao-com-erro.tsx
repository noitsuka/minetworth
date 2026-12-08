'use client';

import { CircleAlert } from 'lucide-react';
import { type ComponentProps, type MouseEvent, type ReactNode, cloneElement, isValidElement, useActionState } from 'react';
import { Botao } from '@/componentes/botao';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import type { EstadoDoFormulario } from '../resultado';
import estilos from './lancamentos.module.css';

// Como no Botao: enquanto a ação roda, outro clique (ou Enter) não envia de novo.
const impedirReenvio = (e: MouseEvent) => e.preventDefault();

/**
 * Formulário de um botão só (duplicar, marcar como pendente): se a regra recusar, o motivo
 * aparece logo abaixo do botão, em vez da tela de erro. `children` é o botão de envio, que ganha
 * aria-busy enquanto a ação roda (o menu de ações desenha o anel). Com `botao`, `children` vira o
 * rótulo de um Botao de envio que mostra o estado pendente.
 */
export function AcaoComErro({
  acao,
  campos,
  botao,
  children,
}: {
  acao: (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;
  campos: Record<string, string>;
  botao?: Omit<ComponentProps<typeof Botao>, 'type' | 'pendente' | 'children'>;
  children: ReactNode;
}) {
  const [estado, despachar, pendente] = useActionState(acao, null);
  const erro = estado && !estado.ok ? (estado.erro ?? 'Não foi possível concluir agora. Tente de novo.') : undefined;
  const formulario = useFocoNoErro(estado, Boolean(erro));
  return (
    <form ref={formulario} action={despachar}>
      {Object.entries(campos).map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      {botao ? (
        <Botao type="submit" {...botao} pendente={pendente}>
          {children}
        </Botao>
      ) : pendente && isValidElement<{ 'aria-busy'?: boolean; 'aria-disabled'?: boolean; onClick?: (e: MouseEvent) => void }>(children) ? (
        // aria-disabled, como no Botao: o leitor de tela costuma calar o aria-busy de um botão.
        cloneElement(children, { 'aria-busy': true, 'aria-disabled': true, onClick: impedirReenvio })
      ) : (
        children
      )}
      {erro && (
        <p role="alert" className={estilos.erroDaAcao}>
          <CircleAlert aria-hidden />
          {erro}
        </p>
      )}
    </form>
  );
}
