/**
 * Símbolo da MiNetworth: um saldo que sobe em degraus, como o gráfico do saldo dia a dia.
 */
export function SimboloDaMarca({ tamanho = 24 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" aria-hidden focusable="false">
      <rect width="24" height="24" rx="7" fill="var(--marca)" />
      <path d="M5.5 16.5h4v-4h4v-4h5" fill="none" stroke="var(--sobre-marca)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
