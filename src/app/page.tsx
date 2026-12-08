import { getSessionCookie } from 'better-auth/cookies';
import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import Link from 'next/link';
import { Aviso } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { LinkDoRepositorio } from '@/componentes/link-do-repositorio';
import { Marca } from '@/componentes/marca';
import recortes from '../../public/capturas/recortes.json';
import { FeitoPor } from './autor';
import estilos from './landing.module.css';

export const metadata: Metadata = {
  title: { absolute: 'MiNetworth: quanto você pode gastar até o fim do mês' },
  description:
    'Controle financeiro pessoal gratuito. Você anota o que gasta e recebe, ou importa o extrato do banco, e vê quanto vai ter em cada dia do mês.',
};

/**
 * Recorte de uma tela real com dados fictícios, gerado por scripts/capturas.ts, que também grava as
 * medidas e os números que a imagem mostra (o fim do alt). Até 480 px vai a versão tirada numa janela
 * de celular; acima, a de desktop; as duas em tamanho real. <picture> escolhe o tema, coisa que
 * next/image não faz: o do sistema ou, se a pessoa fixou um em Configurações, só esse.
 */
function Recorte({
  nome,
  descricao,
  temaFixo,
  prioridade = false,
}: {
  nome: keyof typeof recortes;
  descricao: string;
  temaFixo?: 'claro' | 'escuro';
  prioridade?: boolean;
}) {
  const { desktop, celular, resposta } = recortes[nome];
  const arquivo = (variante: 'desktop' | 'celular', tema: 'claro' | 'escuro') => `/capturas/${nome}-${variante}-${tema}`;
  const desktopEm = (tema: 'claro' | 'escuro') => `${arquivo('desktop', tema)}.webp 1x, ${arquivo('desktop', tema)}-2x.webp 2x`;
  const celularEm = (tema: 'claro' | 'escuro') => `${arquivo('celular', tema)}-2x.webp 2x, ${arquivo('celular', tema)}-3x.webp 3x`;
  const tema = temaFixo ?? 'claro';
  return (
    <picture className={prioridade ? `${estilos.recorte} ${estilos.primeira}` : estilos.recorte}>
      {!temaFixo && (
        <source media="(max-width: 480px) and (prefers-color-scheme: dark)" srcSet={celularEm('escuro')} width={celular[0]} height={celular[1]} />
      )}
      <source media="(max-width: 480px)" srcSet={celularEm(tema)} width={celular[0]} height={celular[1]} />
      {!temaFixo && <source media="(prefers-color-scheme: dark)" srcSet={desktopEm('escuro')} />}
      <img
        src={`${arquivo('desktop', tema)}.webp`}
        srcSet={desktopEm(tema)}
        alt={`${descricao} ${resposta}`}
        width={desktop[0]}
        height={desktop[1]}
        loading={prioridade ? 'eager' : 'lazy'}
        fetchPriority={prioridade ? 'high' : 'auto'}
        decoding="async"
      />
    </picture>
  );
}

// Sem números no texto: o número de cada pergunta é o da tela, que muda quando as capturas são refeitas.
// O alt termina com os números, que o script lê da tela junto com a imagem.
const PERGUNTAS = [
  {
    id: 'livre',
    titulo: 'Quanto está livre até o fim do mês?',
    texto: 'A conta começa no saldo de hoje, tira o que ainda está a pagar até o fim do mês, soma o que ainda está a receber e tira o que está guardado em metas.',
    recorte: 'painel',
    descricao: 'Painel com dados de exemplo: o saldo de hoje nas contas, o que ainda está a pagar e a receber até o fim do mês e o que está guardado em metas.',
  },
  {
    id: 'vencimento',
    titulo: 'Quanto sai da conta no dia em que a fatura vence?',
    texto: 'O calendário põe a fatura do cartão e as contas fixas no dia em que vencem, com o total que sai da conta nesse dia.',
    recorte: 'calendario',
    descricao: 'Calendário com dados de exemplo: o dia em que vence a fatura do cartão, as contas fixas do mesmo dia e o total que sai da conta.',
  },
  {
    id: 'parcelado',
    titulo: 'E se eu comprar algo parcelado?',
    texto: 'O simulador soma as parcelas às próximas faturas do cartão e refaz o saldo de cada dia. Nada fica salvo.',
    recorte: 'projecao',
    descricao: 'Simulador com dados de exemplo: uma compra parcelada no cartão, as próximas faturas e o saldo previsto dia a dia, com e sem a compra.',
  },
] as const;

