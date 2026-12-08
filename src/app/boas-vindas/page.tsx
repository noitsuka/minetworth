import { LogOut } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { cache, type ReactNode } from 'react';
import { BarraDeProgresso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { Marca } from '@/componentes/marca';
import { Valor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { descreverFrequencia } from '@/dominio/recorrencia';
import { type ContaComSaldo, listarContas } from '@/servidor/casos-de-uso/contas';
import { listarRecorrencias, type ResumoDaRecorrencia } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { sair } from '../(app)/acoes-da-sessao';
import { concluir } from './acoes';
import estilos from './boas-vindas.module.css';
import { PassoDaConta, PassoDaRenda, PassoDasContasFixas, PassoDoCartao, Voltar } from './passos';

const TITULOS = [
  { titulo: 'Onde seu dinheiro fica?', texto: 'Comece pela conta que você mais usa. As outras podem entrar depois.' },
  { titulo: 'Quanto você recebe?', texto: 'Com a renda prevista, o painel calcula quanto sobra até o fim do mês.' },
  { titulo: 'Contas de todo mês', texto: 'Aluguel, energia, internet: cadastre uma vez e elas aparecem no painel antes de vencer, todo mês.' },
  { titulo: 'Cartão de crédito', texto: 'As compras do cartão chegam ao saldo pela fatura, no dia do vencimento.' },
  { titulo: 'Tudo pronto', texto: 'Confira o que foi cadastrado. Tudo pode ser editado depois.' },
];

interface Props {
  searchParams: Promise<{ passo?: string | string[] }>;
}

/** Lido uma vez por requisição: o título da aba e a página dependem do mesmo passo. */
const carregar = cache(async (pedido: string | string[] | undefined) => {
  const contexto = await obterContexto();
  const { contas, series } = await noEscopoDoUsuario(async (escopo) => ({
    contas: await listarContas(escopo),
    series: await listarRecorrencias(escopo),
  }));
  const doDiaADia = contas.filter((c) => ehContaDoDiaADia(c.tipo));
  // Sem conta, o único passo possível é o primeiro.
  const passo = doDiaADia.length === 0 ? 1 : Math.min(Math.max(Math.trunc(Number(pedido)) || 1, 2), 5);
  return { contexto, contas, series, doDiaADia, passo };
});

// Cada passo tem o próprio título: é a troca de título que o Next anuncia ao leitor de tela.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { passo } = await carregar((await searchParams).passo);
  return { title: passo < 5 ? `Passo ${passo} de 4: ${TITULOS[passo - 1]!.titulo}` : 'Resumo das boas-vindas' };
}

function JaCadastrado({ children }: { children: ReactNode }) {
  return (
    <section className={estilos.jaCadastrado} aria-labelledby="ja-cadastrado">
      <h2 id="ja-cadastrado">Já cadastrado</h2>
      <ul className={estilos.resumo}>{children}</ul>
    </section>
  );
}

function LinhaDaSerie({ serie }: { serie: ResumoDaRecorrencia }) {
  return (
    <li>
      <span>
        {serie.descricao}, {descreverFrequencia(serie)}
      </span>
      <Valor centavos={serie.tipo === 'despesa' ? -serie.valor : serie.valor} sinal="sempre" colorir />
    </li>
  );
}

function LinhaDaConta({ conta }: { conta: ContaComSaldo }) {
  return (
    <li>
      <span>{conta.nome}</span>
      {conta.cartao ? (
        <span>
          limite <Valor centavos={conta.cartao.limite} />
        </span>
      ) : (
        <Valor centavos={conta.saldo} />
      )}
    </li>
  );
}

export default async function PaginaDeBoasVindas({ searchParams }: Props) {
  const { contexto, contas, series, doDiaADia, passo } = await carregar((await searchParams).passo);
  if (contexto.concluiuBoasVindas) redirect('/painel');
  const { titulo, texto } = TITULOS[passo - 1]!;
  const contasSimples = doDiaADia.map((c) => ({ id: c.id, nome: c.nome }));
  // Quem volta a um passo já salvo vê o que já entrou, em vez de um formulário que parece vazio.
  const receitas = series.filter((s) => s.tipo === 'receita');
  const despesas = series.filter((s) => s.tipo === 'despesa');
  const cartoes = contas.filter((c) => c.cartao);

  return (
    <main className={estilos.pagina}>
      {/* Toda rota logada volta para cá até o fim das boas-vindas: sair fica sempre à mão. */}
      <div className={estilos.topo}>
        <Marca href="/" />
        <form action={sair}>
          <Botao type="submit" variante="fantasma" pequeno>
            <LogOut aria-hidden />
            Sair
          </Botao>
        </form>
      </div>
      <section className={estilos.cartao} aria-labelledby="titulo">
        <div className={estilos.progresso}>
          <div className={estilos.passoAtual}>
            <span>{passo < 5 ? `Passo ${passo} de 4` : 'Resumo'}</span>
            {/* Do passo 2 em diante a conta já existe: o resto pode ficar para depois, direto para o painel. */}
            {passo > 1 && passo < 5 && (
              <form action={concluir}>
                <Botao type="submit" variante="fantasma" pequeno aria-describedby="nota-terminar-depois">
                  Terminar depois
                </Botao>
              </form>
            )}
          </div>
          <BarraDeProgresso proporcao={Math.min(passo / 4, 1)} rotulo="Progresso das boas-vindas" />
          {/* O botão fica fora do formulário do passo: o que foi digitado nele se perde, e a pessoa precisa saber antes. */}
          {passo > 1 && passo < 5 && (
            <p id="nota-terminar-depois" className={estilos.notaDoProgresso}>
              Terminar depois não salva o que estiver preenchido neste passo.
            </p>
          )}
        </div>
        <header>
          {passo === 1 && <p className={estilos.saudacao}>Olá, {contexto.nome}.</p>}
          <h1 id="titulo">{titulo}</h1>
          <p>{texto}</p>
        </header>
        {passo === 2 && receitas.length > 0 && (
          <JaCadastrado>
            {receitas.map((s) => (
              <LinhaDaSerie key={s.id} serie={s} />
            ))}
          </JaCadastrado>
        )}
        {passo === 3 && despesas.length > 0 && (
          <JaCadastrado>
            {despesas.map((s) => (
              <LinhaDaSerie key={s.id} serie={s} />
            ))}
          </JaCadastrado>
        )}
        {passo === 4 && cartoes.length > 0 && (
          <JaCadastrado>
            {cartoes.map((c) => (
              <LinhaDaConta key={c.id} conta={c} />
            ))}
          </JaCadastrado>
        )}
        {passo === 1 && <PassoDaConta />}
        {passo === 2 && <PassoDaRenda contas={contasSimples} hoje={contexto.hoje} />}
        {passo === 3 && <PassoDasContasFixas contas={contasSimples} />}
        {passo === 4 && <PassoDoCartao hoje={contexto.hoje} temCartao={cartoes.length > 0} />}
        {passo === 5 && (
          <form action={concluir} className={estilos.formulario}>
            <ul className={estilos.resumo}>
              {contas.map((c) => (
                <LinhaDaConta key={c.id} conta={c} />
              ))}
              {series.map((s) => (
                <LinhaDaSerie key={s.id} serie={s} />
              ))}
            </ul>
            <div className={estilos.rodape}>
              <Voltar passo={4} />
              <div className={estilos.avancar}>
                <Botao type="submit">Ir para o painel</Botao>
              </div>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
