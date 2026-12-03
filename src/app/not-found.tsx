import type { Metadata } from 'next';
import Link from 'next/link';
import { LinkDeBotao } from '@/componentes/botao';
import { SimboloDaMarca } from '@/componentes/marca';
import estilos from './(autenticacao)/autenticacao.module.css';

export const metadata: Metadata = { title: 'Página não encontrada' };

export default function PaginaNaoEncontrada() {
  return (
    <main className={estilos.pagina}>
      <Link href="/" className={estilos.marca}>
        <SimboloDaMarca tamanho={28} />
        MiNetworth
      </Link>
      <section className={estilos.cartao} aria-labelledby="titulo">
        <header>
          <h1 id="titulo">Página não encontrada</h1>
          <p>O endereço pode estar errado, ou a página mudou de lugar.</p>
        </header>
        <LinkDeBotao href="/">Ir para o início</LinkDeBotao>
      </section>
    </main>
  );
}
