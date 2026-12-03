import { LogOut, Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Botao, LinkDeBotao } from '@/componentes/botao';
import { SimboloDaMarca } from '@/componentes/marca';
import { obterContexto } from '@/servidor/sessao';
import { sair } from './acoes-da-sessao';
import { AvisoDaAcao } from './aviso-da-acao';
import estilos from './casca.module.css';
import { NavegacaoInferior, NavegacaoLateral } from './navegacao';

export default async function LayoutDaAreaLogada({ children }: { children: React.ReactNode }) {
  const contexto = await obterContexto();
  if (!contexto.concluiuBoasVindas) redirect('/boas-vindas');

  return (
    <div className={estilos.casca}>
      <a href="#conteudo" className={estilos.pular}>
        Pular para o conteúdo
      </a>
      <aside className={estilos.lateral}>
        <Link href="/painel" className={estilos.marca}>
          <SimboloDaMarca />
          MiNetworth
        </Link>
        <LinkDeBotao href="/lancamentos/novo" largo>
          <Plus aria-hidden />
          Novo lançamento
        </LinkDeBotao>
        <nav aria-label="Seções">
          <NavegacaoLateral />
        </nav>
        <div className={estilos.usuario}>
          <div>
            <strong>{contexto.nome}</strong>
            <span>{contexto.email}</span>
          </div>
          <form action={sair}>
            <Botao type="submit" variante="fantasma" pequeno>
              <LogOut aria-hidden />
              Sair
            </Botao>
          </form>
        </div>
      </aside>
      <main id="conteudo" className={estilos.conteudo}>
        {children}
      </main>
      <NavegacaoInferior />
      <AvisoDaAcao />
    </div>
  );
}
