import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Aviso } from '@/componentes/basicos';
import { configuracaoDoDesafio } from '@/servidor/desafio';
import { obterSessao } from '@/servidor/sessao';
import estilos from '../autenticacao.module.css';
import { FormularioDeEntrada } from '../formularios';

export const metadata: Metadata = { title: 'Entrar' };

export default async function PaginaDeEntrada({ searchParams }: { searchParams: Promise<{ para?: string; senha?: string; restantes?: string }> }) {
  // Quem já entrou não precisa desta tela.
  if (await obterSessao()) redirect('/painel');
  const { para, senha, restantes } = await searchParams;
  const sobram = Number(restantes);
  return (
    <section className={estilos.cartao} aria-labelledby="titulo">
      <header>
        <h1 id="titulo">Entrar</h1>
        <p>Acesse suas contas, faturas e a projeção do mês.</p>
      </header>
      <FormularioDeEntrada
        para={para}
        desafio={await configuracaoDoDesafio()}
        aviso={
          senha === 'redefinida' && (
            <Aviso tom="sucesso" papel="status">
              Senha alterada, e todas as sessões da conta foram encerradas. Entre com a nova senha.
              {Number.isInteger(sobram) && sobram >= 0 && sobram <= 10 && (
                <>
                  {' '}
                  {sobram === 0
                    ? 'Não sobrou nenhum código de recuperação.'
                    : sobram === 1
                      ? 'Resta 1 código de recuperação.'
                      : `Restam ${sobram} códigos de recuperação.`}
                  {sobram <= 3 && ' Gere novos em Configurações, na parte de Segurança.'}
                </>
              )}
            </Aviso>
          )
        }
      />
      <p className={estilos.rodape}>
        Ainda não tem conta? <Link href="/criar-conta">Criar conta</Link>
      </p>
    </section>
  );
}
