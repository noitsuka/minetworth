import type { Metadata } from 'next';
import Link from 'next/link';
import estilos from '../autenticacao.module.css';
import { FormularioDeRecuperacao } from '../formularios';

export const metadata: Metadata = { title: 'Recuperar senha' };

export default function PaginaDeRecuperacao() {
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">Esqueci a senha</h1>
        <p>Informe o e-mail da conta. Enviaremos um link para você criar uma senha nova.</p>
      </header>
      <FormularioDeRecuperacao />
      <p className={estilos.rodape}>
        <Link href="/entrar">Voltar para a entrada</Link>
      </p>
    </section>
  );
}
