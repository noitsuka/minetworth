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
  type LucideIcon,
  Plus,
  Repeat,
  Settings,
  Target,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { IconeDoLink } from '@/componentes/pendente';
import { alternarValoresOcultos, sair } from './acoes-da-sessao';
import estilos from './casca.module.css';

type Secao = { href: Route; rotulo: string; icone: LucideIcon };

export const SECOES = [
  { href: '/painel', rotulo: 'Painel', icone: House },
  { href: '/lancamentos', rotulo: 'Lançamentos', icone: ArrowLeftRight },
  { href: '/contas', rotulo: 'Contas e cartões', icone: Wallet },
  { href: '/contas-fixas', rotulo: 'Contas fixas', icone: Repeat },
  { href: '/planejamento', rotulo: 'Planejamento', icone: Target },
  { href: '/calendario', rotulo: 'Calendário', icone: CalendarDays },
  { href: '/projecao', rotulo: 'Projeção', icone: TrendingUp },
  { href: '/relatorios', rotulo: 'Relatórios', icone: ChartColumn },
] as const satisfies readonly Secao[];

const CONFIGURACOES: Secao = { href: '/configuracoes', rotulo: 'Configurações', icone: Settings };

function estaAtiva(caminho: string, href: string): boolean {
  return caminho === href || caminho.startsWith(`${href}/`) || (href === '/contas' && caminho.startsWith('/cartoes'));
}

/**
 * Ícone do item: pulsa enquanto a página não chega, e o data-pendente do IconeDoLink faz a casca
 * marcar o item tocado antes da resposta do servidor. Numa rede lenta, sem isto, o item antigo
 * seguia marcado por mais de um segundo.
 */
function IconeDoItem({ icone: Icone }: { icone: LucideIcon }) {
  return (
    <span className={estilos.icone}>
      <IconeDoLink>
        <Icone aria-hidden />
      </IconeDoLink>
    </span>
  );
}

export function NavegacaoLateral() {
  const caminho = usePathname();
  const item = ({ href, rotulo, icone }: Secao) => (
    <Link href={href} className={estilos.item} aria-current={estaAtiva(caminho, href) ? 'page' : undefined}>
      <IconeDoItem icone={icone} />
      {rotulo}
    </Link>
  );
  return (
    <ul className={estilos.listaLateral}>
      {SECOES.map((secao) => (
        <li key={secao.href}>{item(secao)}</li>
      ))}
      <li className={estilos.separador}>{item(CONFIGURACOES)}</li>
    </ul>
  );
}

const NA_BARRA = ['/painel', '/lancamentos', '/projecao'] as const;
const NA_FOLHA: Secao[] = [...SECOES.filter((s) => !(NA_BARRA as readonly string[]).includes(s.href)), CONFIGURACOES];

/** Barra inferior do celular: três atalhos, o botão de lançar no meio e "Mais" para o resto. */
export function NavegacaoInferior({ oculto }: { oculto: boolean }) {
  const caminho = usePathname();
  const mais = useRef<HTMLDialogElement>(null);
  const [painel, lancamentos, projecao] = NA_BARRA.map((href) => SECOES.find((s) => s.href === href)!);
  // Seção que só existe na folha "Mais": o botão Mais fica marcado e diz ao leitor de tela qual é.
  const naFolha = NA_FOLHA.find((s) => estaAtiva(caminho, s.href));

  const item = (secao: Secao) => (
    <Link href={secao.href} className={estilos.itemInferior} aria-current={estaAtiva(caminho, secao.href) ? 'page' : undefined}>
      <IconeDoItem icone={secao.icone} />
      <span>{secao.rotulo}</span>
    </Link>
  );

  return (
    <>
      <nav className={estilos.barraInferior} aria-label="Navegação principal">
        {item(painel!)}
        {item(lancamentos!)}
        <Link href="/lancamentos/novo" className={estilos.lancar} aria-label="Novo lançamento">
          <IconeDoLink>
            <Plus aria-hidden />
          </IconeDoLink>
        </Link>
        {item(projecao!)}
        <button
          type="button"
          className={estilos.itemInferior}
          onClick={() => mais.current?.showModal()}
          aria-haspopup="dialog"
          data-atual={naFolha ? '' : undefined}
        >
          <span className={estilos.icone}>
            <Ellipsis aria-hidden />
          </span>
          <span>
            Mais
            {naFolha && <span className="so-leitor">, você está em {naFolha.rotulo}</span>}
          </span>
        </button>
      </nav>
      <dialog
        ref={mais}
        className={estilos.folhaMais}
        aria-labelledby="titulo-da-folha"
        onClick={(e) => e.target === e.currentTarget && mais.current?.close()}
      >
        <div className={estilos.topoDaFolha}>
          <h2 id="titulo-da-folha">Mais seções</h2>
          <button type="button" className={estilos.fechar} onClick={() => mais.current?.close()} aria-label="Fechar">
            <X aria-hidden />
          </button>
        </div>
        <ul className={estilos.listaDaFolha}>
          {NA_FOLHA.map(({ href, rotulo, icone }) => (
            <li key={href}>
              {/* A folha desce por cima da troca de página, que acontece por baixo sem animar. */}
              <Link
                href={href}
                className={estilos.item}
                transitionTypes={['pela-folha']}
                onClick={() => mais.current?.close()}
                aria-current={estaAtiva(caminho, href) ? 'page' : undefined}
              >
                <IconeDoItem icone={icone} />
                {rotulo}
              </Link>
            </li>
          ))}
        </ul>
        {/* No celular a barra lateral some: a preferência de valores e a saída ficam aqui, lado a lado,
            para não parecerem mais duas seções da lista. */}
        <div className={estilos.acoesDaFolha}>
          <form action={alternarValoresOcultos}>
            <ItemQueEnvia>
              {oculto ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
              {oculto ? 'Mostrar valores' : 'Ocultar valores'}
            </ItemQueEnvia>
          </form>
          <form action={sair}>
            <ItemQueEnvia>
              <LogOut aria-hidden />
              Sair
            </ItemQueEnvia>
          </form>
        </div>
      </dialog>
    </>
  );
}

/**
 * Item da folha que envia um formulário. Enquanto o servidor responde, o anel aparece (casca.module.css) e
 * outro toque não envia de novo: dois toques em "Ocultar valores" alternariam duas vezes.
 */
function ItemQueEnvia({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={estilos.item}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onClick={pending ? (e) => e.preventDefault() : undefined}
    >
      {children}
    </button>
  );
}
