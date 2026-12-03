import Link from 'next/link';
import type { ComponentProps } from 'react';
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

export function Botao({ variante, pequeno, icone, largo, className, type = 'button', ...props }: Aparencia & ComponentProps<'button'>) {
  return <button type={type} className={classesDeBotao({ variante, pequeno, icone, largo }, className)} {...props} />;
}

export function LinkDeBotao({ variante, pequeno, icone, largo, className, ...props }: Aparencia & ComponentProps<typeof Link>) {
  return <Link className={classesDeBotao({ variante, pequeno, icone, largo }, className)} {...props} />;
}
