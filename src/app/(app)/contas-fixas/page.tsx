import { Plus, Repeat } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BarraDeProgresso, CabecalhoDaPagina, EscolhaPorLink, Etiqueta, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { Valor } from '@/componentes/valor';
import { formatarDataCurta } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import { FREQUENCIAS } from '@/dominio/recorrencia';
import { listarRecorrencias, type ResumoDaRecorrencia } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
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

function LinhaDaSerie({ serie: s, hoje, oculto }: { serie: ResumoDaRecorrencia; hoje: string; oculto: boolean }) {
  const situacao = situacaoEfetiva(s, hoje);
  const receita = s.tipo === 'receita';
  const quando = (data: string) => <time dateTime={data}>{formatarDataCurta(data, hoje)}</time>;
  const cerca = ehAproximada(s.frequencia) && <span className={estilos.cerca}>cerca de </span>;
  return (
    <li className={estilos.serie}>
      <div className={estilos.identidade}>
        <PontoDeCor cor={s.categoria.cor} />
        <div>
          <h3 className={estilos.nome}>
            <Link href={`/contas-fixas/${s.id}` as never}>{s.descricao}</Link>
          </h3>
          <p className={estilos.categoria}>{s.categoria.nome}</p>
        </div>
      </div>
      <p className={estilos.valorDaSerie}>
        <Valor centavos={receita ? s.valor : -s.valor} sinal="sempre" colorir oculto={oculto} />
        <span>{FREQUENCIAS[s.frequencia].rotulo}</span>
      </p>
      <dl className={estilos.detalhes}>
        <div>
          <dt>{s.conta.ehCartao ? 'Cartão' : 'Conta'}</dt>
          <dd>{s.conta.nome}</dd>
        </div>
        <div>
          <dt>{receita ? 'Próximo recebimento' : 'Próximo vencimento'}</dt>
          <dd>{s.proximaData ? quando(s.proximaData) : 'Sem previsão'}</dd>
        </div>
        {/* No celular, em duas colunas, sai o que repete o valor da série ou diz só "Ativa". */}
        <div className={`${estilos.numerico} ${s.frequencia === 'mensal' ? estilos.redundante : ''}`}>
          <dt>Por mês</dt>
          <dd>
            {cerca}
            <Valor centavos={s.custoMensal} oculto={oculto} />
          </dd>
        </div>
        <div className={estilos.numerico}>
          <dt>Por ano</dt>
          <dd>
            {cerca}
            <Valor centavos={s.custoAnual} oculto={oculto} />
          </dd>
        </div>
        <div>
          <dt>{receita ? 'Último recebimento' : 'Último pagamento'}</dt>
          <dd>
            {s.ultimoPagamento ? (
              <>
                {quando(s.ultimoPagamento.data)}, <Valor centavos={s.ultimoPagamento.valor} oculto={oculto} />
              </>
            ) : (
              'Nenhum'
            )}
          </dd>
        </div>
        <div className={situacao === 'ativa' && !s.fim ? estilos.redundante : undefined}>
          <dt>Situação</dt>
          <dd>
            <Etiqueta tom={SITUACOES[situacao].tom}>{SITUACOES[situacao].rotulo}</Etiqueta>
            {s.fim && situacao !== 'pausada' && (
              <>
                {situacao === 'ativa' ? ' até ' : ' em '}
                {quando(s.fim)}
              </>
            )}
          </dd>
        </div>
      </dl>
    </li>
  );
}

export default async function PaginaDeContasFixas({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  const { hoje, ocultarValores: oculto } = await obterContexto();
  const pedido = (await searchParams).situacao;
  const filtro: Filtro = FILTROS.find((f) => f.valor === pedido)?.valor ?? 'todas';
  const series = await noEscopoDoUsuario(listarRecorrencias);

  const nova = (
    <LinkDeBotao href="/contas-fixas/nova">
      <Plus aria-hidden />
      Nova conta fixa
    </LinkDeBotao>
  );
  const cabecalho = (
    <CabecalhoDaPagina
      titulo="Contas fixas"
      descricao="Aluguel, contas da casa, assinaturas e salário: o que se repete entra sozinho na projeção do saldo."
      acoes={series.length > 0 && nova}
    />
  );

  if (series.length === 0) {
    return (
      <>
        {cabecalho}
        <Secao>
          <Vazio icone={Repeat} titulo="Nenhuma conta fixa ainda" acao={nova}>
            Cadastre o que se repete, como aluguel, energia, assinaturas e salário. Cada vencimento entra na projeção do saldo e aparece no
            painel antes de vencer, sem lançar de novo todo mês.
          </Vazio>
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
        <dl className={estilos.indicadores}>
          <div>
            <dt>Despesas fixas por mês</dt>
            <dd className={estilos.numero}>
              <Valor centavos={resumo.despesaMensal} oculto={oculto} />
            </dd>
          </div>
          <div>
            <dt>Por ano</dt>
            <dd className={estilos.numeroMenor}>
              <Valor centavos={resumo.despesaAnual} oculto={oculto} />
            </dd>
          </div>
          <div>
            <dt>Das receitas fixas</dt>
            {resumo.proporcao === null ? (
              <>
                <dd className={estilos.detalhe}>Nenhuma receita fixa ativa para comparar.</dd>
                <dd className={estilos.acaoDoIndicador}>
                  <LinkDeBotao href="/contas-fixas/nova?tipo=receita" variante="secundario" pequeno>
                    <Plus aria-hidden />
                    Adicionar receita fixa
                  </LinkDeBotao>
                </dd>
              </>
            ) : (
              <>
                <dd className={estilos.numeroMenor}>{formatarPercentual(resumo.proporcao)}</dd>
                <dd>
                  <BarraDeProgresso
                    proporcao={resumo.proporcao}
                    rotulo="Parte das receitas fixas tomada pelas despesas fixas"
                    cor={resumo.proporcao > 1 ? 'var(--alerta)' : undefined}
                  />
                </dd>
                <dd className={estilos.detalhe}>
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
                </dd>
              </>
            )}
          </div>
        </dl>
        <p className={estilos.nota}>
          Soma das despesas fixas ativas, convertida para o mês e para o ano, comparada com as receitas fixas ativas.
          {resumo.temAproximadas && ' As semanais e as a cada 15 dias entram pela média de um ano de 365 dias.'}
        </p>
      </Secao>

      <EscolhaPorLink
        rotulo="Filtrar por situação"
        opcoes={FILTROS.map((f) => ({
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

      <div className={estilos.secoes}>
        {(['despesa', 'receita'] as const).map((tipo) => {
          const itens = visiveis.filter((s) => s.tipo === tipo);
          return (
            <Secao key={tipo} titulo={tipo === 'despesa' ? 'Despesas fixas' : 'Receitas fixas'} rotuloId={`${tipo}s-fixas`}>
              {itens.length > 0 ? (
                <ul className={estilos.lista}>
                  {itens.map((s) => (
                    <LinhaDaSerie key={s.id} serie={s} hoje={hoje} oculto={oculto} />
                  ))}
                </ul>
              ) : filtro === 'todas' ? (
                <Vazio
                  icone={Repeat}
                  titulo={`Nenhuma ${tipo} fixa cadastrada`}
                  acao={
                    <LinkDeBotao href={tipo === 'despesa' ? '/contas-fixas/nova' : '/contas-fixas/nova?tipo=receita'} variante="secundario">
                      <Plus aria-hidden />
                      Adicionar {tipo} fixa
                    </LinkDeBotao>
                  }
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
