import type { ReactNode } from 'react';
import { CabecalhoDaPagina } from '@/componentes/basicos';
import { AbasDoPlanejamento } from './abas';

export default function LayoutDoPlanejamento({ children }: { children: ReactNode }) {
  return (
    <>
      <CabecalhoDaPagina titulo="Planejamento" />
      <AbasDoPlanejamento />
      {children}
    </>
  );
}
