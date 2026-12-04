import { ArrowLeftRight, Copy, Pencil, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { CabecalhoDaPagina, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Botao, LinkDeBotao } from '@/componentes/botao';
import { MenuDeAcoes } from '@/componentes/dialogo';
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

  const porDia = new Map<string, LancamentoDetalhado[]>();
  for (const l of lancamentos) porDia.set(l.data, [...(porDia.get(l.data) ?? []), l]);
  const soma = (tipo: 'receita' | 'despesa') => lancamentos.filter((l) => l.tipo === tipo).reduce((t, l) => t + l.valor, 0);
  const receitas = soma('receita');
  const despesas = soma('despesa');
  const filtrando = Boolean(filtros.busca || filtros.tipo || filtros.conta || filtros.categoria || filtros.situacao);
  const voltar = `/lancamentos${mes !== mesAtual ? `?mes=${mes}` : ''}`;

  return (
    <>
      <CabecalhoDaPagina
        titulo={buscandoEmTudo ? <h1>Busca: “{filtros.busca}”</h1> : <NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho="/lancamentos" titulo />}
        acoes={
          <LinkDeBotao href="/lancamentos/novo">
            <Plus aria-hidden />
            Novo lançamento
          </LinkDeBotao>
        }
      />

      {/* A chave remonta os campos quando a query muda por link (Limpar, outro mês), para não mostrarem o filtro antigo. */}
      <form key={JSON.stringify(filtros)} className={estilos.filtros} role="search" aria-label="Filtrar lançamentos">
        {!buscandoEmTudo && mes !== mesAtual && <input type="hidden" name="mes" value={mes} />}
        <div className={`${estilosDosCampos.campo} ${estilos.busca}`}>
          <label className={estilosDosCampos.rotulo} htmlFor="busca">
            Buscar pela descrição
          </label>
          <input id="busca" name="busca" type="search" className={estilosDosCampos.controle} defaultValue={filtros.busca} maxLength={60} placeholder="Ex.: mercado" />
        </div>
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
      </form>

      {lancamentos.length > 0 && (
        <p className={estilos.totais}>
          <span>
            Receitas <strong><Valor centavos={receitas} oculto={contexto.ocultarValores} /></strong>
          </span>
          <span>
            Despesas <strong><Valor centavos={-despesas} oculto={contexto.ocultarValores} /></strong>
          </span>
          <span>
            {buscandoEmTudo ? 'Resultados de todos os meses, até 200.' : 'Despesas pela data da compra, inclusive no cartão.'}
          </span>
        </p>
      )}

      {lancamentos.length === 0 ? (
        <Secao>
          <Vazio
            icone={ArrowLeftRight}
            titulo={filtrando ? 'Nenhum lançamento com esses filtros' : `Nenhum lançamento em ${formatarMes(mes)}`}
            acao={
              filtrando ? (
                <LinkDeBotao href={voltar as never} variante="secundario">Limpar filtros</LinkDeBotao>
              ) : (
                <LinkDeBotao href="/lancamentos/novo">Registrar um lançamento</LinkDeBotao>
              )
            }
          >
            {filtrando ? 'Tente outro termo ou tire algum filtro.' : 'Despesas, receitas e transferências deste mês aparecem aqui, agrupadas por dia.'}
          </Vazio>
        </Secao>
      ) : (
        <ol className={estilos.dias}>
          {[...porDia.entries()].map(([data, doDia]) => {
            const totalDoDia = doDia.filter((l) => l.tipo === 'receita' || l.tipo === 'despesa').reduce((t, l) => t + l.valor, 0);
            return (
              <li key={data}>
                <div className={estilos.cabecalhoDoDia}>
                  <h2>{formatarData(data, 'semana')}</h2>
                  {totalDoDia !== 0 && <Valor centavos={totalDoDia} sinal="sempre" oculto={contexto.ocultarValores} />}
                </div>
                <ul className={estilos.linhas}>
                  {doDia.map((l) => (
                    <li key={l.id} className={estilos.linha}>
                      <PontoDeCor cor={l.categoria?.cor ?? l.conta.cor} />
                      <div className={estilos.descricao}>
                        <Link href={`/lancamentos/${l.id}?voltar=${encodeURIComponent(voltar)}` as never}>{l.descricao}</Link>
                        <p className={estilos.detalhes}>{detalhesDaLinha(l).flatMap((d, i) => [i > 0 && ' ', <span key={d}>{d}</span>])}</p>
                      </div>
                      <div className={`${estilos.valorDaLinha} ${!l.efetivado ? estilos.pendente : ''}`}>
                        <Valor centavos={l.valor} sinal={l.tipo === 'transferencia' ? 'nenhum' : 'sempre'} colorir={l.tipo === 'receita'} oculto={contexto.ocultarValores} />
                        {!l.efetivado && !l.fatura && <Etiqueta tom={l.data < contexto.hoje ? 'alerta' : 'previsto'}>{l.data < contexto.hoje ? 'Atrasado' : 'Pendente'}</Etiqueta>}
                      </div>
                      <MenuDeAcoes rotulo={`Ações de ${l.descricao}`}>
                        <Link href={`/lancamentos/${l.id}?voltar=${encodeURIComponent(voltar)}` as never}>
                          <Pencil aria-hidden /> Editar ou excluir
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
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
