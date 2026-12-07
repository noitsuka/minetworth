'use client';

import { useLinkStatus } from 'next/link';
import type { ReactNode } from 'react';
import estilos from './basicos.module.css';

/**
 * Conteúdo de um <Link> que pulsa enquanto a página seguinte não chega, só depois de
 * --atraso-pendente: navegação rápida não pisca. Numa rede lenta, sem isto o toque não dá retorno.
 * O data-pendente vale desde o toque, para quem estiliza em volta por [data-pendente].
 */
export function IconeDoLink({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span className={pending ? `${estilos.iconeDoLink} ${estilos.carregando}` : estilos.iconeDoLink} data-pendente={pending || undefined}>
      {children}
    </span>
  );
}
