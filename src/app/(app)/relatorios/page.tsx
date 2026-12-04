import { ChartColumn, CreditCard, Repeat, Tags, TrendingUp, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Aviso, BarraDeProgresso, CabecalhoDaPagina, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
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
import { BarraHorizontal, GraficoDeColunas, GraficoDeLinha, TabelaPorMes } from './graficos';
import { PERIODOS, hrefDosRelatorios, lerFiltros, periodoDaChave } from './periodo';
import estilos from './relatorios.module.css';

export const metadata: Metadata = { title: 'Relatórios' };

/** Opções por link: funcionam sem JavaScript e ficam no histórico. */
function Alternancia({ rotulo, opcoes }: { rotulo: string; opcoes: { texto: string; href: string; ativa: boolean }[] }) {
  return (
    <nav aria-label={rotulo} className={estilos.alternancia}>
      <ul>
        {opcoes.map((o) => (
          <li key={o.texto}>
            <Link href={o.href as never} aria-current={o.ativa ? 'page' : undefined} scroll={false}>
              {o.texto}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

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

  const meses = d.fluxo.map((m) => m.mes);
  const nomeDoMesAtual = formatarMes(mesAtual, 'nomeDoMes');
  const intervalo = `${formatarMes(periodo.de)} a ${formatarMes(periodo.ate)}`;
  const receitas = d.fluxo.map((m) => m.receitas);
  const despesas = d.fluxo.map((m) => m.despesas);
  const maiorCategoria = d.categorias[0]?.total ?? 1;
  const cartoes = [...new Map(d.faturas.flatMap((m) => m.faturas).map((f) => [f.cartaoId, f])).values()].sort((a, b) =>
    a.nome.localeCompare(b.nome, 'pt-BR'),
  );
  const faturasDosCartoes = cartoes.map((c) => ({
    nome: c.nome,
    cor: `var(--cat-${c.cor})`,
    valores: d.faturas.map((m) => m.faturas.find((f) => f.cartaoId === c.cartaoId)?.total ?? 0),
  }));
  const { renda } = d;
  // Antes do primeiro registro não havia patrimônio zero: o app ainda não sabia dele.
  const patrimonio = d.patrimonio.slice(Math.max(0, d.patrimonio.findIndex((m) => m.contas || m.investimentos || m.cartoes || m.dividas)));

  return (
    <>
      <CabecalhoDaPagina
        titulo="Relatórios"
        descricao={periodo.de === periodo.ate ? `${capitalizar(formatarMes(periodo.de))}, até hoje.` : `De ${intervalo}; ${nomeDoMesAtual} conta até hoje.`}
        acoes={
          <Alternancia
            rotulo="Período"
            opcoes={PERIODOS.map((p) => ({ texto: p.rotulo, href: hrefDosRelatorios(p.chave, filtros.regime), ativa: p.chave === filtros.periodo }))}
          />
        }
      />
      <div className={estilos.secoes}>
        <Secao titulo="Receitas e despesas por mês" rotuloId="relatorio-fluxo" descricao="Só o que já foi pago ou recebido.">
          <div className={estilos.regime}>
            <Alternancia
              rotulo="Mês em que entra o gasto no cartão"
              opcoes={[
                { texto: 'Pela data da compra', href: hrefDosRelatorios(filtros.periodo, 'competencia'), ativa: filtros.regime === 'competencia' },
                { texto: 'Pelo que saiu da conta', href: hrefDosRelatorios(filtros.periodo, 'caixa'), ativa: filtros.regime === 'caixa' },
              ]}
            />
            <p>
              Pela data da compra, o gasto no cartão entra no mês em que foi feito, cada parcela no seu mês; pelo que saiu da conta, entra no mês em que
              a fatura foi paga.
            </p>
          </div>
          {d.fluxo.every((m) => m.receitas === 0 && m.despesas === 0) ? (
            <Vazio icone={ChartColumn} titulo="Nada pago ou recebido nesse período">
              Os relatórios contam só o que já foi pago ou recebido.
            </Vazio>
          ) : (
            <GraficoDeColunas
              rotulo={`Receitas e despesas por mês, ${filtros.regime === 'caixa' ? 'pelo que saiu da conta' : 'pela data da compra'}, de ${intervalo}`}
              meses={meses}
              series={[
                { nome: 'Receitas', cor: 'var(--entrada)', valores: receitas },
                { nome: 'Despesas', cor: 'var(--cat-azul)', valores: despesas },
              ]}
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
                linhas={d.fluxo.map((m) => ({ mes: m.mes, valores: [m.receitas, m.despesas, m.receitas - m.despesas] }))}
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
            <table className={estilos.categorias}>
              <caption className="so-leitor">Gastos por categoria de {intervalo}, do maior para o menor</caption>
              <thead>
                <tr>
                  <th scope="col">Categoria</th>
                  <th scope="col">Total</th>
                  <th scope="col">Participação</th>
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
                      <BarraHorizontal proporcao={c.total / maiorCategoria} cor={`var(--cat-${c.cor})`} />
                    </th>
                    <td>
                      <Valor centavos={c.total} oculto={oculto} />
                    </td>
                    <td>{formatarPercentual(c.participacao, c.participacao < 0.01 ? 1 : 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
            <div className={estilos.pilha}>
              <GraficoDeLinha
                rotulo={`Patrimônio líquido no fim de cada mês, de ${formatarMes(patrimonio[0]!.mes)} a ${formatarMes(periodo.ate)}`}
                meses={patrimonio.map((m) => m.mes)}
                valores={patrimonio.map((m) => m.patrimonioLiquido)}
                oculto={oculto}
              />
              <TabelaPorMes
                titulo="Composição do patrimônio no fim de cada mês"
                colunas={[{ nome: 'Contas' }, { nome: 'Investimentos' }, { nome: 'Cartões' }, { nome: 'Dívidas' }, { nome: 'Patrimônio líquido' }]}
                linhas={patrimonio.map((m) => ({ mes: m.mes, valores: [m.contas, m.investimentos, -m.cartoes, -m.dividas, m.patrimonioLiquido] }))}
                oculto={oculto}
                mesAtual={mesAtual}
                notaDoMesAtual="hoje"
              />
            </div>
          )}
        </Secao>

        <Secao titulo="Contas fixas, parcelas e gastos avulsos" rotuloId="relatorio-fixos" descricao="Despesas pagas em cada mês, pela data da compra.">
          {d.fixos.every((m) => m.recorrentes === 0 && m.parceladas === 0 && m.avulsas === 0) ? (
            <Vazio icone={Repeat} titulo="Nenhum gasto pago nesse período" />
          ) : (
            <GraficoDeColunas
              rotulo={`Contas fixas, parcelas e gastos avulsos por mês, de ${intervalo}`}
              meses={meses}
              series={[
                { nome: 'Contas fixas e assinaturas', cor: 'var(--cat-violeta)', valores: d.fixos.map((m) => m.recorrentes) },
                { nome: 'Parcelas', cor: 'var(--cat-ambar)', valores: d.fixos.map((m) => m.parceladas) },
                { nome: 'Gastos avulsos', cor: 'var(--cat-rosa)', valores: d.fixos.map((m) => m.avulsas) },
              ]}
              empilhado
              oculto={oculto}
            >
              <TabelaPorMes
                titulo="Contas fixas, parcelas e gastos avulsos por mês"
                colunas={[{ nome: 'Contas fixas e assinaturas' }, { nome: 'Parcelas' }, { nome: 'Gastos avulsos' }, { nome: 'Total' }]}
                linhas={d.fixos.map((m) => ({ mes: m.mes, valores: [m.recorrentes, m.parceladas, m.avulsas, m.recorrentes + m.parceladas + m.avulsas] }))}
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
              <BarraDeProgresso
                proporcao={Math.min(renda.proporcao, 1)}
                rotulo={`Renda de ${nomeDoMesAtual} comprometida`}
                cor={renda.proporcao > 1 ? 'var(--alerta)' : undefined}
              />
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
                linhas={d.faturas.map((m, i) => {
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
    </>
  );
}
