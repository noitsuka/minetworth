import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CabecalhoDaPagina } from '@/componentes/basicos';
import { AbasDoPlanejamento } from './abas';

export const metadata: Metadata = { title: 'Planejamento' };

export default function LayoutDoPlanejamento({ children }: { children: ReactNode }) {
  return (
    <>
      <CabecalhoDaPagina titulo="Planejamento" />
      <AbasDoPlanejamento />
      {children}
    </>
  );
}
