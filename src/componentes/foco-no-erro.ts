'use client';

import { useEffect, useRef } from 'react';

/**
 * Depois de um envio recusado, leva o foco ao primeiro campo com erro ou, sem campo
 * marcado, ao aviso geral. Um botão com `disabled` durante o envio perde o foco, que cai no
 * <body>; com `pendente` o botão fica focável, mas é no erro que a pessoa precisa chegar.
 *
 * `estado` é o retorno da Server Action (um objeto novo a cada envio); `temErro` diz se
 * esse retorno é uma recusa.
 */
export function useFocoNoErro<T extends HTMLElement = HTMLFormElement>(estado: unknown, temErro: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!temErro || !ref.current) return;
    const alvo =
      ref.current.querySelector<HTMLElement>('[aria-invalid="true"]') ?? ref.current.querySelector<HTMLElement>('[role="alert"]');
    if (!alvo) return;
    if (!alvo.matches('input, select, textarea, button')) alvo.tabIndex = -1;
    alvo.focus();
  }, [estado, temErro]);
  return ref;
}
