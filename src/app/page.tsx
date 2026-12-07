import { getSessionCookie } from 'better-auth/cookies';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { Aviso } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { Marca } from '@/componentes/marca';
import recortes from '../../public/capturas/recortes.json';
import estilos from './landing.module.css';

export const metadata: Metadata = {
  title: { absolute: 'MiNetworth: quanto você pode gastar até o fim do mês' },
  description:
    'Controle financeiro pessoal para quem usa cartão de crédito, parcela e paga contas todo mês: saldo dia a dia, faturas, contas fixas e um simulador que não mexe nos seus dados.',
};

/**
 * Recorte de uma tela real com dados fictícios, gerado por scripts/capturas.ts, que também grava as
 * medidas. Até 480 px vai a versão tirada numa janela de celular; acima, a de desktop; as duas em
 * tamanho real. <picture> escolhe o tema, coisa que next/image não faz.
 */
function Recorte({ nome, descricao, prioridade = false }: { nome: keyof typeof recortes; descricao: string; prioridade?: boolean }) {
  const { desktop, celular } = recortes[nome];
  const arquivo = (variante: 'desktop' | 'celular', tema: 'claro' | 'escuro') => `/capturas/${nome}-${variante}-${tema}`;
  const desktopEm = (tema: 'claro' | 'escuro') => `${arquivo('desktop', tema)}.webp 1x, ${arquivo('desktop', tema)}-2x.webp 2x`;
  return (
    <picture className={estilos.recorte}>
      <source media="(max-width: 480px) and (prefers-color-scheme: dark)" srcSet={`${arquivo('celular', 'escuro')}-2x.webp 2x`} width={celular[0]} height={celular[1]} />
      <source media="(max-width: 480px)" srcSet={`${arquivo('celular', 'claro')}-2x.webp 2x`} width={celular[0]} height={celular[1]} />
      <source media="(prefers-color-scheme: dark)" srcSet={desktopEm('escuro')} />
      <img
        src={`${arquivo('desktop', 'claro')}.webp`}
        srcSet={desktopEm('claro')}
        alt={descricao}
        width={desktop[0]}
        height={desktop[1]}
        loading={prioridade ? 'eager' : 'lazy'}
        fetchPriority={prioridade ? 'high' : 'auto'}
        decoding="async"
      />
    </picture>
  );
}

