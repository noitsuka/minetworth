import { CircleAlert, PiggyBank, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BarraDeProgresso, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { TabelaDeValores } from '@/componentes/lista';
import { textoDoValor, Valor } from '@/componentes/valor';
import { adicionarMesesAoMes, diasNoMes, ehMesValido, formatarMes, mesDaData, primeiroDiaDoMes, separarData } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import { avaliarOrcamento, percentualParaBaixo } from '@/dominio/planejamento';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { type OrcamentoDoMes, listarOrcamentosDoMes } from '@/servidor/casos-de-uso/orcamentos';
import { gastosPorCategoria } from '@/servidor/casos-de-uso/relatorios';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { capitalizar, plural } from '../texto';
import { AcoesDoOrcamento, DialogoDeOrcamento } from './formularios';
import estilos from './planejamento.module.css';

export const metadata: Metadata = { title: 'Orçamentos' };

const percentual = (proporcao: number) => formatarPercentual(percentualParaBaixo(proporcao));

/** Onde o mês está: o dia de hoje sobre os dias do mês, para o traço da barra. Fora do mês corrente, sem traço. */
interface Ritmo {
  dia: number;
  dias: number;
}

/** O traço do ritmo só cabe enquanto gasto e pendente não passam do planejado; depois, o traço da barra marca o limite. */
const tracoDoRitmo = (planejado: number, gasto: number, pendente: number, ritmo: Ritmo | null) =>
  ritmo && gasto + pendente <= planejado ? ritmo.dia / ritmo.dias : undefined;

/** O que a barra lê: gasto e pendente sobre o planejado, e o texto para o leitor de tela. */
function medidasDaBarra(planejado: number, gasto: number, pendente: number, ritmo: Ritmo | null, oculto: boolean) {
  const sobre = (valor: number) => (planejado > 0 ? valor / planejado : 0);
  const texto = oculto
    ? `${percentual(sobre(gasto))} do planejado`
    : `${textoDoValor(gasto)} de ${textoDoValor(planejado)}${pendente > 0 ? `, mais ${textoDoValor(pendente)} em contas a pagar` : ''}`;
  return { tom: 'consumo' as const, proporcao: sobre(gasto), pendente: sobre(pendente), marca: tracoDoRitmo(planejado, gasto, pendente, ritmo), texto };
}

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
  const { ano, mes: numeroDoMes } = separarData(primeiroDiaDoMes(mes));
  const ritmo = mes === mesAtual ? { dia: separarData(contexto.hoje).dia, dias: diasNoMes(ano, numeroDoMes) } : null;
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
            nivel={2}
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
          <Resumo orcamentos={orcamentos} mes={mes} hoje={contexto.hoje} ritmo={ritmo} oculto={oculto} />
          <Secao titulo="Por categoria" rotuloId="orcamentos-por-categoria" className={estilos.bloco}>
            <ul className={estilos.itens}>
              {orcamentos.map((o) => (
                <LinhaDoOrcamento key={o.categoria.id} orcamento={o} mes={mes} comRitmo={comRitmo} ritmo={ritmo} oculto={oculto} />
              ))}
            </ul>
          </Secao>
          <Historico orcamentos={orcamentos} mes={mes} oculto={oculto} />
        </>
      )}
    </>
  );
}

function Resumo({ orcamentos, mes, hoje, ritmo, oculto }: { orcamentos: OrcamentoDoMes[]; mes: string; hoje: string; ritmo: Ritmo | null; oculto: boolean }) {
  const planejado = orcamentos.reduce((total, o) => total + o.planejado, 0);
  const gasto = orcamentos.reduce((total, o) => total + o.utilizado, 0);
  const pendente = orcamentos.reduce((total, o) => total + o.previsto, 0);
  const depoisDeHoje = orcamentos.reduce((total, o) => total + o.depoisDeHoje, 0);
  const total = avaliarOrcamento(planejado, gasto, mes, hoje, depoisDeHoje);
  const estourados = orcamentos.filter((o) => o.avaliacao.nivel === 'estourado').length;
  const comTraco = tracoDoRitmo(planejado, gasto, pendente, ritmo) !== undefined;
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
      <BarraDeProgresso rotulo={`Total planejado usado em ${formatarMes(mes)}`} {...medidasDaBarra(planejado, gasto, pendente, ritmo, oculto)} />
      {/* A legenda diz o que cada marca da barra é; a frase abaixo fica só com o número. */}
      {(comTraco || pendente > 0) && (
        <ul className={estilos.legendaDaBarra} aria-label="Legenda da barra">
          {comTraco && ritmo && (
            <li>
              <span className={estilos.amostraDoTraco} />
              Hoje, dia {ritmo.dia} de {ritmo.dias}
            </li>
          )}
          {pendente > 0 && (
            <li>
              <span className={estilos.amostraListrada} />
              {oculto ? 'Contas a pagar' : `${textoDoValor(pendente)} em contas a pagar`}
            </li>
          )}
        </ul>
      )}
      <div className={estilos.rodapeDoResumo}>
        <p className={estilos.nota}>
          {percentual(total.consumido ?? 0)} do planejado
          {ritmo && !comTraco && `, no dia ${ritmo.dia} de ${ritmo.dias}`}. Só entram as categorias com orçamento. Gastos pela data da compra, inclusive no
          cartão, descontados os estornos.
        </p>
        {estourados > 0 && (
          <Etiqueta tom="alerta" icone={CircleAlert}>
            {plural(estourados, 'estourado', 'estourados')}
          </Etiqueta>
        )}
      </div>
    </Secao>
  );
}

