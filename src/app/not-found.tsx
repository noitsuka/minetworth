import { getSessionCookie } from 'better-auth/cookies';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { LinkDeBotao } from '@/componentes/botao';
import { Marca } from '@/componentes/marca';
import estilos from './(autenticacao)/autenticacao.module.css';

export const metadata: Metadata = { title: 'Página não encontrada' };

/**
 * Endereço sem rota, inclusive dentro da área logada (/painel/nao-existe). Com o cookie de sessão, o
 * caminho de volta é o painel, e não a landing, que pedia mais um clique. O cookie pode ser de uma
 * sessão já encerrada: aí o painel manda para /entrar, e por isso o texto não afirma que ela vale.
 */
export default async function PaginaNaoEncontrada() {
  const logado = Boolean(getSessionCookie(await headers(), { cookiePrefix: 'minetworth' }));
  const destino = logado ? '/painel' : '/';
  return (
    <main className={estilos.pagina}>
      <Marca href={destino} />
      <section className={estilos.cartao} aria-labelledby="titulo">
        <header>
          <h1 id="titulo">Página não encontrada</h1>
          <p>O endereço pode estar errado, ou a página mudou de lugar.</p>
        </header>
        <LinkDeBotao href={destino}>{logado ? 'Ir para o painel' : 'Ir para o início'}</LinkDeBotao>
      </section>
    </main>
  );
}
