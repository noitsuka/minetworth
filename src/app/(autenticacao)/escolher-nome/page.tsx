import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { sair } from '@/app/(app)/acoes-da-sessao';
import { Botao } from '@/componentes/botao';
import { obterSessao } from '@/servidor/sessao';
import estilos from '../autenticacao.module.css';
import { FormularioDeEscolhaDeNome } from '../formularios';

export const metadata: Metadata = { title: 'Escolha seu nome de usuário' };

/** Só a sessão recém-aberta (15 minutos, o freshAge do Better Auth) prova a senha e o 2FA de agora. */
const abertaHaPouco = (criadaEm: Date) => Date.now() - new Date(criadaEm).getTime() < 15 * 60_000;

export default async function PaginaDeEscolhaDeNome() {
  const sessao = await obterSessao();
  if (!sessao) redirect('/entrar');
  // Como no cadastro: a resposta da própria ação traz os códigos e não pode redirecionar.
  if (sessao.user.username && !(await headers()).has('next-action')) redirect('/painel');
  const recente = abertaHaPouco(sessao.session.createdAt);
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      {recente || sessao.user.username ? (
        <FormularioDeEscolhaDeNome />
      ) : (
        <>
          <header>
            <h1 id="titulo">Escolha seu nome de usuário</h1>
            <p>A MiNetworth não usa mais e-mail. Daqui em diante, você entra com um nome de usuário e a sua senha, e o e-mail sai da conta.</p>
          </header>
          <form action={sair} className={estilos.formulario}>
            <p>Por segurança, entre de novo com seu e-mail e senha antes de escolher o nome.</p>
            <Botao type="submit" largo>
              Sair e entrar de novo
            </Botao>
          </form>
        </>
      )}
    </section>
  );
}
