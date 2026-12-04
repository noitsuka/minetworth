'use client';

import { useLinkStatus } from 'next/link';
import type { ReactNode } from 'react';
import estilos from './basicos.module.css';

/**
 * Ícone dentro de um <Link> que pulsa enquanto a página seguinte não chega. As páginas do
 * app são dinâmicas e sem loading.tsx: numa rede lenta, sem isto o toque não dá retorno.
 */
export function IconeDoLink({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return <span className={pending ? `${estilos.iconeDoLink} ${estilos.carregando}` : estilos.iconeDoLink}>{children}</span>;
}
