import { ChartColumn, ChevronDown } from 'lucide-react';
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
import { coresDasFaturas } from './geometria';
import { GraficoDeColunas, TabelaPorMes } from './graficos';
import { capitalizar } from '../texto';
import { PERIODOS, hrefDosRelatorios, lerFiltros, periodoDaChave } from './periodo';
import estilos from './relatorios.module.css';

export const metadata: Metadata = { title: 'Relatórios' };

const somar = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const LEGENDA_DO_PATRIMONIO = 'O que você tem e o que deve';

export default async function PaginaDeRelatorios({ searchParams }: { searchParams: Promise<{ periodo?: string; regime?: string; analises?: string }> }) {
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
  // Despesas líquidas de estornos: num mês em que os estornos passam dos gastos, ela fica negativa, e o
  // negativo dela sobe do zero, sobre as receitas. A coluna inteira acima do zero é então o que sobrou.
  const estornoMaiorQueGasto = despesas.some((v) => v < 0);
  const maiorCategoria = Math.max(1, ...d.categorias.map((c) => c.total));
  const cartoes = [...new Map(faturas.flatMap((m) => m.faturas).map((f) => [f.cartaoId, f])).values()].sort((a, b) =>
    a.nome.localeCompare(b.nome, 'pt-BR'),
  );
  const coresDosCartoes = coresDasFaturas(cartoes.map((c) => c.cor));
  const faturasDosCartoes = cartoes.map((c, i) => ({
    nome: c.nome,
    cor: coresDosCartoes[i]!,
    valores: faturas.map((m) => m.faturas.find((f) => f.cartaoId === c.cartaoId)?.total ?? 0),
  }));
  // A fatura aberta é de um cartão, não do mês: a de outro cartão no mesmo mês pode já ter fechado. Como
  // o período termina no mês atual, só ele pode ter fatura aberta.
  const abertaNoCartao = (m: (typeof faturas)[number]) => cartoes.map((c) => m.faturas.find((f) => f.cartaoId === c.cartaoId)?.aberta ?? false);
  const faturasDoMesAtual = faturas.find((m) => m.mes === mesAtual);
  const faturaAberta = faturasDoMesAtual ? abertaNoCartao(faturasDoMesAtual).flatMap((aberta, i) => (aberta ? [i] : [])) : [];
  const { renda } = d;

  // Duas seções respondem às perguntas comuns ("entrou mais do que saiu?" e "onde gastei?"); as outras
  // ficam em "Mais análises". Seção sem dados não aparece, e sem dado nenhum fica um vazio só.
  const temFluxo = fluxo.some((m) => m.receitas !== 0 || m.despesas !== 0);
  const temCategorias = d.categorias.length > 0;
  const temPatrimonio = patrimonio.some((m) => m.contas !== 0 || m.investimentos !== 0 || m.cartoes !== 0 || m.dividas !== 0);
  const temFixos = fixos.some((m) => m.recorrentes !== 0 || m.parceladas !== 0 || m.avulsas !== 0);
  const temRenda = renda.proporcao !== null;
  const temFaturas = cartoes.length > 0;
  const analises = [
    temPatrimonio && 'patrimônio líquido',
    temRenda && 'renda comprometida',
    temFixos && 'contas fixas e parcelas',
    temFaturas && 'faturas',
    temFluxo && 'o mês em que entra o gasto no cartão',
  ].filter((a) => a !== false);
  const nada = !temFluxo && !temCategorias && analises.length === 0;

  const regime = (
    <Secao titulo="Mês em que entra o gasto no cartão" rotuloId="relatorio-regime" descricao="Vale para as receitas e despesas por mês.">
      <div className={estilos.regime}>
        <EscolhaPorLink
          rotulo="Mês em que entra o gasto no cartão"
          opcoes={[
            // A âncora segura a tela nesta seção: sem ela, a navegação volta ao topo da página.
            { rotulo: 'Pela data da compra', href: `${hrefDosRelatorios(filtros.periodo, 'competencia', true)}#relatorio-regime`, atual: filtros.regime === 'competencia' },
            { rotulo: 'Pelo que saiu da conta', href: `${hrefDosRelatorios(filtros.periodo, 'caixa', true)}#relatorio-regime`, atual: filtros.regime === 'caixa' },
          ]}
        />
        <p>
          Pela data da compra, o gasto no cartão entra no mês em que foi feito, cada parcela no seu mês; pelo que saiu da conta, entra no mês em que a fatura foi
          paga.
        </p>
      </div>
    </Secao>
  );

  return (
    <>
      <CabecalhoDaPagina
        titulo="Relatórios"
        descricao={de === periodo.ate ? `${capitalizar(intervalo)}, até hoje.` : `De ${intervalo}; ${nomeDoMesAtual} conta até hoje.`}
      />
      <div className={plano.trocaDePeriodo}>
        <EscolhaPorLink
          rotulo="Período"
          opcoes={PERIODOS.map((p) => ({ rotulo: p.rotulo, href: hrefDosRelatorios(p.chave, filtros.regime, filtros.analises), atual: p.chave === filtros.periodo }))}
        />
        {corte > 0 && <p className={estilos.inicioDosRegistros}>Seus registros começam em {formatarMes(meses[0]!)}.</p>}
        <ViewTransition update={{ 'troca-de-filtro': estilos.trocaDosRelatorios!, default: 'none' }} default="none">
          <div className={estilos.secoes}>
            {nada && (
              <Vazio icone={ChartColumn} titulo="Nada pago ou recebido nesse período" link={{ href: '/lancamentos/novo', rotulo: 'Registrar lançamento' }} nivel={2}>
                Os relatórios contam só o que já foi pago ou recebido. Escolha um período maior ou registre um lançamento.
              </Vazio>
            )}

            {temFluxo && (
              <Secao
                titulo="Receitas e despesas por mês"
                rotuloId="relatorio-fluxo"
                descricao={`Só o que já foi pago ou recebido${filtros.regime === 'caixa' ? ', com o cartão no mês em que a fatura foi paga' : ''}. Receitas acima do zero, despesas abaixo.${
                  estornoMaiorQueGasto ? ' Num mês em que os estornos passam dos gastos, a diferença sobe sobre as receitas, com sinal de mais.' : ''
                }`}
              >
                <GraficoDeColunas
                  rotulo={`Receitas e despesas por mês, ${filtros.regime === 'caixa' ? 'pelo que saiu da conta' : 'pela data da compra'}, de ${intervalo}`}
                  meses={meses}
                  // Despesas em neutro, sem cor como as saídas no resto do app e longe das cores das categorias logo abaixo.
                  series={[
                    { nome: 'Receitas', cor: 'var(--entrada)', valores: receitas },
                    { nome: 'Despesas', cor: 'var(--saida)', valores: despesas.map((v) => -v), sinal: 'sempre' },
                  ]}
                  resultado={{ nome: 'Sobrou', sinal: 'sempre' }}
                  parcial={ateHoje}
                  oculto={oculto}
                  extras={
                    <div>
                      <dt>Sobrou</dt>
                      <dd>
                        <Valor centavos={somar(receitas) - somar(despesas)} sinal="sempre" colorir oculto={oculto} />
                      </dd>
                    </div>
                  }
                >
                  <TabelaPorMes
                    titulo="Receitas e despesas por mês"
                    colunas={[{ nome: 'Receitas' }, { nome: 'Despesas', sinal: 'sempre' }, { nome: 'Sobrou', sinal: 'sempre' }]}
                    // Despesas com o sinal, como na legenda e na leitura do gráfico: a linha soma Receitas + Despesas = Sobrou.
                    linhas={fluxo.map((m) => ({ mes: m.mes, valores: [m.receitas, -m.despesas, m.receitas - m.despesas] }))}
                    oculto={oculto}
                    mesAtual={mesAtual}
                  />
                </GraficoDeColunas>
              </Secao>
            )}

            {temCategorias && (
              <Secao titulo="Gastos por categoria" rotuloId="relatorio-categorias" descricao="Pela data da compra, só o que já foi pago, descontados os estornos.">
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
              </Secao>
            )}

            {analises.length > 0 && (
              // Aberto depois de usar a troca de regime (analises) e com o regime trocado, para a escolha feita
              // ficar à vista; aberto também quando é tudo o que há. O valor não pode passar de aberto a
              // fechado numa troca de regime: o React fecharia a seção com o foco dentro dela.
              <details className={estilos.maisAnalises} open={filtros.analises || filtros.regime === 'caixa' || (!temFluxo && !temCategorias)}>
                <summary>
                  <span>
                    <span className={estilos.tituloDasAnalises}>Mais análises</span>
                    <span className={estilos.conteudoDasAnalises}>{capitalizar(analises.join(', ').replace(/, ([^,]*)$/, ' e $1'))}.</span>
                  </span>
                  <ChevronDown aria-hidden />
                </summary>
                <div className={estilos.secoes}>
                  {temFluxo && regime}

                  {temPatrimonio && (
                    <Secao
                      titulo="Patrimônio líquido no fim de cada mês"
                      rotuloId="relatorio-patrimonio"
                      descricao="Acima do zero, o que você tem em contas e investimentos; abaixo, o que deve em cartões e dívidas. A linha é a diferença, o patrimônio líquido. No mês atual, a posição de hoje."
                    >
                      <GraficoDeColunas
                        rotulo={`Patrimônio líquido no fim de cada mês, de ${intervalo}`}
                        meses={patrimonio.map((m) => m.mes)}
                        series={[
                          // Mesma cor nas duas: o lado do zero diz qual é qual. Uma entrada só na legenda, com os dois lados,
                          // em vez de dois quadrados iguais com nomes diferentes.
                          { nome: 'Contas e investimentos', legenda: LEGENDA_DO_PATRIMONIO, cor: 'var(--contexto)', valores: patrimonio.map((m) => m.contas + m.investimentos) },
                          { nome: 'Cartões e dívidas', legenda: LEGENDA_DO_PATRIMONIO, cor: 'var(--contexto)', valores: patrimonio.map((m) => -(m.cartoes + m.dividas)) },
                        ]}
                        resultado={{ nome: 'Líquido' }}
                        linha={{ nome: 'Patrimônio líquido' }}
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
                      </GraficoDeColunas>
                    </Secao>
                  )}

                  {temFixos && (
                    <Secao titulo="Contas fixas, parcelas e outros gastos" rotuloId="relatorio-fixos" descricao="Despesas pagas em cada mês, pela data da compra.">
                      <GraficoDeColunas
                        rotulo={`Contas fixas, parcelas e outros gastos por mês, de ${intervalo}`}
                        meses={meses}
                        // Do mais fixo ao mais avulso, do cinza mais forte ao mais fraco, na rampa ordinal.
                        series={[
                          { nome: 'Contas fixas e assinaturas', cor: 'var(--ordinal-1)', valores: fixos.map((m) => m.recorrentes) },
                          { nome: 'Parcelas', cor: 'var(--ordinal-2)', valores: fixos.map((m) => m.parceladas) },
                          { nome: 'Outros gastos', cor: 'var(--ordinal-3)', valores: fixos.map((m) => m.avulsas) },
                        ]}
                        resultado={{ nome: 'Total' }}
                        parcial={ateHoje}
                        oculto={oculto}
                      >
                        <TabelaPorMes
                          titulo="Contas fixas, parcelas e outros gastos por mês"
                          colunas={[{ nome: 'Contas fixas e assinaturas' }, { nome: 'Parcelas' }, { nome: 'Outros gastos' }, { nome: 'Total' }]}
                          linhas={fixos.map((m) => ({ mes: m.mes, valores: [m.recorrentes, m.parceladas, m.avulsas, m.recorrentes + m.parceladas + m.avulsas] }))}
                          oculto={oculto}
                          mesAtual={mesAtual}
                        />
                      </GraficoDeColunas>
                    </Secao>
                  )}

                  {temRenda && (
                    <Secao titulo={`Renda comprometida em ${nomeDoMesAtual}`} rotuloId="relatorio-renda" descricao="Mês atual, qualquer que seja o período escolhido.">
                      <div className={estilos.renda}>
                        <p className={estilos.percentual}>{formatarPercentual(renda.proporcao!)}</p>
                        <p className={estilos.legendaDoPercentual}>da renda do mês vai para contas fixas, parcelas e dívidas</p>
                        <BarraDeProgresso tom="consumo" proporcao={renda.proporcao!} rotulo={`Renda de ${nomeDoMesAtual} comprometida`} />
                        {renda.proporcao! > 1 && <Aviso tom="alerta">Os compromissos do mês passam da renda.</Aviso>}
                        <p className={estilos.calculo}>
                          Cálculo: <Valor centavos={renda.compromissos} oculto={oculto} /> de contas fixas, parcelas e dívidas do mês, pagas ou não, divididos por{' '}
                          <Valor centavos={renda.receitas} oculto={oculto} /> de receitas do mês, recebidas ou a receber. Estornos dessas contas são descontados.
                        </p>
                      </div>
                    </Secao>
                  )}

                  {temFaturas && (
                    <Secao
                      titulo="Faturas por mês de vencimento"
                      rotuloId="relatorio-faturas"
                      descricao="Por cartão, incluindo cobranças agendadas que ainda não aconteceram."
                    >
                      <GraficoDeColunas
                        rotulo={`Faturas de cartão por mês de vencimento, de ${intervalo}`}
                        meses={meses}
                        series={faturasDosCartoes}
                        resultado={{ nome: 'Total' }}
                        parcial={faturaAberta.length > 0 ? { mes: mesAtual, nota: 'fatura aberta', series: faturaAberta } : undefined}
                        oculto={oculto}
                      >
                        <TabelaPorMes
                          titulo="Faturas por mês de vencimento"
                          colunas={[...cartoes.map((c) => ({ nome: c.nome })), { nome: 'Total' }]}
                          linhas={faturas.map((m, i) => {
                            const valores = faturasDosCartoes.map((s) => s.valores[i] ?? 0);
                            return { mes: m.mes, valores: [...valores, somar(valores)], notas: abertaNoCartao(m).map((aberta) => (aberta ? 'aberta' : undefined)) };
                          })}
                          oculto={oculto}
                          mesAtual={mesAtual}
                          notaDoMesAtual={null}
                        />
                      </GraficoDeColunas>
                    </Secao>
                  )}
                </div>
              </details>
            )}
          </div>
        </ViewTransition>
      </div>
    </>
  );
}
