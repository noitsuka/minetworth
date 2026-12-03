import type { Metadata } from 'next';
import Link from 'next/link';
import estilos from '../autenticacao.module.css';
import { FormularioDeCadastro } from '../formularios';

export const metadata: Metadata = { title: 'Criar conta' };

export default function PaginaDeCadastro() {
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">Criar conta</h1>
        <p>Gratuito. Seus dados financeiros ficam só com você.</p>
      </header>
      <FormularioDeCadastro />
      <p className={estilos.rodape}>
        Já tem conta? <Link href="/entrar">Entrar</Link>
      </p>
    </section>
  );
}
