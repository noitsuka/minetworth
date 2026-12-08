import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { configuracaoDoDesafio } from '@/servidor/desafio';
import { obterSessao } from '@/servidor/sessao';
import estilos from '../autenticacao.module.css';
import { FormularioDeCadastro } from '../formularios';

export const metadata: Metadata = { title: 'Criar conta' };

export default async function PaginaDeCadastro() {
  // Quem já entrou não precisa desta tela. Menos na resposta do próprio cadastro: a ação grava o cookie
  // da sessão, o Next renderiza a página de novo na mesma requisição (com o cabeçalho next-action), e
  // redirecionar ali tiraria da tela os códigos de recuperação, que só existem nessa resposta.
  if ((await obterSessao()) && !(await headers()).has('next-action')) redirect('/painel');
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <FormularioDeCadastro desafio={await configuracaoDoDesafio()} />
    </section>
  );
}
