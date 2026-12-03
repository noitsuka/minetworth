'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import estilos from './planejamento.module.css';

const ABAS = [
  { href: '/planejamento', rotulo: 'Orçamentos' },
  { href: '/planejamento/metas', rotulo: 'Metas' },
  { href: '/planejamento/dividas', rotulo: 'Dívidas' },
] as const;

/** Abas por link, que funcionam sem JavaScript. Fica no layout para não sumir enquanto a aba carrega. */
export function AbasDoPlanejamento() {
  const caminho = usePathname();
  return (
    <nav aria-label="Áreas do planejamento" className={estilos.abas}>
      <ul>
        {ABAS.map(({ href, rotulo }) => (
          <li key={href}>
            <Link href={href} aria-current={caminho === href ? 'page' : undefined}>
              {rotulo}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
