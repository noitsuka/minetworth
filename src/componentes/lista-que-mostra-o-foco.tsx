'use client';

import type { ComponentProps } from 'react';

/**
 * Lista que rola de lado e traz inteiro para a vista o item que recebe foco pelo teclado. Sozinho, o
 * navegador só rola quando o item está todo fora da vista: o que estava pela metade ficava cortado,
 * com o anel aberto. O foco do toque ou do clique não rola: tiraria o link de baixo do dedo antes de
 * ele subir, e a navegação se perderia.
 */
export function ListaQueMostraOFoco(props: ComponentProps<'ul'>) {
  return (
    <ul
      {...props}
      onFocusCapture={(e) => {
        const alvo = e.target as Element;
        if (alvo.matches(':focus-visible')) alvo.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }}
    />
  );
}
