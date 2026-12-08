import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { obterSessao } from '@/servidor/sessao';
import estilos from '../autenticacao.module.css';
import { FormularioDeCadastro } from '../formularios';

export const metadata: Metadata = { title: 'Criar conta' };

export default async function PaginaDeCadastro() {
  // Quem já entrou não precisa desta tela.
  if (await obterSessao()) redirect('/painel');
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">Criar conta</h1>
        <p>Depois do cadastro, você confirma o e-mail pelo link que vamos mandar.</p>
      </header>
      <FormularioDeCadastro />
      <p className={estilos.rodape}>
        Já tem conta? <Link href="/entrar">Entrar</Link>
      </p>
    </section>
  );
}