export default async function PaginaInicial({ searchParams }: { searchParams: Promise<{ conta?: string }> }) {
  const { conta } = await searchParams;
  // Só a presença do cookie, sem ir ao banco: se a sessão tiver expirado, o painel manda para a entrada.
  const logado = Boolean(getSessionCookie(await headers(), { cookiePrefix: 'minetworth' }));
  return (
    <div className={estilos.pagina}>
      <header className={estilos.topo}>
        <Marca href="/" />
        <nav className={estilos.acessos} aria-label="Acesso">
          {logado ? (
            <LinkDeBotao href="/painel" variante="secundario" pequeno>
              Abrir o painel
            </LinkDeBotao>
          ) : (
            <>
              <Link href="/entrar" className={estilos.entrar}>
                Entrar
              </Link>
              <LinkDeBotao href="/criar-conta" variante="secundario" pequeno>
                Criar conta
              </LinkDeBotao>
            </>
          )}
        </nav>
      </header>

      <main>
        {conta === 'excluida' && (
          <div className={estilos.recado}>
            <Aviso tom="sucesso" papel="status">
              Sua conta e todos os seus dados foram excluídos.
            </Aviso>
          </div>
        )}

        <section className={estilos.abertura} aria-labelledby="titulo">
          <h1 id="titulo">Saiba quanto você pode gastar até o fim do mês.</h1>
          <p>
            A MiNetworth junta suas contas, cartões e contas fixas e mostra o saldo de cada dia até o fim do mês, já contando o salário que vai cair e as faturas
            que vão vencer.
          </p>
          <div className={estilos.chamadas}>
            {logado ? (
              <LinkDeBotao href="/painel">Abrir o painel</LinkDeBotao>
            ) : (
              <>
                <LinkDeBotao href="/criar-conta">Criar conta gratuita</LinkDeBotao>
                <LinkDeBotao href="/entrar" variante="secundario">
                  Já tenho conta
                </LinkDeBotao>
              </>
            )}
          </div>
          <p className={estilos.letraMiuda}>Sem anúncios. Seus lançamentos não são vendidos nem usados para publicidade.</p>
          <p className={estilos.rotulo}>As imagens desta página são telas reais do app, com dados de exemplo.</p>
          <Recorte
            nome="painel"
            descricao="Painel com dados de exemplo: quanto está livre para gastar até o fim do mês, a conta que explica esse valor e o saldo dia a dia."
            prioridade
          />
        </section>

        <div className={estilos.provas}>
          <section className={estilos.prova} aria-labelledby="titulo-cartao">
            <div className={estilos.textoDaProva}>
              <h2 id="titulo-cartao">Cartão de crédito como o banco cobra</h2>
              <p>
                Cada compra vai para a fatura certa pelo melhor dia de compra do seu cartão. Parcelas aparecem uma em cada fatura, e pagar a fatura não conta o
                gasto de novo.
              </p>
            </div>
            <Recorte nome="lancamento" descricao="Formulário de despesa com dados de exemplo: compra no cartão em 6 parcelas, a fatura em que ela entra e o valor de cada parcela." />
          </section>

          <section className={estilos.prova} aria-labelledby="titulo-simulador">
            <div className={estilos.textoDaProva}>
              <h2 id="titulo-simulador">E se eu parcelar em seis vezes?</h2>
              <p>
                O simulador soma as parcelas às faturas do cartão e refaz o saldo dia a dia, sem salvar nada. Também testa um gasto avulso, uma receita extra, uma
                conta fixa cancelada e um recebimento atrasado.
              </p>
            </div>
            <Recorte nome="projecao" descricao="Simulador com dados de exemplo: compra de R$ 3.600,00 em 6 parcelas no cartão e o saldo previsto com ela." />
          </section>

          <section className={estilos.prova} aria-labelledby="titulo-calendario">
            <div className={estilos.textoDaProva}>
              <h2 id="titulo-calendario">Contas fixas e faturas no dia do vencimento</h2>
              <p>
                O calendário lista o que entra e o que sai em cada dia, com o total do dia. Compras no cartão aparecem no vencimento da fatura, que é quando o
                dinheiro sai da conta.
              </p>
            </div>
            <Recorte nome="calendario" descricao="Calendário com dados de exemplo: dois dias do mês com contas fixas e uma fatura a pagar, e o total que sai no dia." />
          </section>

          <section className={estilos.prova} aria-labelledby="titulo-dados">
            <div className={estilos.textoDaProva}>
              <h2 id="titulo-dados">Quem recebe os seus dados</h2>
            </div>
            <div className={estilos.dados}>
              <table>
                <caption className="so-leitor">Empresas que tratam os dados da conta</caption>
                <thead>
                  <tr>
                    <th scope="col">Empresa</th>
                    <th scope="col">O que recebe</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">
                      Neon <span>banco de dados</span>
                    </th>
                    <td>Todos os dados da conta.</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      Vercel <span>hospedagem</span>
                    </th>
                    <td>Cada acesso ao app, com o endereço IP e o que você envia nas telas.</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      Resend <span>e-mails da conta</span>
                    </th>
                    <td>Nome, e-mail e o texto das mensagens de confirmação, de redefinição de senha e de segurança.</td>
                  </tr>
                </tbody>
              </table>
              <p>
                Nenhum serviço de análise de uso ou de publicidade recebe seus valores e descrições. A senha não fica guardada, só um resumo criptográfico dela.
                Você exporta tudo em JSON ou CSV e exclui a conta em Configurações. A <Link href="/privacidade">política de privacidade</Link> diz por quanto tempo
                cada dado fica guardado.
              </p>
            </div>
          </section>

          {!logado && (
            <section className={estilos.prova} aria-labelledby="titulo-final">
              <div className={estilos.textoDaProva}>
                <h2 id="titulo-final">Comece pelo saldo de hoje</h2>
              </div>
              <div className={estilos.fechamento}>
                <p>O cadastro pede o saldo da conta que você mais usa. Renda, contas fixas e cartão podem ficar para depois.</p>
                <LinkDeBotao href="/criar-conta">Criar conta gratuita</LinkDeBotao>
              </div>
            </section>
          )}
        </div>
      </main>

      <footer className={estilos.rodape}>
        <span>MiNetworth</span>
        <nav aria-label="Informações legais">
          <Link href="/termos">Termos de uso</Link>
          <Link href="/privacidade">Política de privacidade</Link>
        </nav>
      </footer>
    </div>
  );
}
