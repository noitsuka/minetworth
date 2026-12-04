'use client';

import {
  ArrowLeftRight,
  CalendarDays,
  ChartColumn,
  Ellipsis,
  Eye,
  EyeOff,
  House,
  LogOut,
  Plus,
  Repeat,
  Settings,
  Target,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import { IconeDoLink } from '@/componentes/pendente';
import { alternarValoresOcultos, sair } from './acoes-da-sessao';
import estilos from './casca.module.css';

export const SECOES = [
  { href: '/painel', rotulo: 'Painel', icone: House },
  { href: '/lancamentos', rotulo: 'Lançamentos', icone: ArrowLeftRight },
  { href: '/contas', rotulo: 'Contas e cartões', icone: Wallet },
  { href: '/contas-fixas', rotulo: 'Contas fixas', icone: Repeat },
  { href: '/planejamento', rotulo: 'Planejamento', icone: Target },
  { href: '/calendario', rotulo: 'Calendário', icone: CalendarDays },
  { href: '/projecao', rotulo: 'Projeção', icone: TrendingUp },
  { href: '/relatorios', rotulo: 'Relatórios', icone: ChartColumn },
] as const;

function estaAtiva(caminho: string, href: string): boolean {
  return caminho === href || caminho.startsWith(`${href}/`) || (href === '/contas' && caminho.startsWith('/cartoes'));
}

export function NavegacaoLateral() {
  const caminho = usePathname();
  return (
    <ul className={estilos.listaLateral}>
      {SECOES.map(({ href, rotulo, icone: Icone }) => (
        <li key={href}>
          <Link href={href} className={estilos.item} aria-current={estaAtiva(caminho, href) ? 'page' : undefined}>
            <IconeDoLink>
              <Icone aria-hidden />
            </IconeDoLink>
            {rotulo}
          </Link>
        </li>
      ))}
      <li className={estilos.separador}>
        <Link href="/configuracoes" className={estilos.item} aria-current={estaAtiva(caminho, '/configuracoes') ? 'page' : undefined}>
          <Settings aria-hidden />
          Configurações
        </Link>
      </li>
    </ul>
  );
}

const NA_BARRA = ['/painel', '/lancamentos', '/projecao'] as const;

/** Barra inferior do celular: três atalhos, o botão de lançar no meio e "Mais" para o resto. */
export function NavegacaoInferior({ oculto }: { oculto: boolean }) {
  const caminho = usePathname();
  const mais = useRef<HTMLDialogElement>(null);
  const [painel, lancamentos, projecao] = NA_BARRA.map((href) => SECOES.find((s) => s.href === href)!);
  // Seção que só existe na folha "Mais": o botão Mais fica marcado, como os atalhos da barra.
  const naFolha = !NA_BARRA.some((href) => estaAtiva(caminho, href));

  const item = (secao: (typeof SECOES)[number]) => {
    const Icone = secao.icone;
    return (
      <Link href={secao.href} className={estilos.itemInferior} aria-current={estaAtiva(caminho, secao.href) ? 'page' : undefined}>
        <IconeDoLink>
          <Icone aria-hidden />
        </IconeDoLink>
        <span>{secao.rotulo}</span>
      </Link>
    );
  };

  return (
    <>
      <nav className={estilos.barraInferior} aria-label="Navegação principal">
        {item(painel!)}
        {item(lancamentos!)}
        <Link href="/lancamentos/novo" className={estilos.lancar} aria-label="Novo lançamento">
          <Plus aria-hidden />
        </Link>
        {item(projecao!)}
        <button
          type="button"
          className={estilos.itemInferior}
          onClick={() => mais.current?.showModal()}
          aria-haspopup="dialog"
          aria-current={naFolha ? 'page' : undefined}
        >
          <Ellipsis aria-hidden />
          <span>Mais</span>
        </button>
      </nav>
      <dialog ref={mais} className={estilos.folhaMais} aria-label="Mais seções" onClick={(e) => e.target === e.currentTarget && mais.current?.close()}>
        <div className={estilos.topoDaFolha}>
          <strong>Seções</strong>
          <button type="button" className={estilos.fechar} onClick={() => mais.current?.close()} aria-label="Fechar">
            <X aria-hidden />
          </button>
        </div>
        <ul className={estilos.listaDaFolha}>
          {[...SECOES.filter((s) => !(NA_BARRA as readonly string[]).includes(s.href)), { href: '/configuracoes', rotulo: 'Configurações', icone: Settings } as const].map(
            ({ href, rotulo, icone: Icone }) => (
              <li key={href}>
                <Link href={href} className={estilos.item} onClick={() => mais.current?.close()} aria-current={estaAtiva(caminho, href) ? 'page' : undefined}>
                  <Icone aria-hidden />
                  {rotulo}
                </Link>
              </li>
            ),
          )}
        </ul>
        {/* No celular a barra lateral some: a preferência de valores e a saída ficam aqui. */}
        <div className={estilos.sairDaFolha}>
          <form action={alternarValoresOcultos}>
            <button type="submit" className={estilos.item}>
              {oculto ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
              {oculto ? 'Mostrar valores' : 'Ocultar valores'}
            </button>
          </form>
          <form action={sair}>
            <button type="submit" className={estilos.item}>
              <LogOut aria-hidden />
              Sair
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
