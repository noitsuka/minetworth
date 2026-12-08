import { ListPlus, Plus, Repeat, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BarraDeProgresso, CabecalhoDaPagina, EscolhaPorLink, Etiqueta, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { Linha, Lista, TabelaDeValores } from '@/componentes/lista';
import { Valor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { formatarDataCurta } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import { FREQUENCIAS } from '@/dominio/recorrencia';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { listarRecorrencias, type ResumoDaRecorrencia } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { GradeDeContasFixas } from '../../boas-vindas/passos';
import { GRADE_DO_APP } from '../../boas-vindas/sugestoes';
import { adicionarVarias } from './acoes';
import estilos from './contas-fixas.module.css';
import { ehAproximada, resumirContasFixas, SITUACOES, situacaoEfetiva } from './regras';

export const metadata: Metadata = { title: 'Contas fixas' };

const FILTROS = [
  { valor: 'todas', rotulo: 'Todas', href: '/contas-fixas' },
  { valor: 'ativa', rotulo: 'Ativas', href: '/contas-fixas?situacao=ativa' },
  { valor: 'pausada', rotulo: 'Pausadas', href: '/contas-fixas?situacao=pausada' },
  { valor: 'encerrada', rotulo: 'Encerradas', href: '/contas-fixas?situacao=encerrada' },
] as const;

type Filtro = (typeof FILTROS)[number]['valor'];

/** O que cada conta fixa mostra na tabela (desktop) e na lista (celular), escrito uma vez. */
function partesDaSerie(s: ResumoDaRecorrencia, hoje: string, oculto: boolean) {
  const situacao = situacaoEfetiva(s, hoje);
  const receita = s.tipo === 'receita';
  const quando = (data: string) => <time dateTime={data}>{formatarDataCurta(data, hoje)}</time>;
  const aproximada = ehAproximada(s.frequencia);
  const cerca = aproximada && <span className={estilos.cerca}>cerca de </span>;
  const ate = s.fim && situacao === 'ativa' ? `até ${formatarDataCurta(s.fim, hoje)}` : null;
  // Fora das mensais, o equivalente por mês é a parcela que entra em "Despesas fixas por mês".
  const frequencia =
    s.frequencia === 'mensal' ? null : (
      <span className={`${estilos.apoio} ${estilos.porMes}`}>
        {FREQUENCIAS[s.frequencia].rotulo} · {aproximada && 'cerca de '}
        <Valor centavos={s.custoMensal} oculto={oculto} /> por mês
      </span>
    );
  return {
    valor: <Valor centavos={receita ? s.valor : -s.valor} sinal="sempre" colorir oculto={oculto} />,
    frequencia,
    // Ativa é o normal: só pausada e encerrada ganham etiqueta.
    situacao:
      situacao === 'ativa' ? null : (
        <>
          <Etiqueta tom={SITUACOES[situacao].tom}>{SITUACOES[situacao].rotulo}</Etiqueta>
          {situacao === 'encerrada' && s.fim && <> em {quando(s.fim)}</>}
        </>
      ),
    proxima: s.proximaData ? (
      <>
        {quando(s.proximaData)}
        {ate && <span className={estilos.apoio}>{ate}</span>}
      </>
    ) : null,
    ate,
    porAno: (
      <>
        {cerca}
        <Valor centavos={s.custoAnual} oculto={oculto} />
      </>
    ),
    ultimo: s.ultimoPagamento ? (
      <>
        {quando(s.ultimoPagamento.data)}
        <span className={estilos.apoio}>
          <Valor centavos={s.ultimoPagamento.valor} oculto={oculto} />
        </span>
      </>
    ) : (
      'Nenhum'
    ),
    detalhes: `${s.categoria.nome} · ${s.conta.nome}`,
  };
}

function SeriesDoTipo({ series, tipo, hoje, oculto }: { series: ResumoDaRecorrencia[]; tipo: 'receita' | 'despesa'; hoje: string; oculto: boolean }) {
  const receita = tipo === 'receita';
  const linhas = series.map((s) => ({ s, ...partesDaSerie(s, hoje, oculto) }));
  return (
    // A tabela pede largura; abaixo dela, a mesma informação vira lista, com o essencial de cada conta fixa.
    <div className={estilos.series}>
      <div className={estilos.comoTabela}>
        <TabelaDeValores
          // Diferente do título da seção: a região da tabela leva este nome, e dois marcos iguais confundem o leitor de tela.
          legenda={receita ? 'Receitas fixas: valor, recebimentos e total por ano' : 'Despesas fixas: valor, vencimentos e total por ano'}
          colunas={['Conta fixa', 'Valor', receita ? 'Próximo recebimento' : 'Próximo vencimento', 'Por ano', receita ? 'Último recebimento' : 'Último pagamento']}
          linhas={linhas.map(({ s, valor, frequencia, situacao, proxima, porAno, ultimo, detalhes }) => ({
            chave: s.id,
            titulo: (
              <span className={estilos.nomeNaTabela}>
                <PontoDeCor cor={s.categoria.cor} />
                <span>
                  <Link href={`/contas-fixas/${s.id}` as never} className={estilos.linkDaSerie}>
                    {s.descricao}
                  </Link>
                  <span className={estilos.apoio}>{detalhes}</span>
                </span>
              </span>
            ),
            valores: [
              <span key="valor" className={estilos.valorNaTabela}>
                {valor}
                {frequencia}
              </span>,
              <span key="proxima">{proxima ?? situacao ?? 'Sem previsão'}</span>,
              <span key="ano">{porAno}</span>,
              <span key="ultimo">{ultimo}</span>,
            ],
          }))}
        />
      </div>
      <div className={estilos.comoLista}>
        <Lista rotulo={receita ? 'Receitas fixas' : 'Despesas fixas'}>
          {linhas.map(({ s, valor, frequencia, situacao, ate }) => (
            <Linha
              key={s.id}
              href={`/contas-fixas/${s.id}`}
              inicio={<PontoDeCor cor={s.categoria.cor} />}
              titulo={s.descricao}
              detalhes={[s.proximaData && `${receita ? 'entra' : 'vence'} ${formatarDataCurta(s.proximaData, hoje)}`, ate, s.conta.nome]
                .filter(Boolean)
                .join(' · ')}
              valor={
                <>
                  {valor}
                  {situacao ?? frequencia}
                </>
              }
            />
          ))}
        </Lista>
      </div>
    </div>
  );
}

export default async function PaginaDeContasFixas({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  const { hoje, ocultarValores: oculto } = await obterContexto();
  const pedido = (await searchParams).situacao;
  const filtro: Filtro = FILTROS.find((f) => f.valor === pedido)?.valor ?? 'todas';
  const { series, contas } = await noEscopoDoUsuario(async (escopo) => ({
    series: await listarRecorrencias(escopo),
    contas: (await listarContas(escopo)).filter((c) => ehContaDoDiaADia(c.tipo)).map(({ id, nome }) => ({ id, nome })),
  }));

  const nova = (
    <LinkDeBotao href="/contas-fixas/nova" variante={series.length > 0 ? 'primario' : 'secundario'}>
      <Plus aria-hidden />
      Nova conta fixa
    </LinkDeBotao>
  );
  const cabecalho = (
    <CabecalhoDaPagina
      titulo="Contas fixas"
      descricao="O que se repete, como aluguel, contas da casa, assinaturas e salário, entra sozinho na projeção do saldo."
      acoes={
        <>
          {series.length > 0 && contas.length > 0 && (
            <LinkDeBotao href="/contas-fixas/varias" variante="secundario">
              <ListPlus aria-hidden />
              Adicionar várias
            </LinkDeBotao>
          )}
          {nova}
        </>
      }
    />
  );

  if (series.length === 0) {
    return (
      <>
        {cabecalho}
        <Secao
          titulo="Comece pelas mais comuns"
          rotuloId="mais-comuns"
          descricao="Valor e dia de cada uma. As outras, como escola ou academia, entram por Nova conta fixa."
          className={estilos.larguraDoFormulario}
        >
          {contas.length === 0 ? (
            <Vazio icone={Wallet} titulo="Cadastre uma conta primeiro" link={{ href: '/contas/nova', rotulo: 'Nova conta' }}>
              Estas contas fixas saem de uma conta do dia a dia, como a corrente. Para uma paga no cartão, use Nova conta fixa.
            </Vazio>
          ) : (
            <GradeDeContasFixas contas={contas} itens={GRADE_DO_APP} acao={adicionarVarias} rotulo="Adicionar contas fixas" noApp />
          )}
        </Secao>
      </>
    );
  }

  const resumo = resumirContasFixas(series, hoje);
  const naSituacao = (valor: Filtro) => (valor === 'todas' ? series : series.filter((s) => situacaoEfetiva(s, hoje) === valor));
  const visiveis = naSituacao(filtro);

  return (
    <>
      {cabecalho}

      <Secao className={estilos.resumo}>
        <div className={estilos.colunasDoResumo}>
          <div>
            <h2 className={estilos.rotuloDoNumero}>Despesas fixas por mês</h2>
            <p className={estilos.numero}>
              <Valor centavos={resumo.despesaMensal} oculto={oculto} destaque />
            </p>
            <p className={estilos.porAno}>
              <Valor centavos={resumo.despesaAnual} oculto={oculto} /> por ano
            </p>
          </div>
          <div className={estilos.comparacao}>
            {resumo.proporcao === null ? (
              <>
                <p className={estilos.detalhe}>Nenhuma receita fixa ativa para comparar.</p>
                <LinkDeBotao href="/contas-fixas/nova?tipo=receita" variante="secundario" pequeno>
                  <Plus aria-hidden />
                  Adicionar receita fixa
                </LinkDeBotao>
              </>
            ) : (
              <>
                <p className={estilos.proporcao}>
                  <strong>{formatarPercentual(resumo.proporcao)}</strong> das receitas fixas
                </p>
                <BarraDeProgresso
                  tom="consumo"
                  proporcao={resumo.proporcao}
                  rotulo="Quanto das receitas fixas vai para as despesas fixas"
                  texto={`${formatarPercentual(resumo.proporcao)} das receitas fixas`}
                />
                <p className={estilos.detalhe}>
                  {resumo.despesaMensal > resumo.receitaMensal ? (
                    <>
                      As despesas fixas passam das receitas fixas em <Valor centavos={resumo.despesaMensal - resumo.receitaMensal} oculto={oculto} /> por
                      mês.
                    </>
                  ) : (
                    <>
                      Receitas fixas: <Valor centavos={resumo.receitaMensal} oculto={oculto} /> por mês.
                    </>
                  )}
                </p>
              </>
            )}
          </div>
        </div>
        {resumo.temAproximadas && <p className={estilos.nota}>Contas semanais e de 15 em 15 dias entram pela média do ano.</p>}
      </Secao>

      {/* Com uma situação só, "Todas" e ela contam o mesmo: o filtro some, salvo quando um link já filtrou. */}
      {(filtro !== 'todas' || FILTROS.filter((f) => f.valor !== 'todas' && naSituacao(f.valor).length > 0).length > 1) && (
        <EscolhaPorLink
          rotulo="Filtrar por situação"
          // Escolha sem nenhuma conta fixa não filtra nada: só fica a que está escolhida.
          opcoes={FILTROS.filter((f) => f.valor === 'todas' || f.valor === filtro || naSituacao(f.valor).length > 0).map((f) => ({
            href: f.href,
            rotulo: (
              <>
                {f.rotulo}
                <span className={estilos.contagem}>{naSituacao(f.valor).length}</span>
              </>
            ),
            atual: f.valor === filtro,
          }))}
        />
      )}

      <div className={estilos.secoes}>
        {(['despesa', 'receita'] as const).map((tipo) => {
          const itens = visiveis.filter((s) => s.tipo === tipo);
          return (
            <Secao key={tipo} titulo={tipo === 'despesa' ? 'Despesas fixas' : 'Receitas fixas'} rotuloId={`${tipo}s-fixas`}>
              {itens.length > 0 ? (
                <SeriesDoTipo series={itens} tipo={tipo} hoje={hoje} oculto={oculto} />
              ) : filtro === 'todas' ? (
                <Vazio
                  icone={Repeat}
                  titulo={`Nenhuma ${tipo} fixa cadastrada`}
                  link={{ href: tipo === 'despesa' ? '/contas-fixas/nova' : '/contas-fixas/nova?tipo=receita', rotulo: `Adicionar ${tipo} fixa` }}
                >
                  {tipo === 'despesa'
                    ? 'Aluguel, energia e assinaturas entram na projeção do saldo antes de vencer.'
                    : 'Com o salário cadastrado, o resumo mostra quanto das receitas as despesas fixas tomam.'}
                </Vazio>
              ) : (
                <Vazio icone={Repeat} titulo={`Nenhuma ${tipo} fixa ${filtro}`} />
              )}
            </Secao>
          );
        })}
      </div>
    </>
  );
}
