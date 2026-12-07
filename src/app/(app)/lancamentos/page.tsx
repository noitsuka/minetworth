import { ArrowLeftRight, ChevronDown, Copy, Pencil } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { z } from 'zod';
import { CabecalhoDaPagina, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Botao, LinkDeBotao } from '@/componentes/botao';
import { MenuDeAcoes } from '@/componentes/dialogo';
import { Linha, Lista } from '@/componentes/lista';
import { Valor } from '@/componentes/valor';
import estilosDosCampos from '@/componentes/campos.module.css';
import { ehMesValido, fimDoMes, formatarData, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { type LancamentoDetalhado, listarLancamentos } from '@/servidor/casos-de-uso/lancamentos';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { AcaoComErro } from './acao-com-erro';
import { duplicar } from './acoes';
import { alternarEfetivado } from './acoes-rapidas';
import estilos from './lancamentos.module.css';

export const metadata: Metadata = { title: 'Lançamentos' };

// Link salvo ou editado à mão não derruba a tela: parâmetro repetido ou inválido é ignorado e a busca longa, cortada.
const zFiltros = z.object({
  mes: z.string().optional().catch(undefined),
  busca: z.string().trim().transform((t) => t.slice(0, 60)).optional().catch(undefined),
  tipo: z.enum(['receita', 'despesa', 'transferencia']).optional().catch(undefined),
  conta: z.uuid().optional().catch(undefined),
  categoria: z.uuid().optional().catch(undefined),
  situacao: z.enum(['efetivados', 'pendentes']).optional().catch(undefined),
});

function detalhesDaLinha(l: LancamentoDetalhado): string[] {
  const partes: string[] = [];
  if (l.tipo === 'transferencia' && l.contraparte) {
    // A linha mostra uma das pernas, a da conta filtrada; a direção vem do sinal dela.
    const [de, para] = l.valor < 0 ? [l.conta, l.contraparte] : [l.contraparte, l.conta];
    partes.push(
      para.tipo === 'cartao_credito'
        ? `${de.nome} → fatura do ${para.nome}`
        : de.tipo === 'cartao_credito'
          ? `${de.nome} → ${para.nome}, devolução de crédito`
          : `${de.nome} → ${para.nome}`,
    );
  } else {
    partes.push(l.conta.nome);
  }
  if (l.categoria) partes.push(l.categoria.nome);
  if (l.totalDeParcelas) partes.push(`parcela ${l.parcela}/${l.totalDeParcelas}`);
  if (l.fatura) partes.push(`fatura de ${formatarMes(mesDaData(l.fatura), 'nomeDoMes')}`);
  if (l.recorrenciaId) partes.push('conta fixa');
  if (l.estornoDeId) partes.push('estorno');
  if (l.tipo === 'ajuste') partes.push('ajuste de saldo');
  return partes;
}

const capitalizar = (texto: string) => `${texto[0]!.toUpperCase()}${texto.slice(1)}`;

/** Pendente sem cobrança ainda: o rótulo diz qual estado o valor mais leve marca. */
function etiquetaDaSituacao(l: LancamentoDetalhado, hoje: string) {
  if (l.efetivado) return null;
  if (l.fatura) return <Etiqueta tom="previsto">Prevista</Etiqueta>;
  return l.data < hoje ? <Etiqueta tom="alerta">Atrasado</Etiqueta> : <Etiqueta tom="previsto">Pendente</Etiqueta>;
}

export default async function PaginaDeLancamentos({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const contexto = await obterContexto();
  const filtros = zFiltros.parse(await searchParams);
  const mesAtual = mesDaData(contexto.hoje);
  const mes = filtros.mes && ehMesValido(filtros.mes) ? filtros.mes : mesAtual;
  const buscandoEmTudo = Boolean(filtros.busca);
  const inicio = primeiroDiaDoMes(mes);

  const { lancamentos, contas, categorias } = await noEscopoDoUsuario(async (escopo) => ({
    lancamentos: await listarLancamentos(escopo, {
      de: buscandoEmTudo ? '1900-01-01' : inicio,
      ate: buscandoEmTudo ? '2200-12-31' : fimDoMes(inicio),
      busca: filtros.busca,
      tipo: filtros.tipo,
      contaId: filtros.conta,
      categoriaId: filtros.categoria,
      situacao: filtros.situacao,
      limite: buscandoEmTudo ? 200 : 1000,
    }),
    contas: await listarContas(escopo, { incluirArquivadas: true }),
    categorias: await listarCategorias(escopo, { incluirArquivadas: true }),
  }));

  const porMes = Map.groupBy(lancamentos, (l) => mesDaData(l.data));
  const soma = (tipo: 'receita' | 'despesa') => lancamentos.filter((l) => l.tipo === tipo).reduce((t, l) => t + l.valor, 0);
  const receitas = soma('receita');
  const despesas = soma('despesa');
  const filtrosAtivos = [filtros.tipo, filtros.conta, filtros.categoria, filtros.situacao].filter(Boolean).length;
  const filtrando = Boolean(filtros.busca) || filtrosAtivos > 0;
  const voltar = `/lancamentos${mes !== mesAtual ? `?mes=${mes}` : ''}`;
  const hoje = contexto.hoje;
  // Na busca, o mês vira título de seção e o dia desce um nível.
  const TituloDoDia = buscandoEmTudo ? 'h3' : 'h2';

  return (
    <>
      {/* Sem "Novo lançamento" aqui: a barra lateral e o + da barra inferior já levam ao formulário. */}
      <CabecalhoDaPagina
        titulo={
          buscandoEmTudo ? <h1>Busca: “{filtros.busca}”</h1> : <NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho="/lancamentos" titulo secao="Lançamentos" />
        }
      />

      {/* A chave remonta os campos quando a query muda por link (Limpar, outro mês), para não mostrarem o filtro antigo. */}
      <form key={JSON.stringify(filtros)} className={estilos.filtros} role="search" aria-label="Filtrar lançamentos">
        {!buscandoEmTudo && mes !== mesAtual && <input type="hidden" name="mes" value={mes} />}
        <div className={estilosDosCampos.campo}>
          <label className={estilosDosCampos.rotulo} htmlFor="busca">
            Buscar pela descrição
          </label>
          <input id="busca" name="busca" type="search" className={estilosDosCampos.controle} defaultValue={filtros.busca} maxLength={60} placeholder="Ex.: mercado" />
        </div>
        {/* No celular os seletores ficam recolhidos e a lista começa na primeira tela; do tablet em diante, sempre à vista.
            Com busca ou filtro, abrem: o Limpar fica dentro deles. */}
        <details className={estilos.maisFiltros} open={filtrando}>
          <summary>
            Filtros
            {filtrosAtivos > 0 && <span className={estilos.contagem}>{filtrosAtivos === 1 ? '1 ativo' : `${filtrosAtivos} ativos`}</span>}
            <ChevronDown aria-hidden />
          </summary>
          <div className={estilos.selecoes}>
            <div className={estilosDosCampos.campo}>
              <label className={estilosDosCampos.rotulo} htmlFor="tipo">Tipo</label>
              <select id="tipo" name="tipo" className={estilosDosCampos.controle} defaultValue={filtros.tipo ?? ''}>
                <option value="">Todos</option>
                <option value="despesa">Despesas</option>
                <option value="receita">Receitas</option>
                <option value="transferencia">Transferências</option>
              </select>
            </div>
            <div className={estilosDosCampos.campo}>
              <label className={estilosDosCampos.rotulo} htmlFor="conta">Conta ou cartão</label>
              <select id="conta" name="conta" className={estilosDosCampos.controle} defaultValue={filtros.conta ?? ''}>
                <option value="">Todas</option>
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className={estilosDosCampos.campo}>
              <label className={estilosDosCampos.rotulo} htmlFor="categoria">Categoria</label>
              <select id="categoria" name="categoria" className={estilosDosCampos.controle} defaultValue={filtros.categoria ?? ''}>
                <option value="">Todas</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className={estilosDosCampos.campo}>
              <label className={estilosDosCampos.rotulo} htmlFor="situacao">Situação</label>
              <select id="situacao" name="situacao" className={estilosDosCampos.controle} defaultValue={filtros.situacao ?? ''}>
                <option value="">Todas</option>
                <option value="efetivados">Pagas e recebidas</option>
                <option value="pendentes">Pendentes</option>
              </select>
            </div>
            <div className={estilos.botoesDoFiltro}>
              <Botao type="submit" variante="secundario">
                Filtrar
              </Botao>
              {filtrando && (
                <LinkDeBotao href={voltar as never} variante="fantasma">
                  Limpar
                </LinkDeBotao>
              )}
            </div>
          </div>
        </details>
      </form>

      {lancamentos.length > 0 && (
        <div className={estilos.resumo}>
          <dl className={estilos.totais}>
            <div>
              <dt>Receitas</dt>
              <dd>
                <Valor centavos={receitas} oculto={contexto.ocultarValores} />
              </dd>
            </div>
            <div>
              <dt>Despesas</dt>
              <dd>
                <Valor centavos={-despesas} oculto={contexto.ocultarValores} />
              </dd>
            </div>
          </dl>
          <p className={estilos.notaDosTotais}>
            {buscandoEmTudo ? 'Resultados de todos os meses, até 200.' : 'Despesas pela data da compra, inclusive no cartão.'}
          </p>
        </div>
      )}

      {lancamentos.length === 0 ? (
        <Secao>
          <Vazio
            icone={ArrowLeftRight}
            nivel={2}
            titulo={filtrando ? 'Nenhum lançamento com esses filtros' : `Nenhum lançamento em ${formatarMes(mes)}`}
            link={filtrando ? { href: voltar, rotulo: 'Limpar filtros' } : { href: '/lancamentos/novo', rotulo: 'Novo lançamento' }}
          >
            {filtrando ? 'Tente outro termo ou tire algum filtro.' : 'Despesas, receitas e transferências deste mês aparecem aqui, agrupadas por dia.'}
          </Vazio>
        </Secao>
      ) : (
        // Uma seção só: na busca, os meses viram títulos dentro dela, e não um cartão para cada um.
        <Secao>
          {[...porMes].map(([mesDoGrupo, doMes]) => {
            const dias = [...Map.groupBy(doMes, (l) => l.data)];
            // A linha "Hoje" separa o que está agendado do que já aconteceu; só faz sentido com algo agendado acima dela.
            const temHoje = dias.some(([data]) => data === hoje);
            const marcarHoje = mesDoGrupo === mesDaData(hoje) && !temHoje && dias.some(([data]) => data > hoje);
            const indiceDoHoje = marcarHoje ? dias.findIndex(([data]) => data < hoje) : -1;
            const linhaDeHoje = (
              <li className={estilos.hoje}>
                <span>Hoje, {formatarData(hoje, 'diaMes')}</span>
              </li>
            );
            return (
              <div key={mesDoGrupo} className={estilos.mes}>
                {buscandoEmTudo && <h2 className={estilos.tituloDoMes}>{capitalizar(formatarMes(mesDoGrupo))}</h2>}
                <ol className={estilos.dias}>
                  {dias.map(([data, doDia], i) => {
                    const totalDoDia = doDia.filter((l) => l.tipo === 'receita' || l.tipo === 'despesa').reduce((t, l) => t + l.valor, 0);
                    return (
                      <Fragment key={data}>
                        {i === indiceDoHoje && linhaDeHoje}
                        <li>
                          <div className={`${estilos.cabecalhoDoDia} ${data === hoje ? estilos.dataDeHoje : ''}`}>
                            <TituloDoDia>{data === hoje ? `Hoje, ${formatarData(data, 'semana')}` : formatarData(data, 'semana')}</TituloDoDia>
                            {totalDoDia !== 0 && <Valor centavos={totalDoDia} sinal="sempre" oculto={contexto.ocultarValores} />}
                          </div>
                          <Lista>
                            {doDia.map((l) => {
                              const editar = `/lancamentos/${l.id}?voltar=${encodeURIComponent(voltar)}`;
                              return (
                                <Linha
                                  key={l.id}
                                  href={editar}
                                  inicio={<PontoDeCor cor={l.categoria?.cor ?? l.conta.cor} />}
                                  titulo={<span className={estilos.descricao}>{l.descricao}</span>}
                                  detalhes={<span className={estilos.detalhes}>{detalhesDaLinha(l).join(' · ')}</span>}
                                  valor={
                                    <>
                                      <Valor
                                        centavos={l.valor}
                                        sinal={l.tipo === 'transferencia' ? 'nenhum' : 'sempre'}
                                        colorir={l.tipo === 'receita'}
                                        oculto={contexto.ocultarValores}
                                        className={l.efetivado ? undefined : estilos.pendente}
                                      />
                                      {etiquetaDaSituacao(l, hoje)}
                                    </>
                                  }
                                  acoes={
                                    <MenuDeAcoes rotulo={`Ações de ${l.descricao}`}>
                                      <Link href={editar as never}>
                                        <Pencil aria-hidden /> Editar
                                      </Link>
                                      {/* Pagamento de fatura feito não volta a pendente: quem decide é a data. */}
                                      {!l.fatura && l.tipo !== 'ajuste' && !(l.efetivado && l.contraparte?.tipo === 'cartao_credito') && (
                                        <AcaoComErro acao={alternarEfetivado} campos={{ id: l.id, efetivado: l.efetivado ? 'nao' : 'sim' }}>
                                          <button type="submit">{l.efetivado ? 'Marcar como pendente' : l.valor > 0 ? 'Marcar como recebido' : 'Marcar como pago'}</button>
                                        </AcaoComErro>
                                      )}
                                      {(l.tipo === 'receita' || l.tipo === 'despesa') && !l.estornoDeId && (
                                        <AcaoComErro acao={duplicar} campos={{ id: l.id }}>
                                          <button type="submit">
                                            <Copy aria-hidden /> Duplicar para hoje
                                          </button>
                                        </AcaoComErro>
                                      )}
                                    </MenuDeAcoes>
                                  }
                                />
                              );
                            })}
                          </Lista>
                        </li>
                      </Fragment>
                    );
                  })}
                  {marcarHoje && indiceDoHoje === -1 && linhaDeHoje}
                </ol>
              </div>
            );
          })}
        </Secao>
      )}
    </>
  );
}
