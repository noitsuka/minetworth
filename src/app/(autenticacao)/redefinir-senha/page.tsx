import type { Metadata } from 'next';
import Link from 'next/link';
import { Aviso } from '@/componentes/basicos';
import estilos from '../autenticacao.module.css';
import { FormularioDeNovaSenha } from '../formularios';

export const metadata: Metadata = { title: 'Nova senha' };

export default async function PaginaDeNovaSenha({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  const valido = token && !error;
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">Criar nova senha</h1>
        {valido && <p>Ao salvar, as outras sessões abertas da sua conta são encerradas.</p>}
      </header>
      {valido ? (
        <FormularioDeNovaSenha token={token} />
      ) : (
        <>
          <Aviso tom="alerta" titulo="Link inválido ou expirado">
            Os links de redefinição valem por 1 hora e só podem ser usados uma vez. <Link href="/recuperar-senha">Pedir um novo link</Link>.
          </Aviso>
          <p className={estilos.rodape}>
            <Link href="/entrar">Voltar para a entrada</Link>
          </p>
        </>
      )}
    </section>
  );
}