function LinhaDoOrcamento({
  orcamento: o,
  mes,
  comRitmo,
  ritmo,
  oculto,
}: {
  orcamento: OrcamentoDoMes;
  mes: string;
  comRitmo: boolean;
  ritmo: Ritmo | null;
  oculto: boolean;
}) {
  const { restante, consumido, nivel, projecaoNoFimDoMes: projecao } = o.avaliacao;
  const nome = o.categoria.nome;
  return (
    <li className={`${estilos.item} ${estilos.itemComMenu}`}>
      <div className={estilos.cabecaDoItem}>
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
      </div>
      <p className={estilos.quanto}>
        <strong>
          <Valor centavos={o.utilizado} oculto={oculto} />
        </strong>{' '}
        de <Valor centavos={o.planejado} oculto={oculto} />
        <span className={estilos.percentual}>{percentual(consumido ?? 0)}</span>
      </p>
      <div className={estilos.barraDoItem}>
        <BarraDeProgresso rotulo={`Orçamento de ${nome}`} {...medidasDaBarra(o.planejado, o.utilizado, o.previsto, ritmo, oculto)} />
      </div>
      <div className={estilos.detalheDoItem}>
        <p>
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
              Há mais <Valor centavos={o.previsto} oculto={oculto} /> em contas a pagar.
            </>
          )}
        </p>
        {comRitmo && projecao !== null && o.utilizado > 0 && (
          <p>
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
      </div>
      <div className={estilos.acoesDoItem}>
        <AcoesDoOrcamento mes={mes} categoria={{ id: o.categoria.id, nome }} valor={o.planejado} />
      </div>
    </li>
  );
}

/** Os meses anteriores numa tabela só, com o orçamento atual na última coluna: os nomes dos meses aparecem uma vez. */
function Historico({ orcamentos, mes, oculto }: { orcamentos: OrcamentoDoMes[]; mes: string; oculto: boolean }) {
  const meses = orcamentos[0]!.mesesAnteriores.map((m) => m.mes);
  const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
  return (
    <Secao titulo="Gasto nos meses anteriores" rotuloId="historico-dos-orcamentos" className={estilos.bloco}>
      <TabelaDeValores
        legenda={`Gasto por categoria de ${formatarMes(meses[0]!, 'nomeDoMes')} a ${formatarMes(meses.at(-1)!, 'nomeDoMes')}, com o orçamento de ${formatarMes(mes)}`}
        colunas={['Categoria', ...meses.map((m) => capitalizar(formatarMes(m, 'nomeDoMes'))), `Orçamento de ${formatarMes(mes, 'nomeDoMes')}`]}
        linhas={orcamentos.map((o) => ({
          chave: o.categoria.id,
          titulo: (
            <span className={estilos.nomeNaTabela}>
              <PontoDeCor cor={o.categoria.cor} />
              {o.categoria.nome}
            </span>
          ),
          valores: [...o.mesesAnteriores.map((m) => <Valor key={m.mes} centavos={m.utilizado} oculto={oculto} />), <Valor key="planejado" centavos={o.planejado} oculto={oculto} />],
        }))}
        total={{
          titulo: 'Total',
          valores: [
            ...meses.map((m, i) => <Valor key={m} centavos={soma(orcamentos.map((o) => o.mesesAnteriores[i]?.utilizado ?? 0))} oculto={oculto} />),
            <Valor key="planejado" centavos={soma(orcamentos.map((o) => o.planejado))} oculto={oculto} />,
          ],
        }}
      />
    </Secao>
  );
}
