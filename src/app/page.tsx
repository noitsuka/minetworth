import { CalendarClock, CreditCard, Download, EyeOff, LineChart, ShieldCheck } from 'lucide-react';
import { getSessionCookie } from 'better-auth/cookies';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { Aviso } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { SimboloDaMarca } from '@/componentes/marca';
import estilos from './landing.module.css';

export const metadata: Metadata = {
  title: { absolute: 'MiNetworth: quanto você pode gastar até o fim do mês' },
  description:
    'Controle financeiro pessoal para quem usa cartão de crédito, parcela e paga contas todo mês: saldo dia a dia, faturas, contas fixas e um simulador que não mexe nos seus dados.',
};

/**
 * Captura real da interface com dados fictícios, nas versões clara e escura.
 * As imagens já saem otimizadas do script de captura, em três larguras; <picture>
 * escolhe o tema, coisa que next/image não faz.
 */
function Captura({
  nome,
  legenda,
  largura,
  altura,
  tamanhos,
  prioridade = false,
}: {
  nome: string;
  legenda: string;
  largura: number;
  altura: number;
  /** Largura em que a imagem aparece, para o navegador escolher o arquivo. */
  tamanhos: string;
  prioridade?: boolean;
}) {
  const arquivos = (tema: 'claro' | 'escuro') =>
    [800, 1200, 1600].map((l) => `/capturas/${nome}-${tema}${l === 1600 ? '' : `-${l}`}.webp ${l}w`).join(', ');
  return (
    <figure className={estilos.captura}>
      <picture>
        {/* Até 480 px a captura ocupa no máximo uns 440 px: o arquivo de 800 basta mesmo em tela de densidade 3 e chega na metade do tempo. */}
        <source srcSet={`/capturas/${nome}-escuro-800.webp`} media="(max-width: 480px) and (prefers-color-scheme: dark)" />
        <source srcSet={`/capturas/${nome}-claro-800.webp`} media="(max-width: 480px)" />
        <source srcSet={arquivos('escuro')} sizes={tamanhos} media="(prefers-color-scheme: dark)" />
        <img
          src={`/capturas/${nome}-claro.webp`}
          srcSet={arquivos('claro')}
          sizes={tamanhos}
          alt={legenda}
          width={largura}
          height={altura}
          loading={prioridade ? 'eager' : 'lazy'}
          fetchPriority={prioridade ? 'high' : 'auto'}
          decoding="async"
        />
      </picture>
      <figcaption>Tela real do app com dados de exemplo.</figcaption>
    </figure>
  );
}

export default async function PaginaInicial({ searchParams }: { searchParams: Promise<{ conta?: string }> }) {
  const { conta } = await searchParams;
  // Só a presença do cookie, sem ir ao banco: se a sessão tiver expirado, o painel manda para a entrada.
  const logado = Boolean(getSessionCookie(await headers(), { cookiePrefix: 'minetworth' }));
  return (
    <div className={estilos.pagina}>
      <header className={estilos.topo}>
        <Link href="/" className={estilos.marca}>
          <SimboloDaMarca tamanho={28} />
          MiNetworth
        </Link>
        <nav className={estilos.acessos} aria-label="Acesso">
          {logado ? (
            <LinkDeBotao href="/painel" pequeno>
              Abrir o painel
            </LinkDeBotao>
          ) : (
            <>
              <Link href="/entrar">Entrar</Link>
              <LinkDeBotao href="/criar-conta" pequeno>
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
          <div className={estilos.texto}>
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
          </div>
          <Captura nome="painel" legenda="Painel da MiNetworth: livre para gastar até o fim do mês, saldo dia a dia e próximos vencimentos." largura={1600} altura={1000} tamanhos="(min-width: 900px) 62vw, 100vw" prioridade />
        </section>

        <section className={estilos.recursos} aria-label="O que o app faz">
          <article className={estilos.recurso}>
            <div className={estilos.textoDoRecurso}>
              <CreditCard aria-hidden />
              <h2>Cartão de crédito como o banco cobra</h2>
              <p>
                Cada compra vai para a fatura certa pelo melhor dia de compra do seu cartão. Parcelas aparecem uma em cada fatura, e pagar a fatura não conta o
                gasto de novo.
              </p>
            </div>
            <Captura nome="lancamento" legenda="Formulário de despesa parcelada no cartão, mostrando em qual fatura a compra entra." largura={1600} altura={1000} tamanhos="(min-width: 900px) 55vw, 100vw" />
          </article>

          <article className={estilos.recurso}>
            <div className={estilos.textoDoRecurso}>
              <LineChart aria-hidden />
              <h2>Simule antes de decidir</h2>
              <p>
                E se eu parcelar em seis vezes? E se o salário atrasar uma semana? O simulador refaz a conta dia a dia e mostra se o saldo fica negativo, sem salvar
                nada.
              </p>
            </div>
            <Captura nome="projecao" legenda="Simulador comparando o saldo previsto com e sem uma compra parcelada." largura={1600} altura={1000} tamanhos="(min-width: 900px) 55vw, 100vw" />
          </article>

          <article className={estilos.recurso}>
            <div className={estilos.textoDoRecurso}>
              <CalendarClock aria-hidden />
              <h2>Tudo o que vence, no mesmo lugar</h2>
              <p>Aluguel, assinaturas, parcelas e faturas aparecem no painel e no calendário, com aviso quando uma conta está atrasada.</p>
            </div>
            <Captura nome="calendario" legenda="Calendário do mês com vencimentos, receitas previstas e faturas." largura={1600} altura={1000} tamanhos="(min-width: 900px) 55vw, 100vw" />
          </article>
        </section>

        <section className={estilos.privacidade} aria-labelledby="titulo-privacidade">
          <h2 id="titulo-privacidade">Seus dados ficam com você</h2>
          <ul>
            <li>
              <EyeOff aria-hidden />
              <span>
                <strong>Sem rastreadores.</strong> Nenhum serviço de análise ou publicidade recebe seus valores e descrições.
              </span>
            </li>
            <li>
              <Download aria-hidden />
              <span>
                <strong>Saída livre.</strong> Exporte tudo em JSON ou CSV quando quiser e exclua a conta pelo próprio app.
              </span>
            </li>
            <li>
              <ShieldCheck aria-hidden />
              <span>
                <strong>Acesso protegido.</strong> A senha não fica guardada, só um resumo criptográfico dela. Verificação em duas etapas opcional e cada conta isolada das outras.
              </span>
            </li>
          </ul>
        </section>

        <section className={estilos.fechamento} aria-labelledby="titulo-final">
          <h2 id="titulo-final">Comece pelo saldo de hoje</h2>
          <p>Cadastre a conta principal, a renda e as contas fixas. Leva poucos minutos.</p>
          <LinkDeBotao href="/criar-conta">Criar conta gratuita</LinkDeBotao>
        </section>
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
