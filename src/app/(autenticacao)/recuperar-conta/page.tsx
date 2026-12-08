import type { Metadata } from 'next';
import Link from 'next/link';
import { configuracaoDoDesafio } from '@/servidor/desafio';
import estilos from '../autenticacao.module.css';
import { FormularioDeRecuperacao } from '../formularios';

export const metadata: Metadata = { title: 'Recuperar a conta' };

export default async function PaginaDeRecuperacao() {
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">Recuperar a conta</h1>
        <p>Troque a senha com um dos códigos de recuperação que você guardou. Cada código vale uma vez.</p>
      </header>
      <FormularioDeRecuperacao desafio={await configuracaoDoDesafio()} />
      <p className={estilos.rodape}>
        Sem os códigos, não há como recuperar a conta: a MiNetworth não guarda e-mail nem telefone.
      </p>
      <p className={estilos.rodape}>
        <Link href="/entrar">Voltar para Entrar</Link>
      </p>
    </section>
  );
}
