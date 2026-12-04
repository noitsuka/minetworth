'use client';

import Link from 'next/link';
import { Botao, LinkDeBotao } from '@/componentes/botao';
import { SimboloDaMarca } from '@/componentes/marca';
import estilos from './(autenticacao)/autenticacao.module.css';

/**
 * Erro fora da área logada ou no próprio layout dela (por exemplo, a sessão que não pôde
 * ser lida). Fica dentro do layout raiz, com o idioma e o tema da página.
 */
export default function ErroDaAplicacao({ error, retry }: { error: unknown; retry: () => void }) {
  const codigo = error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : null;
  return (
    <main className={estilos.pagina}>
      <Link href="/" className={estilos.marca}>
        <SimboloDaMarca tamanho={28} />
        MiNetworth
      </Link>
      <section className={estilos.cartao} aria-labelledby="titulo-do-erro">
        <header>
          <h1 id="titulo-do-erro">Algo deu errado</h1>
          <p>
            A página não abriu por um erro do app. Tente de novo em instantes.
            {codigo && (
              <>
                {' '}
                Código do erro: <code>{codigo}</code>.
              </>
            )}
          </p>
        </header>
        <Botao onClick={() => retry()}>Tentar de novo</Botao>
        <LinkDeBotao href="/" variante="secundario">
          Ir para o início
        </LinkDeBotao>
      </section>
    </main>
  );
}
