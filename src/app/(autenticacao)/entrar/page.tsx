import type { Metadata } from 'next';
import Link from 'next/link';
import { Aviso } from '@/componentes/basicos';
import estilos from '../autenticacao.module.css';
import { FormularioDeEntrada } from '../formularios';

export const metadata: Metadata = { title: 'Entrar' };

export default async function PaginaDeEntrada({ searchParams }: { searchParams: Promise<{ para?: string; senha?: string }> }) {
  const { para, senha } = await searchParams;
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">Entrar</h1>
        <p>Acesse suas contas, faturas e a projeção do mês.</p>
      </header>
      {senha === 'redefinida' && (
        <Aviso tom="sucesso" papel="status">
          Senha alterada. Entre com a nova senha.
        </Aviso>
      )}
      <FormularioDeEntrada para={para} />
      <p className={estilos.rodape}>
        Ainda não tem conta? <Link href="/criar-conta">Criar conta</Link>
      </p>
    </section>
  );
}
