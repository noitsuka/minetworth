import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CabecalhoDaPagina, Etiqueta, LinkDeVolta, Secao } from '@/componentes/basicos';
import { Valor } from '@/componentes/valor';
import { formatarDataCurta } from '@/dominio/datas';
import { descreverFrequencia } from '@/dominio/recorrencia';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { AcoesDaContaFixa } from '../acoes-da-conta-fixa';
import estilos from '../contas-fixas.module.css';
import { FormularioDeContaFixa } from '../formulario-de-conta-fixa';
import { ehAproximada, SITUACOES, situacaoEfetiva } from '../regras';

const TITULO_DAS_ACOES = { ativa: 'Pausar, encerrar ou excluir', pausada: 'Retomar, encerrar ou excluir', encerrada: 'Excluir' };

interface Props {
  params: Promise<{ id: string }>;
}

/** Lido uma vez por requisição: o título da aba e a página usam a mesma série. */
const carregar = cache((id: string) =>
  noEscopoDoUsuario(async (escopo) => {
    const serie = (await listarRecorrencias(escopo)).find((s) => s.id === id);
    if (!serie) return null;
    return {
      serie,
      contas: await listarContas(escopo, { incluirArquivadas: true }),
      categorias: await listarCategorias(escopo, { incluirArquivadas: true }),
      hoje: escopo.hoje,
    };
  }),
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const dados = await carregar((await params).id);
  return { title: dados ? dados.serie.descricao : 'Não encontrado' };
}

export default async function PaginaDaContaFixa({ params }: Props) {
  const dados = await carregar((await params).id);
  if (!dados) notFound();
  const { ocultarValores: oculto } = await obterContexto();

  const { serie: s, contas, categorias, hoje } = dados;
  const despesa = s.tipo === 'despesa';
  const situacao = situacaoEfetiva(s, hoje);
  const dataFinal = s.fim ? `Data final: ${formatarDataCurta(s.fim, hoje)}.` : '';
  const explicacao = {
    ativa: [s.proximaData ? '' : 'Nada previsto pela frente.', dataFinal],
    pausada: ['Nada é previsto enquanto estiver pausada.'],
    encerrada: [dataFinal, 'Para ela voltar a aparecer nos próximos meses, crie uma nova conta fixa.'],
  }[situacao]
    .filter(Boolean)
    .join(' ');
  const proximas = situacao === 'ativa' ? s.proximasDatas : [];
  const cerca = ehAproximada(s.frequencia) && <span className={estilos.cerca}>cerca de </span>;

  return (
    <>
      <LinkDeVolta href="/contas-fixas">Contas fixas</LinkDeVolta>
      <CabecalhoDaPagina titulo={s.descricao} descricao={`${despesa ? 'Despesa' : 'Receita'} fixa, ${descreverFrequencia(s)}.`} />
      <div className={estilos.grade}>
        <Secao titulo="Situação" rotuloId="situacao-da-conta-fixa" className={estilos.resumoDaSerie}>
          <p className={estilos.situacaoAtual}>
            <Etiqueta tom={SITUACOES[situacao].tom}>{SITUACOES[situacao].rotulo}</Etiqueta>
            {explicacao}
          </p>
          <dl className={estilos.numerosDaSerie}>
            {proximas.length > 0 && (
              <div>
                <dt>{despesa ? 'Próximos vencimentos' : 'Próximos recebimentos'}</dt>
                <dd>
                  <ul className={estilos.proximas}>
                    {proximas.map((data) => (
                      <li key={data}>
                        <time dateTime={data}>{formatarDataCurta(data, hoje)}</time>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
            <div>
              <dt>{despesa ? 'Último pagamento' : 'Último recebimento'}</dt>
              <dd>
                {s.ultimoPagamento ? (
                  <>
                    <time dateTime={s.ultimoPagamento.data}>{formatarDataCurta(s.ultimoPagamento.data, hoje)}</time>,{' '}
                    <Valor centavos={s.ultimoPagamento.valor} oculto={oculto} />
                  </>
                ) : (
                  'Nenhum'
                )}
              </dd>
            </div>
            <div>
              <dt>{despesa ? 'Pago nos últimos 12 meses' : 'Recebido nos últimos 12 meses'}</dt>
              <dd>
                <Valor centavos={s.pagoNosUltimos12Meses} oculto={oculto} />
              </dd>
            </div>
            <div>
              <dt>Por ano</dt>
              <dd>
                {cerca}
                <Valor centavos={s.custoAnual} oculto={oculto} />
              </dd>
            </div>
          </dl>
          <Link href={`/lancamentos?busca=${encodeURIComponent(s.descricao)}` as never} className={estilos.linkDosLancamentos}>
            Buscar “{s.descricao}” nos lançamentos
          </Link>
        </Secao>
        <Secao titulo="Dados" rotuloId="dados-da-conta-fixa" className={estilos.dadosDaSerie}>
          <FormularioDeContaFixa
            contas={contas
              .filter((c) => !c.arquivada || c.id === s.conta.id)
              .map((c) => ({ id: c.id, nome: c.nome, ehCartao: c.cartao !== null, arquivada: c.arquivada }))}
            categorias={categorias.filter((c) => !c.arquivada || c.id === s.categoria.id)}
            hoje={hoje}
            edicao={{
              id: s.id,
              tipo: s.tipo,
              descricao: s.descricao,
              valor: s.valor,
              contaId: s.conta.id,
              categoriaId: s.categoria.id,
              formaDePagamento: s.formaDePagamento,
              frequencia: s.frequencia,
              inicio: s.inicio,
              fim: s.fim,
              observacoes: s.observacoes,
            }}
          />
        </Secao>
        <Secao titulo={TITULO_DAS_ACOES[situacao]} rotuloId="acoes-da-conta-fixa" className={estilos.acoesDaSerie}>
          <AcoesDaContaFixa id={s.id} descricao={s.descricao} tipo={s.tipo} situacao={situacao} inicio={s.inicio} hoje={hoje} />
        </Secao>
      </div>
    </>
  );
}
