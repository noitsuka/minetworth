import { ChartColumn, CreditCard, Repeat, Tags, TrendingUp, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import { ViewTransition } from 'react';
import { Aviso, BarraDeProgresso, CabecalhoDaPagina, EscolhaPorLink, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Valor } from '@/componentes/valor';
import { formatarMes, mesDaData } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import {
  comprometimentoDaRenda,
  evolucaoPatrimonial,
  faturasPorMes,
  fixosEVariaveis,
  gastosPorCategoria,
  receitasEDespesasPorMes,
} from '@/servidor/casos-de-uso/relatorios';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import plano from '@/componentes/graficos/plano.module.css';
import { GraficoDeColunas, GraficoDeLinha, TabelaPorMes } from './graficos';
import { PERIODOS, hrefDosRelatorios, lerFiltros, periodoDaChave } from './periodo';
import estilos from './relatorios.module.css';

export const metadata: Metadata = { title: 'Relatórios' };

const somar = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const capitalizar = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

export default async function PaginaDeRelatorios({ searchParams }: { searchParams: Promise<{ periodo?: string; regime?: string }> }) {
  const contexto = await obterContexto();
  const filtros = lerFiltros(await searchParams);
  const mesAtual = mesDaData(contexto.hoje);
  const periodo = periodoDaChave(filtros.periodo, mesAtual);
  const oculto = contexto.ocultarValores;
  const d = await noEscopoDoUsuario(async (escopo) => ({
    fluxo: await receitasEDespesasPorMes(escopo, { ...periodo, regime: filtros.regime }),
    categorias: await gastosPorCategoria(escopo, periodo),
    patrimonio: await evolucaoPatrimonial(escopo, periodo),
    fixos: await fixosEVariaveis(escopo, periodo),
    renda: await comprometimentoDaRenda(escopo, mesAtual),
    faturas: await faturasPorMes(escopo, periodo),
  }));

  // Antes do primeiro registro não havia gasto, fatura ou patrimônio zero: o app ainda não sabia deles.
  // O corte é um só para a página, para os meses ficarem na mesma posição em todos os gráficos.
  const primeiros = [
    d.fluxo.findIndex((m) => m.receitas || m.despesas),
    d.fixos.findIndex((m) => m.recorrentes || m.parceladas || m.avulsas),
    d.faturas.findIndex((m) => m.faturas.some((f) => f.total)),
    d.patrimonio.findIndex((m) => m.contas || m.investimentos || m.cartoes || m.dividas),
  ].filter((i) => i >= 0);
  const corte = primeiros.length > 0 ? Math.min(...primeiros) : 0;
  const fluxo = d.fluxo.slice(corte);
  const fixos = d.fixos.slice(corte);
  const faturas = d.faturas.slice(corte);
  const patrimonio = d.patrimonio.slice(corte);

  const meses = fluxo.map((m) => m.mes);
  const nomeDoMesAtual = formatarMes(mesAtual, 'nomeDoMes');
  // O início é o do domínio já cortado: no primeiro mês de uso, sobra só o mês atual.
  const de = meses[0] ?? periodo.de;
  const intervalo = de === periodo.ate ? formatarMes(de) : `${formatarMes(de)} a ${formatarMes(periodo.ate)}`;
  const ateHoje = { mes: mesAtual, nota: 'até hoje' };
  const receitas = fluxo.map((m) => m.receitas);
  const despesas = fluxo.map((m) => m.despesas);
  const maiorCategoria = Math.max(1, ...d.categorias.map((c) => c.total));
  const cartoes = [...new Map(faturas.flatMap((m) => m.faturas).map((f) => [f.cartaoId, f])).values()].sort((a, b) =>
    a.nome.localeCompare(b.nome, 'pt-BR'),
  );
  // Cor do cartão na coluna só com até 3 cartões de cores diferentes; senão, neutros do mais forte ao mais fraco.
  const neutros = cartoes.length > 3 || new Set(cartoes.map((c) => c.cor)).size < cartoes.length;
  const faturasDosCartoes = cartoes.map((c, i) => ({
    nome: c.nome,
    cor: neutros
      ? `color-mix(in oklab, var(--ordinal-1) ${Math.round(100 - (i * 100) / Math.max(cartoes.length - 1, 1))}%, var(--ordinal-3))`
      : `var(--cat-${c.cor})`,
    valores: faturas.map((m) => m.faturas.find((f) => f.cartaoId === c.cartaoId)?.total ?? 0),
  }));
  const { renda } = d;

  return (
    <>
      <CabecalhoDaPagina
        titulo="Relatórios"
        descricao={de === periodo.ate ? `${capitalizar(intervalo)}, até hoje.` : `De ${intervalo}; ${nomeDoMesAtual} conta até hoje.`}
      />
      <div className={plano.trocaDePeriodo}>
        <EscolhaPorLink
          rotulo="Período"
          opcoes={PERIODOS.map((p) => ({ rotulo: p.rotulo, href: hrefDosRelatorios(p.chave, filtros.regime), atual: p.chave === filtros.periodo }))}
        />
        {corte > 0 && <p className={estilos.inicioDosRegistros}>Seus registros começam em {formatarMes(meses[0]!)}.</p>}
        <ViewTransition update={{ 'troca-de-filtro': estilos.trocaDosRelatorios!, default: 'none' }} default="none">
          <div className={estilos.secoes}>
            <Secao titulo="Receitas e despesas por mês" rotuloId="relatorio-fluxo" descricao="Só o que já foi pago ou recebido.">
              <div className={estilos.regime}>
                <EscolhaPorLink
                  rotulo="Mês em que entra o gasto no cartão"
                  opcoes={[
                    { rotulo: 'Pela data da compra', href: hrefDosRelatorios(filtros.periodo, 'competencia'), atual: filtros.regime === 'competencia' },
                    { rotulo: 'Pelo que saiu da conta', href: hrefDosRelatorios(filtros.periodo, 'caixa'), atual: filtros.regime === 'caixa' },
                  ]}
                />
                <p>
                  Pela data da compra, o gasto no cartão entra no mês em que foi feito, cada parcela no seu mês; pelo que saiu da conta, entra no mês em que
                  a fatura foi paga.
                </p>
              </div>
              {fluxo.every((m) => m.receitas === 0 && m.despesas === 0) ? (
                <Vazio icone={ChartColumn} titulo="Nada pago ou recebido nesse período">
                  Os relatórios contam só o que já foi pago ou recebido.
                </Vazio>
              ) : (
                <GraficoDeColunas
                  rotulo={`Receitas e despesas por mês, ${filtros.regime === 'caixa' ? 'pelo que saiu da conta' : 'pela data da compra'}, de ${intervalo}`}
                  meses={meses}
                  // Despesas em cinza, sem cor como as saídas no resto do app e longe das cores das categorias logo abaixo; o nome e o total na legenda dizem qual é qual.
                  series={[
                    { nome: 'Receitas', cor: 'var(--entrada)', valores: receitas },
                    { nome: 'Despesas', cor: 'var(--borda-controle)', valores: despesas },
                  ]}
                  diferenca
                  parcial={ateHoje}
                  oculto={oculto}
                  extras={
                    <div>
                      <dt>Diferença</dt>
                      <dd>
                        <Valor centavos={somar(receitas) - somar(despesas)} sinal="sempre" colorir oculto={oculto} />
                      </dd>
                    </div>
                  }
                >
                  <TabelaPorMes
                    titulo="Receitas e despesas por mês"
                    colunas={[{ nome: 'Receitas' }, { nome: 'Despesas' }, { nome: 'Diferença', sinal: 'sempre' }]}
                    linhas={fluxo.map((m) => ({ mes: m.mes, valores: [m.receitas, m.despesas, m.receitas - m.despesas] }))}
                    oculto={oculto}
                    mesAtual={mesAtual}
                  />
                </GraficoDeColunas>
              )}
            </Secao>

            <Secao titulo="Gastos por categoria" rotuloId="relatorio-categorias" descricao="Pela data da compra, só o que já foi pago, descontados os estornos.">
              {d.categorias.length === 0 ? (
                <Vazio icone={Tags} titulo="Nenhum gasto pago nesse período" />
              ) : (
                <div className={estilos.listaDeCategorias}>
                  <table className={estilos.categorias}>
                    <caption className="so-leitor">Gastos por categoria de {intervalo}, do maior para o menor</caption>
                    <thead>
                      <tr>
                        <th scope="col">Categoria</th>
                        <th scope="col">Total</th>
                        <th scope="col">
                          {/* "%" no estreito: por extenso, o cabeçalho empurrava a tabela para fora da tela em 320 px. */}
                          <span className={estilos.porExtenso}>Participação</span>
                          <span className={estilos.abreviado} aria-hidden>
                            %
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.categorias.map((c) => (
                        <tr key={c.categoriaId}>
                          <th scope="row">
                            <span className={estilos.nomeDaCategoria}>
                              <PontoDeCor cor={c.cor} />
                              {c.nome}
                            </span>
                            {/* Um tom só: a cor fica no ponto, ao lado do nome. Com uma categoria, a barra não diria nada. */}
                            {d.categorias.length > 1 && <BarraDeProgresso proporcao={c.total / maiorCategoria} />}
                          </th>
                          <td>
                            <Valor centavos={c.total} oculto={oculto} />
                          </td>
                          <td>{formatarPercentual(c.participacao, c.participacao < 0.01 ? 1 : 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Secao>

            <Secao
              titulo="Patrimônio líquido no fim de cada mês"
              rotuloId="relatorio-patrimonio"
              descricao="Contas e investimentos menos o que se deve nos cartões e em dívidas. No mês atual, a posição de hoje."
            >
              {patrimonio.every((m) => m.contas === 0 && m.investimentos === 0 && m.cartoes === 0 && m.dividas === 0) ? (
                <Vazio icone={TrendingUp} titulo="Nenhum saldo registrado">
                  O patrimônio aparece quando houver contas com saldo.
                </Vazio>
              ) : (
                <GraficoDeLinha
                  rotulo={`Patrimônio líquido no fim de cada mês, de ${intervalo}`}
                  meses={patrimonio.map((m) => m.mes)}
                  valores={patrimonio.map((m) => m.patrimonioLiquido)}
                  composicao={[
                    { nome: 'Contas', valores: patrimonio.map((m) => m.contas) },
                    { nome: 'Investimentos', valores: patrimonio.map((m) => m.investimentos) },
                    { nome: 'Cartões', valores: patrimonio.map((m) => -m.cartoes) },
                    { nome: 'Dívidas', valores: patrimonio.map((m) => -m.dividas) },
                  ]}
                  parcial={{ mes: mesAtual, nota: 'hoje' }}
                  oculto={oculto}
                >
                  <TabelaPorMes
                    titulo="Composição do patrimônio no fim de cada mês"
                    colunas={[{ nome: 'Patrimônio líquido' }, { nome: 'Contas' }, { nome: 'Investimentos' }, { nome: 'Cartões' }, { nome: 'Dívidas' }]}
                    linhas={patrimonio.map((m) => ({ mes: m.mes, valores: [m.patrimonioLiquido, m.contas, m.investimentos, -m.cartoes, -m.dividas] }))}
                    oculto={oculto}
                    mesAtual={mesAtual}
                    notaDoMesAtual="hoje"
                  />
                </GraficoDeLinha>
              )}
            </Secao>

            <Secao titulo="Contas fixas, parcelas e gastos avulsos" rotuloId="relatorio-fixos" descricao="Despesas pagas em cada mês, pela data da compra.">
              {fixos.every((m) => m.recorrentes === 0 && m.parceladas === 0 && m.avulsas === 0) ? (
                <Vazio icone={Repeat} titulo="Nenhum gasto pago nesse período" />
              ) : (
                <GraficoDeColunas
                  rotulo={`Contas fixas, parcelas e gastos avulsos por mês, de ${intervalo}`}
                  meses={meses}
                  // Do mais fixo ao mais avulso, do cinza mais forte ao mais fraco, na rampa ordinal.
                  series={[
                    { nome: 'Contas fixas e assinaturas', cor: 'var(--ordinal-1)', valores: fixos.map((m) => m.recorrentes) },
                    { nome: 'Parcelas', cor: 'var(--ordinal-2)', valores: fixos.map((m) => m.parceladas) },
                    { nome: 'Gastos avulsos', cor: 'var(--ordinal-3)', valores: fixos.map((m) => m.avulsas) },
                  ]}
                  empilhado
                  parcial={ateHoje}
                  oculto={oculto}
                >
                  <TabelaPorMes
                    titulo="Contas fixas, parcelas e gastos avulsos por mês"
                    colunas={[{ nome: 'Contas fixas e assinaturas' }, { nome: 'Parcelas' }, { nome: 'Gastos avulsos' }, { nome: 'Total' }]}
                    linhas={fixos.map((m) => ({ mes: m.mes, valores: [m.recorrentes, m.parceladas, m.avulsas, m.recorrentes + m.parceladas + m.avulsas] }))}
                    oculto={oculto}
                    mesAtual={mesAtual}
                  />
                </GraficoDeColunas>
              )}
            </Secao>

            <Secao titulo={`Renda comprometida em ${nomeDoMesAtual}`} rotuloId="relatorio-renda" descricao="Mês atual, qualquer que seja o período escolhido.">
              {renda.proporcao === null ? (
                <Vazio icone={Wallet} titulo={`Nenhuma receita em ${nomeDoMesAtual}`}>
                  Sem receita no mês, não há como calcular quanto dela está comprometido.
                </Vazio>
              ) : (
                <div className={estilos.renda}>
                  <p className={estilos.percentual}>{formatarPercentual(renda.proporcao)}</p>
                  <p className={estilos.legendaDoPercentual}>da renda do mês vai para contas fixas, parcelas e dívidas</p>
                  <BarraDeProgresso tom="consumo" proporcao={renda.proporcao} rotulo={`Renda de ${nomeDoMesAtual} comprometida`} />
                  {renda.proporcao > 1 && <Aviso tom="alerta">Os compromissos do mês passam da renda.</Aviso>}
                  <p className={estilos.calculo}>
                    Cálculo: <Valor centavos={renda.compromissos} oculto={oculto} /> de contas fixas, parcelas e dívidas do mês, pagas ou não, divididos por{' '}
                    <Valor centavos={renda.receitas} oculto={oculto} /> de receitas do mês, recebidas ou a receber. Estornos dessas contas são descontados.
                  </p>
                </div>
              )}
            </Secao>

            <Secao titulo="Faturas por mês de vencimento" rotuloId="relatorio-faturas" descricao="Por cartão, incluindo cobranças previstas que ainda não foram feitas.">
              {cartoes.length === 0 ? (
                <Vazio icone={CreditCard} titulo="Nenhuma fatura com vencimento nesse período" />
              ) : (
                <GraficoDeColunas rotulo={`Faturas de cartão por mês de vencimento, de ${intervalo}`} meses={meses} series={faturasDosCartoes} empilhado oculto={oculto}>
                  <TabelaPorMes
                    titulo="Faturas por mês de vencimento"
                    colunas={[...cartoes.map((c) => ({ nome: c.nome })), { nome: 'Total' }]}
                    linhas={faturas.map((m, i) => {
                      const valores = faturasDosCartoes.map((s) => s.valores[i] ?? 0);
                      return { mes: m.mes, valores: [...valores, somar(valores)] };
                    })}
                    oculto={oculto}
                    mesAtual={mesAtual}
                    notaDoMesAtual={null}
                  />
                </GraficoDeColunas>
              )}
            </Secao>
          </div>
        </ViewTransition>
      </div>
    </>
  );
}
