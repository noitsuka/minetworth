import { ArrowUpRight } from 'lucide-react';

// Só o apelido: o nome real aparece em público quando o autor decidir.
export const AUTOR = { nome: 'noitsuka', perfil: 'https://github.com/noitsuka' } as const;

/** Assinatura dos rodapés públicos. Quem usa dá o estilo do link (alvo de 44 px). */
export function FeitoPor() {
  return (
    <span>
      Feito por{' '}
      <a href={AUTOR.perfil} rel="author">
        {AUTOR.nome}
        <span className="so-leitor"> (perfil no GitHub, site externo)</span>
        <ArrowUpRight aria-hidden size={14} />
      </a>
    </span>
  );
}
