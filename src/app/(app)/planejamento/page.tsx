import { CircleAlert, PiggyBank, Plus, Trash2, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { BarraDeProgresso, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Valor } from '@/componentes/valor';
import { adicionarMesesAoMes, ehMesValido, formatarMes, mesDaData, separarData } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import { type NivelDoOrcamento, avaliarOrcamento, percentualParaBaixo } from '@/dominio/planejamento';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { type OrcamentoDoMes, listarOrcamentosDoMes } from '@/servidor/casos-de-uso/orcamentos';
import { gastosPorCategoria } from '@/servidor/casos-de-uso/relatorios';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { ConfirmacaoComErro } from '../contas/confirmacao-com-erro';
import { removerOrcamento } from './acoes';
import { DialogoDeOrcamento } from './formularios';
import estilos from './planejamento.module.css';

export const metadata: Metadata = { title: 'Orçamentos' };

const COR_DO_NIVEL: Record<NivelDoOrcamento, string> = { ok: 'var(--marca)', atencao: 'var(--atencao)', estourado: 'var(--alerta)' };

const percentual = (proporcao: number) => formatarPercentual(percentualParaBaixo(proporcao));

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export default async function PaginaDeOrcamentos({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const contexto = await obterContexto();
  const pedido = (await searchParams).mes;
  const mesAtual = mesDaData(contexto.hoje);
  const mes = pedido && ehMesValido(pedido) ? pedido : mesAtual;
  const oculto = contexto.ocultarValores;
  const desde = adicionarMesesAoMes(mes, -3);
  const { orcamentos, categorias, maisGastas } = await noEscopoDoUsuario(async (escopo) => {
    const orcamentos = await listarOrcamentosDoMes(escopo, mes);
    return {
      orcamentos,
      categorias: await listarCategorias(escopo, { tipo: 'despesa' }),
      maisGastas: orcamentos.length === 0 ? await gastosPorCategoria(escopo, { de: desde, ate: mes }) : [],
    };
  });
  const semOrcamento = categorias.filter((c) => !orcamentos.some((o) => o.categoria.id === c.id)).map(({ id, nome }) => ({ id, nome }));
  const sugestoes = maisGastas.filter((g) => semOrcamento.some((c) => c.id === g.categoriaId)).slice(0, 3);
  // Com menos de uma semana de gastos, o ritmo do mês é ruído: uma compra no dia 3 vira 10 vezes ela no fim do mês.
  const comRitmo = separarData(contexto.hoje).dia >= 7;
  const definir = (
    <DialogoDeOrcamento
      mes={mes}
      categorias={semOrcamento}
      variante="primario"
      pequeno={false}
      rotulo={
        <>
          <Plus aria-hidden />
          Definir orçamento
        </>
      }
    />
  );
  // Sem orçamento nem sugestão, o botão fica no estado vazio, e não repetido em cima.
  const definirNoVazio = orcamentos.length === 0 && sugestoes.length === 0;

  return (
    <>
      <div className={estilos.barra}>
        <NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho="/planejamento" />
        {semOrcamento.length > 0 && !definirNoVazio && definir}
      </div>

      {orcamentos.length === 0 ? (
        <Secao>
          <Vazio
            icone={PiggyBank}
            titulo={`Nenhum orçamento em ${formatarMes(mes)}`}
            acao={
              definirNoVazio ? (
                semOrcamento.length > 0 && definir
              ) : (
                <ul className={estilos.sugestoes}>
                  {sugestoes.map((s) => (
                    <li key={s.categoriaId}>
                      <span className={estilos.nome}>
                        <PontoDeCor cor={s.cor} />
                        {s.nome}
                      </span>
                      <span className={estilos.detalhe}>
                        <Valor centavos={s.total} oculto={oculto} /> gastos
                      </span>
                      <DialogoDeOrcamento
                        mes={mes}
                        categorias={[{ id: s.categoriaId, nome: s.nome }]}
                        rotulo={
                          <>
                            Definir<span className="so-leitor"> o orçamento de {s.nome}</span>
                          </>
                        }
                      />
                    </li>
                  ))}
                </ul>
              )
            }
          >
            {sugestoes.length > 0
              ? `Orçamento é o limite que você planeja gastar numa categoria no mês. Comece pelas categorias em que mais gastou desde ${formatarMes(desde, 'nomeDoMes')}:`
              : 'Orçamento é o limite que você planeja gastar numa categoria no mês.'}
          </Vazio>
        </Secao>
      ) : (
        <>
          <Resumo orcamentos={orcamentos} mes={mes} hoje={contexto.hoje} oculto={oculto} />
          <section aria-labelledby="orcamentos-por-categoria">
            <h2 id="orcamentos-por-categoria" className={estilos.tituloDoBloco}>
              Por categoria
            </h2>
            <ul className={estilos.cartoes}>
              {orcamentos.map((o) => (
                <CartaoDeOrcamento key={o.categoria.id} orcamento={o} mes={mes} comRitmo={comRitmo} oculto={oculto} />
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}

function Resumo({ orcamentos, mes, hoje, oculto }: { orcamentos: OrcamentoDoMes[]; mes: string; hoje: string; oculto: boolean }) {
  const planejado = orcamentos.reduce((total, o) => total + o.planejado, 0);
  const gasto = orcamentos.reduce((total, o) => total + o.utilizado, 0);
  const depoisDeHoje = orcamentos.reduce((total, o) => total + o.depoisDeHoje, 0);
  const total = avaliarOrcamento(planejado, gasto, mes, hoje, depoisDeHoje);
  const estourados = orcamentos.filter((o) => o.avaliacao.nivel === 'estourado').length;
  const emAtencao = orcamentos.filter((o) => o.avaliacao.nivel === 'atencao').length;
  return (
    <Secao className={estilos.resumo}>
      <dl className={estilos.numeros}>
        <div>
          <dt>Planejado</dt>
          <dd>
            <Valor centavos={planejado} oculto={oculto} />
          </dd>
        </div>
        <div>
          <dt>Gasto</dt>
          <dd>
            <Valor centavos={gasto} oculto={oculto} />
          </dd>
        </div>
        <div>
          <dt>{total.restante >= 0 ? 'Restante' : 'Acima do planejado'}</dt>
          <dd>
            <Valor centavos={Math.abs(total.restante)} oculto={oculto} />
          </dd>
        </div>
      </dl>
      <BarraDeProgresso
        proporcao={Math.min(total.consumido ?? 0, 1)}
        rotulo={`Total planejado usado em ${formatarMes(mes)}`}
        cor={COR_DO_NIVEL[total.nivel]}
      />
      <div className={estilos.rodapeDoResumo}>
        <p className={estilos.nota}>
          {percentual(total.consumido ?? 0)} do planejado. Só entram as categorias com orçamento. Gastos pela data da compra, inclusive no
          cartão, descontados os estornos.
        </p>
        {(estourados > 0 || emAtencao > 0) && (
          <div className={estilos.etiquetas}>
            {estourados > 0 && (
              <Etiqueta tom="alerta" icone={CircleAlert}>
                {plural(estourados, 'estourado', 'estourados')}
              </Etiqueta>
            )}
            {emAtencao > 0 && (
              <Etiqueta tom="atencao" icone={TriangleAlert}>
                {emAtencao} com 80% ou mais
              </Etiqueta>
            )}
          </div>
        )}
      </div>
    </Secao>
  );
}

function CartaoDeOrcamento({ orcamento: o, mes, comRitmo, oculto }: { orcamento: OrcamentoDoMes; mes: string; comRitmo: boolean; oculto: boolean }) {
  const { restante, consumido, nivel, projecaoNoFimDoMes: projecao } = o.avaliacao;
  const usado = consumido ?? 0;
  const nome = o.categoria.nome;
  const escala = Math.max(o.planejado, ...o.mesesAnteriores.map((m) => m.utilizado));
  return (
    <li className={estilos.cartao}>
      <div className={estilos.topoDoCartao}>
        <h3 className={estilos.nome}>
          <PontoDeCor cor={o.categoria.cor} />
          <Link href={`/lancamentos?mes=${mes}&categoria=${o.categoria.id}` as never}>
            {nome}
            <span className="so-leitor">: ver os lançamentos de {formatarMes(mes)}</span>
          </Link>
        </h3>
        {nivel === 'estourado' && (
          <Etiqueta tom="alerta" icone={CircleAlert}>
            Estourou
          </Etiqueta>
        )}
        {nivel === 'atencao' && (
          <Etiqueta tom="atencao" icone={TriangleAlert}>
            Atenção: {percentual(usado)} usado
          </Etiqueta>
        )}
      </div>
      <p className={estilos.valores}>
        <span>
          <strong>
            <Valor centavos={o.utilizado} oculto={oculto} />
          </strong>{' '}
          de <Valor centavos={o.planejado} oculto={oculto} />
        </span>
        <span>{percentual(usado)}</span>
      </p>
      <BarraDeProgresso proporcao={Math.min(usado, 1)} rotulo={`Orçamento de ${nome} usado`} cor={COR_DO_NIVEL[nivel]} />
      <p className={estilos.detalhe}>
        {restante >= 0 ? (
          <>
            Restam <Valor centavos={restante} oculto={oculto} />.
          </>
        ) : (
          <>
            <Valor centavos={-restante} oculto={oculto} /> acima do planejado.
          </>
        )}
        {o.previsto > 0 && (
          <>
            {' '}
            Há mais <Valor centavos={o.previsto} oculto={oculto} /> em contas pendentes.
          </>
        )}
      </p>
      {comRitmo && projecao !== null && o.utilizado > 0 && (
        <p className={estilos.detalhe}>
          No ritmo atual, termina o mês em <Valor centavos={projecao} oculto={oculto} />
          {projecao > o.planejado ? (
            <>
              , <Valor centavos={projecao - o.planejado} oculto={oculto} /> acima do planejado.
            </>
          ) : (
            '.'
          )}
        </p>
      )}
      <div>
        <p className={estilos.legenda}>Gasto nos 3 meses anteriores</p>
        <dl className={estilos.historico}>
          {o.mesesAnteriores.map((m) => (
            <div key={m.mes}>
              <dt>{formatarMes(m.mes, 'nomeDoMes')}</dt>
              <dd>
                <Valor centavos={m.utilizado} oculto={oculto} />
                <span
                  className={estilos.miniBarra}
                  style={{ '--largura': `${(Math.max(m.utilizado, 0) / escala) * 100}%` } as CSSProperties}
                  aria-hidden
                />
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={estilos.acoesDoCartao}>
        <DialogoDeOrcamento
          // O cartão continua montado ao trocar de mês; o campo de valor guarda o valor com que nasceu.
          key={`${mes}:${o.planejado}`}
          mes={mes}
          categorias={[{ id: o.categoria.id, nome }]}
          valor={o.planejado}
          rotulo={
            <>
              Editar<span className="so-leitor"> o orçamento de {nome}</span>
            </>
          }
        />
        <ConfirmacaoComErro
          acao={removerOrcamento}
          campos={{ categoriaId: o.categoria.id, mes }}
          rotulo={
            <>
              <Trash2 aria-hidden />
              Excluir<span className="so-leitor"> o orçamento de {nome}</span>
            </>
          }
          titulo={`Excluir o orçamento de ${nome}?`}
          descricao={`Ele deixa de valer a partir de ${formatarMes(mes)}, inclusive valores já definidos para os meses seguintes. Os meses anteriores ficam como estavam.`}
          confirmar="Excluir orçamento"
        />
      </div>
    </li>
  );
}
