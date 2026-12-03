import type { Metadata } from 'next';
import Link from 'next/link';
import estilos from '../../autenticacao.module.css';
import { FormularioDeVerificacao } from '../../formularios';

export const metadata: Metadata = { title: 'Verificação em duas etapas' };

export default async function PaginaDeVerificacao({ searchParams }: { searchParams: Promise<{ para?: string }> }) {
  const { para } = await searchParams;
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">Verificação em duas etapas</h1>
        <p>Abra o app autenticador no celular e digite o código da MiNetworth.</p>
      </header>
      <FormularioDeVerificacao para={para} />
      <p className={estilos.rodape}>
        <Link href="/entrar">Voltar para a entrada</Link>
      </p>
    </section>
  );
}
