/** "dezembro de 2026" vira "Dezembro de 2026": os nomes de mês saem em minúscula do formatador. */
export const capitalizar = (texto: string) => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;

/** "1 dívida", "3 dívidas", "1.200 transações". */
export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
