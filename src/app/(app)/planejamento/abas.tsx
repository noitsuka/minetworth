'use client';

import { usePathname } from 'next/navigation';
import { EscolhaPorLink } from '@/componentes/basicos';

const ABAS = [
  { href: '/planejamento', rotulo: 'Orçamentos' },
  { href: '/planejamento/metas', rotulo: 'Metas' },
  { href: '/planejamento/dividas', rotulo: 'Dívidas' },
] as const;

/** Abas por link, com as mesmas pílulas dos períodos. Fica no layout para não sumir enquanto a aba carrega. */
export function AbasDoPlanejamento() {
  const caminho = usePathname();
  return <EscolhaPorLink rotulo="Áreas do planejamento" opcoes={ABAS.map(({ href, rotulo }) => ({ href, rotulo, atual: caminho === href }))} />;
}
