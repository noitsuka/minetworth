import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Aviso } from '@/componentes/basicos';
import { obterSessao } from '@/servidor/sessao';
import estilos from '../autenticacao.module.css';
import { FormularioDeEntrada } from '../formularios';

export const metadata: Metadata = { title: 'Entrar' };

export default async function PaginaDeEntrada({ searchParams }: { searchParams: Promise<{ para?: string; senha?: string; email?: string; error?: string }> }) {
  // Quem já entrou não precisa desta tela.
  if (await obterSessao()) redirect('/painel');
  const { para, senha, email, error } = await searchParams;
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
      {/* O Better Auth acrescenta error= ao destino quando o link de confirmação expirou ou é inválido. */}
      {email === 'confirmado' &&
        (error ? (
          <Aviso tom="alerta" papel="alert">
            O link de confirmação expirou ou não é válido. Entre com seu e-mail e senha para receber outro.
          </Aviso>
        ) : (
          <Aviso tom="sucesso" papel="status">
            E-mail confirmado. Entre com sua senha para começar.
          </Aviso>
        ))}
      <FormularioDeEntrada para={para} />
      <p className={estilos.rodape}>
        Ainda não tem conta? <Link href="/criar-conta">Criar conta</Link>
      </p>
    </section>
  );
}
