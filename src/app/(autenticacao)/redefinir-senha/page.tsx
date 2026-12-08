import type { Metadata } from 'next';
import Link from 'next/link';
import { Aviso } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import estilos from '../autenticacao.module.css';
import { FormularioDeNovaSenha } from '../formularios';

export const metadata: Metadata = { title: 'Criar nova senha' };

export default async function PaginaDeNovaSenha({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  const valido = token && !error;
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">{valido ? 'Criar nova senha' : 'Este link não vale mais'}</h1>
        {valido && <p>Ao salvar, as outras sessões abertas da sua conta são encerradas.</p>}
      </header>
      {valido ? (
        <FormularioDeNovaSenha token={token} />
      ) : (
        <>
          <Aviso tom="alerta">
            Os links de redefinição valem por 1 hora e só podem ser usados uma vez. Quando a senha é trocada por um deles, os outros também deixam de valer.
          </Aviso>
          <LinkDeBotao href="/recuperar-senha" largo>
            Pedir um novo link
          </LinkDeBotao>
          <p className={estilos.rodape}>
            <Link href="/entrar">Voltar para Entrar</Link>
          </p>
        </>
      )}
    </section>
  );
}
