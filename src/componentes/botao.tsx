import Link from 'next/link';
import type { ComponentProps, MouseEvent, ReactNode } from 'react';
import estilos from './botao.module.css';

export type VarianteDeBotao = 'primario' | 'secundario' | 'fantasma' | 'perigo';

interface Aparencia {
  variante?: VarianteDeBotao;
  pequeno?: boolean;
  /** Botão só com ícone; exige aria-label. */
  icone?: boolean;
  largo?: boolean;
}

export function classesDeBotao({ variante = 'primario', pequeno, icone, largo }: Aparencia, extra?: string): string {
  return [estilos.botao, estilos[variante], pequeno && estilos.pequeno, icone && estilos.icone, largo && estilos.largo, extra]
    .filter(Boolean)
    .join(' ');
}

// O clique (e o Enter num campo do formulário, que clica no botão de envio) não envia de novo.
const impedirReenvio = (e: MouseEvent<HTMLButtonElement>) => e.preventDefault();

/**
 * Com `pendente` (só em componente cliente), o botão ganha o estado de envio: o rótulo pendente
 * ocupa a mesma célula do rótulo normal, então a largura não muda; o botão segue focável, com
 * aria-busy, e um indicador de progresso aparece depois de --atraso-pendente. Só com ícone, o
 * indicador toma o lugar do ícone e o rótulo pendente fica só para o leitor de tela. Com `reenviavel`
 * (um filtro GET), o pendente aparece sem bloquear outro envio, que troca a navegação em curso.
 *
 *   <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">Salvar</Botao>
 */
export function Botao({
  variante,
  pequeno,
  icone,
  largo,
  className,
  type = 'button',
  pendente,
  rotuloPendente,
  reenviavel,
  children,
  onClick,
  ...props
}: Aparencia & ComponentProps<'button'> & { pendente?: boolean; rotuloPendente?: ReactNode; reenviavel?: boolean }) {
  const bloqueado = pendente && !reenviavel;
  return (
    <button
      {...props}
      type={type}
      className={classesDeBotao({ variante, pequeno, icone, largo }, className)}
      aria-busy={pendente || undefined}
      aria-disabled={bloqueado || props['aria-disabled']}
      onClick={bloqueado ? impedirReenvio : onClick}
    >
      {pendente === undefined ? (
        children
      ) : (
        <span className={estilos.pilha}>
          <span aria-hidden={pendente || undefined}>{children}</span>
          <span aria-hidden={!pendente || undefined}>
            <span className={estilos.indicador} />
            {icone ? rotuloPendente && <span className="so-leitor">{rotuloPendente}</span> : (rotuloPendente ?? children)}
          </span>
        </span>
      )}
    </button>
  );
}

export function LinkDeBotao({ variante, pequeno, icone, largo, className, ...props }: Aparencia & ComponentProps<typeof Link>) {
  return <Link className={classesDeBotao({ variante, pequeno, icone, largo }, className)} {...props} />;
}