const MODULOS = [
  ['Contas', 'Corrente, poupança, dinheiro, carteira digital e investimentos.'],
  ['Cartão de crédito', 'Cada compra na fatura certa, parcelas nas faturas seguintes, pagamento parcial e estorno. Pagar a fatura não conta o gasto de novo.'],
  ['Contas fixas', 'O que se repete, como aluguel, assinaturas e salário, entra sozinho na projeção.'],
  ['Projeção e simulador', 'O saldo previsto dia a dia e quanto uma compra muda esse saldo antes de você comprar.'],
  ['Dívidas, metas e orçamentos', 'Quanto falta pagar, quanto já está guardado e quanto ainda cabe no mês.'],
  ['Relatórios e calendário', 'Para onde foi o dinheiro e o que vence em cada dia.'],
  ['Importar e exportar', 'Traga o extrato do banco em OFX ou CSV e leve seus dados em JSON ou CSV.'],
] as const;

export default async function PaginaInicial({ searchParams }: { searchParams: Promise<{ conta?: string }> }) {
  const { conta } = await searchParams;
  // Só a presença do cookie, sem ir ao banco: se a sessão tiver expirado, o painel manda para a entrada.
  const logado = Boolean(getSessionCookie(await headers(), { cookiePrefix: 'minetworth' }));
  // O mesmo cookie que o layout põe em data-tema: sem isso, quem fixou um tema via recortes do outro.
  const cookieDoTema = (await cookies()).get('tema')?.value;
  const temaFixo = cookieDoTema === 'claro' || cookieDoTema === 'escuro' ? cookieDoTema : undefined;
  return (
    <div className={estilos.pagina}>
      <header className={estilos.topo}>
        <Marca href="/" />
        <nav aria-label="Acesso">
          <Link href={logado ? '/painel' : '/entrar'} className={estilos.entrar}>
            {logado ? 'Abrir o painel' : 'Entrar'}
          </Link>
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
          <p className={estilos.lide}>
            Você anota o que gasta e o que recebe, ou importa o arquivo de extrato do seu banco. O app não se conecta à sua conta bancária. A MiNetworth considera
            o salário que ainda vai cair, as contas fixas e as faturas do cartão, e mostra quanto você vai ter em cada dia do mês.
          </p>
          <div className={estilos.acao}>
            {logado ? (
              <LinkDeBotao href="/painel">Abrir o painel</LinkDeBotao>
            ) : (
              <>
                <LinkDeBotao href="/criar-conta">Criar conta gratuita</LinkDeBotao>
                <p className={estilos.letraMiuda}>A conta pede só um nome de usuário e uma senha. Não há anúncios, e seus dados não são vendidos.</p>
              </>
            )}
          </div>
        </section>

        <div className={estilos.linhas}>
          <p className={estilos.rotulo}>Trechos das telas do app, com dados de exemplo.</p>
          {PERGUNTAS.map((pergunta, i) => (
            <section key={pergunta.id} className={estilos.linha} aria-labelledby={`pergunta-${pergunta.id}`}>
              <div className={estilos.texto}>
                <h2 id={`pergunta-${pergunta.id}`}>{pergunta.titulo}</h2>
                <p>{pergunta.texto}</p>
              </div>
              <Recorte nome={pergunta.recorte} descricao={pergunta.descricao} temaFixo={temaFixo} prioridade={i === 0} />
            </section>
          ))}

          <section className={estilos.linha} aria-labelledby="titulo-do-app">
            <div className={estilos.texto}>
              <h2 id="titulo-do-app">O que tem no app</h2>
            </div>
            <dl className={estilos.modulos}>
              {MODULOS.map(([nome, frase]) => (
                <div key={nome}>
                  <dt>{nome}</dt>
                  <dd>{frase}</dd>
                </div>
              ))}
            </dl>
          </section>

          {!logado && (
            <div className={estilos.fechamento}>
              <p>Funciona no navegador do celular e do computador, sem instalar nada.</p>
              <LinkDeBotao href="/criar-conta">Criar conta gratuita</LinkDeBotao>
              <p className={estilos.letraMiuda}>
                Como a conta não tem e-mail, quem esquece a senha escolhe uma nova com um dos códigos de recuperação que recebe ao criar a conta. Em
                Configurações, você pode ligar a verificação em duas etapas, que pede também um código do app autenticador no celular. A{' '}
                <Link href="/privacidade">política de privacidade</Link> diz quem guarda os seus dados e por quanto tempo.
              </p>
            </div>
          )}
        </div>
      </main>

      <footer className={estilos.rodape}>
        <p>
          <span>MiNetworth</span>
          <FeitoPor />
        </p>
        <div className={estilos.fimDoRodape}>
          <nav aria-label="Informações legais">
            <Link href="/termos">Termos de uso</Link>
            <Link href="/privacidade">Política de privacidade</Link>
          </nav>
          <LinkDoRepositorio />
        </div>
      </footer>
    </div>
  );
}
