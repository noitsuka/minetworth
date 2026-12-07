import Link from 'next/link';
import estilos from './marca.module.css';

/** Símbolo da MiNetworth: um saldo que sobe em degraus, como o gráfico do saldo dia a dia. */
export function SimboloDaMarca({ tamanho = 24 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" aria-hidden focusable="false">
      <rect width="24" height="24" rx="7" fill="var(--marca)" />
      <path d="M5.5 16.5h4v-4h4v-4h5" fill="none" stroke="var(--sobre-marca)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Símbolo e nome, iguais em todas as telas. Com `href`, é um link com alvo de 44 px; sem ele,
 * só a marca (como nas boas-vindas). O símbolo não encolhe: num topo apertado ele sumia em 320 px,
 * então quem usa a marca precisa deixar espaço para ela inteira.
 */
export function Marca({ href, className }: { href?: string; className?: string }) {
  const classes = [estilos.marca, className].filter(Boolean).join(' ');
  const conteudo = (
    <>
      <SimboloDaMarca tamanho={28} />
      MiNetworth
    </>
  );
  return href ? (
    <Link href={href as never} className={classes}>
      {conteudo}
    </Link>
  ) : (
    <p className={classes}>{conteudo}</p>
  );
}
