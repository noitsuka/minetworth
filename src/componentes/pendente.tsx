'use client';

import Link, { useLinkStatus } from 'next/link';
import { type ComponentProps, type ReactNode, useEffect, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import estilos from './basicos.module.css';
import { Botao } from './botao';

/**
 * Conteúdo de um <Link> que pulsa enquanto a página seguinte não chega, só depois de
 * --atraso-pendente: navegação rápida não pisca. Numa rede lenta, sem isto o toque não dá retorno.
 * O data-pendente vale desde o toque, para quem estiliza em volta por [data-pendente].
 */
export function IconeDoLink({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span className={pending ? `${estilos.iconeDoLink} ${estilos.carregando}` : estilos.iconeDoLink} data-pendente={pending || undefined}>
      {children}
    </span>
  );
}

/**
 * Opção de EscolhaPorLink. A atual não navega de novo, porque o toque nela refazia a página e a
 * transição sem mudar nada; continua no Tab, anunciada como a atual (aria-current). Com outra opção
 * ainda carregando, tocar a atual navega, senão quem mudou de ideia acabaria na outra.
 */
export function LinkDaEscolha({ atual, children, ...props }: ComponentProps<typeof Link> & { atual: boolean }) {
  const link = useRef<HTMLAnchorElement>(null);
  const ficarNaAtual = (e: { preventDefault: () => void }) => {
    if (!link.current?.closest('nav')?.querySelector('[data-pendente]')) e.preventDefault();
  };
  return (
    <Link {...props} ref={link} aria-current={atual ? 'page' : undefined} onNavigate={atual ? ficarNaAtual : undefined}>
      <IconeDoLink>{children}</IconeDoLink>
    </Link>
  );
}

/**
 * Botão de envio de um formulário de Server Component (Ocultar valores, Sair): mostra o pendente do
 * próprio formulário como o Botao faz nos formulários de componente cliente. Num filtro (GET), quem
 * muda um campo e envia de novo não perde o que mudou: o pendente aparece, mas não bloqueia.
 */
export function BotaoDeEnvio(props: Omit<ComponentProps<typeof Botao>, 'type' | 'pendente' | 'reenviavel'>) {
  // Ação em texto é o endereço do next/form, que só navega; a que grava é a função da Server Action.
  // O method não distingue: o React não põe method no form de Server Action desenhado no cliente.
  const { pending, action } = useFormStatus();
  const navega = typeof action === 'string';
  const campoComFoco = useRef<string | null>(null);
  // A query nova remonta os campos do filtro (lancamentos/page.tsx): o Enter na busca deixaria o foco no body.
  useEffect(() => {
    if (navega) campoComFoco.current = document.activeElement?.id || null;
    else if (campoComFoco.current) {
      if (document.activeElement === document.body) document.getElementById(campoComFoco.current)?.focus();
      campoComFoco.current = null;
    }
  }, [navega]);
  return <Botao {...props} type="submit" pendente={pending} reenviavel={navega} />;
}
