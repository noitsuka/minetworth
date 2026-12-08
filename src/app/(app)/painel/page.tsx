import { ArrowDown, ArrowUp, CalendarClock, ChartBar, ChartLine, Check, ChevronRight, CircleAlert, Eye, EyeOff, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BarraDeProgresso, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { GraficoDeSaldo } from '@/componentes/graficos/grafico-de-saldo';
import plano from '@/componentes/graficos/plano.module.css';
import { Linha, Lista } from '@/componentes/lista';
import { BotaoDeEnvio } from '@/componentes/pendente';
import { Valor, textoDoValor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { adicionarMeses, diaDaSemana, diferencaEmDias, ehMesValido, fimDoMes, formatarData, formatarMes, mesDaData, primeiroDiaDoMes } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import type { PassoDaProjecao } from '@/dominio/projecao';
import { obterPainel, type Painel } from '@/servidor/casos-de-uso/painel';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { alternarValoresOcultos } from '../acoes-da-sessao';
import { PagarFatura } from '../cartoes/[id]/pagar-fatura';
import { contasParaPagar, EtiquetaDaFatura, quandoDaFatura } from '../cartoes/fatura';
import { AcaoComErro } from '../lancamentos/acao-com-erro';
import { alternarEfetivado } from '../lancamentos/acoes-rapidas';
import { capitalizar, plural } from '../texto';
import estilos from './painel.module.css';
import { explicacaoDoNegativo } from './texto-do-livre';

export const metadata: Metadata = { title: 'Painel' };

const DIAS_DA_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const listaDeNomes = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

/** "Quinta, 10 de dez": o dia da semana ajuda a lembrar quando o dinheiro precisa estar na conta. */
const rotuloDoDia = (data: string) => `${capitalizar(DIAS_DA_SEMANA[diaDaSemana(data)]!)}, ${formatarData(data, 'diaMes')}`;

/** "hoje", "amanhã", "em 6 dias": o prazo pesa mais que a data no que vence em breve. */
function prazo(data: string, hoje: string): string {
  const dias = diferencaEmDias(hoje, data);
  return dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`;
}

export default async function PaginaDoPainel({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const contexto = await obterContexto();
  const pedido = (await searchParams).mes;
  const mesAtual = mesDaData(contexto.hoje);
  const mes = pedido && ehMesValido(pedido) ? pedido : mesAtual;
  const p = await noEscopoDoUsuario((escopo) => obterPainel(escopo, mes));
  const oculto = contexto.ocultarValores;
  const fimDoPeriodo = fimDoMes(primeiroDiaDoMes(mes));
  const nomeDoMes = formatarMes(mes, 'nomeDoMes');

  // O rótulo muda com o estado; aria-pressed junto faria o leitor anunciar "Mostrar valores, pressionado".
  const cabecalho = (
    <header className={estilos.cabecalho}>
      <NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho="/painel" titulo secao="Painel" />
      <form action={alternarValoresOcultos} className={estilos.alternar}>
        {/* O ícone fica no rótulo pendente: abaixo de 640 px o texto some, e o botão não fica vazio. */}
        <BotaoDeEnvio
          variante="fantasma"
          pequeno
          rotuloPendente={
            <>
              {oculto ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
              <span className={estilos.rotuloDoAlternar}>{oculto ? 'Mostrando…' : 'Ocultando…'}</span>
            </>
          }
        >
          {oculto ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
          <span className={estilos.rotuloDoAlternar}>{oculto ? 'Mostrar valores' : 'Ocultar valores'}</span>
        </BotaoDeEnvio>
      </form>
    </header>
  );

  if (p.contas.length === 0) {
    return (
      <>
        {cabecalho}
        <Secao>
          <Vazio icone={Wallet} titulo="Nenhuma conta cadastrada" nivel={2} link={{ href: '/contas/nova', rotulo: 'Adicionar conta' }}>
            Cadastre a conta onde seu dinheiro fica, com o saldo de hoje. A partir dela o painel mostra quanto está livre até o fim do mês.
          </Vazio>
        </Secao>
      </>
    );
  }

  const atual = p.momento === 'atual';
  // O que está em atraso vem primeiro; o resto segue pela data (o sort é estável).
  const proximos = (p.proximos ?? []).toSorted((a, b) => Number(b.emAtraso) - Number(a.emAtraso));
  // Um gráfico de zeros não diz nada: ele espera o primeiro lançamento.
  const temMovimento = p.saldoDiario.some((ponto) => ponto.realizado) || (p.projecao?.passos.length ?? 0) > 0;
  // Uma categoria só não vira "Outras": aparece pelo nome.
  const categoriasVisiveis = p.categorias.length > 7 ? p.categorias.slice(0, 6) : p.categorias;
  const outras = p.categorias.slice(categoriasVisiveis.length);
  const totalDasOutras = outras.reduce((total, c) => total + c.total, 0);
  // "Outras" soma várias categorias e pode passar da maior: a escala vai até a maior das duas.
  const escalaDasCategorias = Math.max(...categoriasVisiveis.map((c) => c.total), totalDasOutras, 1);
  const maiorSobra = Math.max(...p.sobraPorMes.map((m) => Math.abs(m.sobra)), 1);
  // Só a fatura que pesa agora, a primeira a vencer de cada cartão; as seguintes ficam em Contas e cartões.
  const faturaAtual = [...Map.groupBy(p.faturas, (f) => f.cartaoId).values()].map(([primeira]) => primeira!);

  const nomeDoPasso = (passo: PassoDaProjecao) => {
    const cartao = passo.tipo === 'fatura' && p.contas.find((c) => c.id === passo.cartaoId);
    // O mês já está no grupo do dia; sem ele o nome cabe numa linha.
    return cartao ? `Fatura ${cartao.nome}` : passo.descricao;
  };
  // Como em /contas: só a fatura que já fechou e ainda tem saldo pode ser paga.
  const pagarFatura = (cartaoId: string | undefined, fatura: string | undefined) => {
    const f = p.faturas.find((g) => g.cartaoId === cartaoId && g.fatura === fatura && (g.situacao === 'fechada' || g.situacao === 'vencida') && g.saldo > 0);
    return (
      f && (
        <div className={estilos.pagar}>
          <PagarFatura
            cartaoId={f.cartaoId}
            cartaoNome={f.cartaoNome}
            fatura={f.fatura}
            vencimento={f.vencimento}
            saldo={f.saldo}
            contas={contasParaPagar(p.contas)}
            hoje={contexto.hoje}
          />
        </div>
      )
    );
  };

  const item = (passo: PassoDaProjecao) => {
    const pagar = atual && passo.tipo === 'fatura' && pagarFatura(passo.cartaoId, passo.fatura);
    // Fatura se paga pelo botão dela; o que já está confirmado (efetivado com data futura) não tem o que marcar.
    const marcavel = atual && passo.tipo !== 'fatura' && passo.certeza === 'previsto';
    const transferencia = passo.tipo === 'transferencia';
    const rotulo = transferencia ? 'Transferi' : passo.valor > 0 ? 'Recebi' : 'Paguei';
    return (
      <li key={passo.id} className={`${estilos.item} ${pagar ? estilos.comPagar : ''}`}>
        <p className={estilos.oQue}>
          {nomeDoPasso(passo)}
          {passo.certeza === 'previsto' && passo.tipo === 'fatura' && <span className={estilos.detalhe}>inclui cobranças agendadas</span>}
        </p>
        <Valor centavos={passo.valor} sinal="sempre" colorir oculto={oculto} className={estilos.valorDoItem} />
        {pagar}
        {marcavel && (
          <div className={estilos.marcar}>
            {/* O texto visível abre o nome acessível, para quem comanda por voz dizer o que vê. */}
            <AcaoComErro
              acao={alternarEfetivado}
              campos={{ id: passo.id, efetivado: 'sim' }}
              botao={{
                variante: 'secundario',
                pequeno: true,
                rotuloPendente: rotulo,
                'aria-label': transferencia
                  ? `${rotulo}: marcar a transferência ${passo.descricao} como feita`
                  : `${rotulo}: marcar ${passo.descricao} como ${passo.valor > 0 ? 'recebido' : 'pago'}`,
              }}
            >
              <Check aria-hidden />
              {rotulo}
            </AcaoComErro>
          </div>
        )}
      </li>
    );
  };

  // Um grupo por dia; o que está atrasado vem antes, num grupo próprio.
  const diaDoPasso = (passo: PassoDaProjecao) => (passo.emAtraso ? 'atraso' : passo.data);
  const porDia = (passos: PassoDaProjecao[]) =>
    [...Map.groupBy(passos, diaDoPasso)].map(([dia, doDia]) => (
      <li key={dia} className={estilos.dia}>
        <h3 className={estilos.quando}>
          {dia === 'atraso' ? (
            <Etiqueta tom="alerta">Em atraso</Etiqueta>
          ) : (
            <>
              <time dateTime={dia}>{rotuloDoDia(dia)}</time>
              {atual && (
                <>
                  {' · '}
                  <span className={diferencaEmDias(contexto.hoje, dia) <= 1 ? estilos.logo : undefined}>{prazo(dia, contexto.hoje)}</span>
                </>
              )}
            </>
          )}
        </h3>
        <ul className={estilos.itens}>{doDia.map(item)}</ul>
      </li>
    ));

  // Uns cinco itens à vista, cortados entre dois dias: um dia não fica metade na lista e metade em "Mais".
  // O grupo "Em atraso" é um dia só para o corte e fica inteiro à vista: o atrasado não se esconde em "Mais".
  const corte = proximos.findIndex((passo, i) => i >= 5 && diaDoPasso(passo) !== diaDoPasso(proximos[i - 1]!));
  const visiveis = corte < 0 ? proximos : proximos.slice(0, corte);
  const restantes = corte < 0 ? [] : proximos.slice(corte);
  const ateOFim = formatarData(fimDoPeriodo, 'diaMes');
  const previsto = p.previsto ?? { entra: 0, sai: 0 };

  return (
    // Na troca de mês, o gráfico do saldo esmaece enquanto o mês novo não chega.
    <div className={`${plano.trocaDePeriodo} ${estilos.painel}`}>
      {cabecalho}
      <div className={estilos.grade}>
        <Folha p={p} hoje={contexto.hoje} oculto={oculto} />

        {atual && <ProximosPassos p={p} />}

        {p.proximos && (
          <Secao
            titulo={atual ? 'Próximos vencimentos' : `Contas de ${nomeDoMes}`}
            rotuloId="vencimentos"
            // Fora do mês atual, A receber e A pagar já estão na folha, logo acima.
            descricao={
              atual &&
              (previsto.sai > 0 || previsto.entra > 0) && (
                <>
                  {previsto.sai > 0 && (
                    <>
                      <Valor centavos={previsto.sai} oculto={oculto} className={estilos.totalNoSubtitulo} /> a pagar
                    </>
                  )}
                  {previsto.sai > 0 && previsto.entra > 0 && ' e '}
                  {previsto.entra > 0 && (
                    <>
                      <Valor centavos={previsto.entra} oculto={oculto} className={estilos.totalNoSubtitulo} /> a receber
                    </>
                  )}
                  {` até ${ateOFim}`}
                </>
              )
            }
            link={{ href: atual ? '/calendario' : `/calendario?mes=${mes}`, rotulo: 'Calendário' }}
            className={`${estilos.vencimentos} ${atual ? '' : estilos.semAcao}`}
          >
            {proximos.length === 0 ? (
              <Vazio
                icone={CalendarClock}
                titulo={atual ? `Nada vence até ${ateOFim}` : `Nada previsto para ${nomeDoMes}`}
                // Nos próximos passos o mesmo convite já está logo acima.
                link={atual && !p.primeirosPassos.contas ? undefined : { href: '/contas-fixas/nova', rotulo: 'Cadastrar conta fixa' }}
              >
                Contas fixas, parcelas e faturas aparecem aqui e saem quando são pagas.
              </Vazio>
            ) : (
              <>
                <ul className={estilos.dias}>{porDia(visiveis)}</ul>
                {restantes.length > 0 && (
                  <details className={estilos.mais}>
                    <summary>
                      <ChevronRight aria-hidden />
                      Mais {restantes.length} {atual ? `até ${ateOFim}` : `em ${nomeDoMes}`}
                    </summary>
                    <ul className={estilos.dias}>{porDia(restantes)}</ul>
                  </details>
                )}
              </>
            )}
          </Secao>
        )}

        <Secao titulo="Evolução" rotuloId="evolucao" link={{ href: '/relatorios', rotulo: 'Relatórios' }} className={`${estilos.evolucao} ${p.proximos ? '' : estilos.larga}`}>
          {temMovimento ? (
            <>
              <h3 className={estilos.subtitulo}>Saldo dia a dia em {nomeDoMes}</h3>
              <GraficoDeSaldo
                pontos={p.saldoDiario}
                hoje={atual ? contexto.hoje : undefined}
                oculto={oculto}
                rotulo={`Saldo das contas dia a dia em ${formatarMes(mes)}`}
                legenda
                // Sem a régua do livre (reservado e livreParaGastar): os dois valores já estão na folha, logo acima.
                movimentos={p.proximos ?? undefined}
                destaque={
                  atual && p.projecao && !oculto
                    ? {
                        data: p.projecao.menorSaldo.data,
                        saldo: p.projecao.menorSaldo.saldo,
                        rotulo: `Dia mais apertado: ${textoDoValor(p.projecao.menorSaldo.saldo)}`,
                      }
                    : null
                }
              />
            </>
          ) : (
            <Vazio
              icone={ChartLine}
              titulo={`Nenhum lançamento em ${nomeDoMes}`}
              link={p.momento === 'passado' ? undefined : { href: '/lancamentos/novo', rotulo: 'Registrar lançamento' }}
            >
              O saldo dia a dia aparece aqui com o primeiro lançamento.
            </Vazio>
          )}
          {p.sobraPorMes.length > 0 && (
            <>
              <h3 className={estilos.subtitulo}>Quanto sobrou por mês</h3>
              <ul className={estilos.sobra}>
                {p.sobraPorMes.map((m) => (
                  <li key={m.mes}>
                    <span>{capitalizar(formatarMes(m.mes, 'nomeDoMes'))}</span>
                    {/* O mês em que faltou dinheiro não pode parecer igual ao que sobrou: a barra e o valor vão para o tom de alerta. */}
                    <BarraDeProgresso proporcao={Math.abs(m.sobra) / maiorSobra} cor={m.sobra < 0 ? 'var(--alerta)' : undefined} />
                    <Valor centavos={m.sobra} sinal="sempre" oculto={oculto} className={m.sobra < 0 ? estilos.negativo : undefined} />
                  </li>
                ))}
              </ul>
              <p className={estilos.nota}>O que entrou menos o que foi gasto, pela data da compra. Um mês entra aqui depois que termina.</p>
            </>
          )}
        </Secao>

        <Secao
          titulo="Gastos por categoria"
          rotuloId="gastos-por-categoria"
          descricao={atual && p.categorias.length > 0 ? 'Do dia 1º até hoje' : undefined}
          link={{ href: '/relatorios', rotulo: 'Relatórios' }}
          className={estilos.categorias}
        >
          {p.categorias.length === 0 ? (
            <Vazio
              icone={ChartBar}
              titulo={p.momento === 'futuro' ? `Nenhum gasto em ${nomeDoMes} ainda` : `Nenhum gasto registrado em ${nomeDoMes}`}
              link={p.momento === 'passado' ? undefined : { href: '/lancamentos/novo?tipo=despesa', rotulo: 'Registrar gasto' }}
            >
              Cada gasto entra aqui pela categoria escolhida no lançamento.
            </Vazio>
          ) : (
            <ul className={estilos.listaDeCategorias}>
              {categoriasVisiveis.map((c) => (
                <li key={c.categoriaId}>
                  <span className={estilos.nomeDaCategoria}>
                    <PontoDeCor cor={c.cor} />
                    {c.nome}
                  </span>
                  <Valor centavos={c.total} oculto={oculto} />
                  {/* Com uma categoria só, a barra seria sempre cheia e não compararia nada. */}
                  {p.categorias.length > 1 && (
                    <div className={estilos.barra}>
                      <BarraDeProgresso proporcao={c.total / escalaDasCategorias} />
                    </div>
                  )}
                </li>
              ))}
              {outras.length > 0 && (
                <li>
                  {/* Ponto vazado: nenhuma cor de categoria real. */}
                  <span className={estilos.nomeDaCategoria}>
                    <span className={estilos.pontoDasOutras} aria-hidden />
                    Outras {outras.length} categorias
                  </span>
                  <Valor centavos={totalDasOutras} oculto={oculto} />
                  <div className={estilos.barra}>
                    <BarraDeProgresso proporcao={totalDasOutras / escalaDasCategorias} />
                  </div>
                </li>
              )}
            </ul>
          )}
        </Secao>

        <Secao
          titulo="Contas e cartões"
          rotuloId="contas-e-cartoes"
          descricao={atual ? undefined : 'Saldos e faturas de hoje'}
          link={{ href: '/contas', rotulo: 'Ver todas' }}
          className={estilos.contas}
        >
          <Lista rotulo="Contas do dia a dia">
            {p.contas
              .filter((c) => ehContaDoDiaADia(c.tipo))
              .map((c) => (
                <Linha
                  key={c.id}
                  href={`/contas/${c.id}`}
                  inicio={<PontoDeCor cor={c.cor} />}
                  titulo={c.nome}
                  valor={<Valor centavos={c.saldo} oculto={oculto} className={c.saldo < 0 ? estilos.negativo : undefined} />}
                />
              ))}
          </Lista>
          {faturaAtual.length > 0 && (
            <ul className={estilos.cartoes} aria-label="Cartões de crédito">
              {faturaAtual.map((f) => {
                const cartao = p.contas.find((c) => c.id === f.cartaoId);
                return (
                  <li key={f.cartaoId} className={estilos.cartao}>
                    <PontoDeCor cor={cartao?.cor ?? 'ardosia'} />
                    <div className={estilos.sobreOCartao}>
                      <Link href={`/cartoes/${f.cartaoId}?fatura=${f.fatura}` as never} className={estilos.alvo}>
                        {f.cartaoNome}
                      </Link>
                      <p>
                        <EtiquetaDaFatura situacao={f.situacao} /> {quandoDaFatura(f, contexto.hoje)}
                      </p>
                    </div>
                    <Valor centavos={f.saldo} oculto={oculto} className={estilos.valorDoCartao} />
                    <LimiteUsado cartao={cartao} oculto={oculto} />
                  </li>
                );
              })}
            </ul>
          )}
        </Secao>
      </div>
    </div>
  );
}

/**
 * O topo do painel como uma folha de extrato, na ordem em que se faz a conta no papel: quanto há
 * nas contas, o que entrou e saiu no mês e, no mês atual, o que ainda vem até o fim dele, fechando
 * no livre para gastar. Mês passado e futuro ficam só com as duas primeiras partes.
 */
function Folha({ p, hoje, oculto }: { p: Painel; hoje: string; oculto: boolean }) {
  const fim = fimDoMes(primeiroDiaDoMes(p.mes));
  const ateOFim = formatarData(fim, 'diaMes');
  const nomeDoMes = formatarMes(p.mes, 'nomeDoMes');
  const doDiaADia = p.contas.filter((c) => ehContaDoDiaADia(c.tipo));
  const investido = p.contas.filter((c) => c.tipo === 'investimento').reduce((total, c) => total + c.saldo, 0);
  const comoFoiOMes = (entrou: number, saiu: number, rotulos: [string, string, string, string]) => {
    const sobra = entrou - saiu;
    return (
      <dl className={estilos.figuras}>
        <div>
          <dt>{rotulos[0]}</dt>
          <dd>
            <Valor centavos={entrou} oculto={oculto} proporcional />
          </dd>
        </div>
        <div>
          <dt>{rotulos[1]}</dt>
          <dd>
            <Valor centavos={saiu} oculto={oculto} proporcional />
          </dd>
        </div>
        <div>
          <dt>{sobra < 0 ? rotulos[3] : rotulos[2]}</dt>
          <dd>
            <Valor centavos={Math.abs(sobra)} oculto={oculto} proporcional className={sobra < 0 ? estilos.negativo : undefined} />
          </dd>
        </div>
      </dl>
    );
  };

  if (p.momento !== 'atual' || !p.projecao || p.livreParaGastar === null) {
    const passado = p.momento === 'passado';
    return (
      <Secao className={estilos.folha}>
        <div className={estilos.partes}>
          <div className={`${estilos.parte} ${estilos.hoje}`}>
            <h2 className={estilos.rotulo}>{passado ? `Nas suas contas em ${ateOFim}` : `Previsto nas suas contas em ${ateOFim}`}</h2>
            <p className={estilos.saldo}>
              <Valor centavos={p.saldoDiario.at(-1)?.saldo ?? 0} oculto={oculto} destaque />
            </p>
            <p className={estilos.nota}>
              {passado ? 'Soma das contas do dia a dia no fim do mês, sem investimentos.' : `O saldo de hoje mais o que está marcado para entrar e sair até ${ateOFim}.`}
            </p>
          </div>
          <div className={`${estilos.parte} ${estilos.mes}`}>
            <h2 className={estilos.rotulo}>{passado ? `Em ${nomeDoMes}` : `Previsto para ${nomeDoMes}`}</h2>
            {passado
              ? comoFoiOMes(p.recebido, p.gasto, ['Recebido', 'Gasto', 'Sobrou', 'Faltou'])
              : comoFoiOMes(p.previsto?.entra ?? 0, p.previsto?.sai ?? 0, ['A receber', 'A pagar', 'Sobra', 'Falta'])}
          </div>
        </div>
      </Secao>
    );
  }

  const { menorSaldo, saldoFinal, primeiroDiaNegativo, passos } = p.projecao;
  const livre = p.livreParaGastar;
  const sai = p.previsto?.sai ?? 0;
  const entra = p.previsto?.entra ?? 0;
  const saidas = passos.filter((passo) => passo.valor < 0);
  const faturas = saidas.filter((passo) => passo.tipo === 'fatura').length;
  // Transferência agendada (para um investimento, por exemplo) também sai, mas não é conta.
  const transferencias = saidas.filter((passo) => passo.tipo === 'transferencia').length;
  const contas = saidas.length - faturas - transferencias;
  const emAtraso = saidas.filter((passo) => passo.emAtraso).length;
  const oQueSai = [
    contas > 0 && plural(contas, 'conta', 'contas'),
    transferencias > 0 && plural(transferencias, 'transferência', 'transferências'),
    faturas > 0 && plural(faturas, 'fatura', 'faturas'),
  ].filter((parte) => parte !== false);
  // O que entra depois do dia mais apertado, menos o que sai depois dele, só conta quando entrar.
  const aindaNaoConta = menorSaldo.saldo - saldoFinal;
  const depoisDe = menorSaldo.data === hoje ? 'hoje' : formatarData(menorSaldo.data, 'diaMes');
  const semConta = passos.length === 0 && p.reservado === 0;
  const porQueNegativo = explicacaoDoNegativo({ hoje, ateOFim, saldoEmContas: p.saldoEmContas, entra, saldoFinal, primeiroDiaNegativo, semConta });
  const comparacao = p.gastoNoMesmoPontoDoMesAnterior ? p.gasto / p.gastoNoMesmoPontoDoMesAnterior - 1 : null;
  // Pelo percentual escrito: abaixo de 0,5% a tela diz "0%", e a seta mentiria.
  const sentido = comparacao === null || Math.round(Math.abs(comparacao) * 100) === 0 ? 0 : Math.sign(comparacao);
  // "7 de nov" não se parte no fim da linha.
  const ateOMesmoDia = formatarData(adicionarMeses(hoje, -1), 'diaMes').replaceAll(' ', ' ');

  return (
    <Secao className={estilos.folha}>
      <div className={estilos.partes}>
        <div className={`${estilos.parte} ${estilos.hoje}`}>
          <h2 className={estilos.rotulo}>Nas suas contas hoje</h2>
          <p className={estilos.saldo}>
            <Valor centavos={p.saldoEmContas} oculto={oculto} destaque />
          </p>
          <p className={estilos.nota}>
            {doDiaADia.length === 0
              ? 'Nenhuma conta do dia a dia.'
              : doDiaADia.length <= 3
                ? `Em ${plural(doDiaADia.length, 'conta', 'contas')}: ${listaDeNomes.format(doDiaADia.map((c) => c.nome))}.`
                : `Em ${plural(doDiaADia.length, 'conta', 'contas')}.`}
            {investido > 0 && (
              <>
                {' '}
                Fora <Valor centavos={investido} oculto={oculto} /> em investimentos.
              </>
            )}
          </p>
        </div>

        <div className={`${estilos.parte} ${estilos.mes}`}>
          <h2 className={estilos.rotulo}>Em {nomeDoMes}, até hoje</h2>
          <dl className={estilos.figuras}>
            <div>
              <dt>Recebido</dt>
              <dd>
                <Valor centavos={p.recebido} oculto={oculto} proporcional />
              </dd>
            </div>
            <div>
              <dt>Gasto</dt>
              <dd>
                <Valor centavos={p.gasto} oculto={oculto} proporcional />
              </dd>
            </div>
          </dl>
          {comparacao !== null && (
            // Seta e texto dizem o sentido; a cor só reforça.
            <p className={`${estilos.nota} ${estilos.comparacao} ${sentido > 0 ? estilos.subiu : sentido < 0 ? estilos.desceu : ''}`}>
              {sentido > 0 && <ArrowUp aria-hidden />}
              {sentido < 0 && <ArrowDown aria-hidden />}
              {sentido === 0
                ? `Gasto igual ao de 1º a ${ateOMesmoDia}`
                : `Gasto ${formatarPercentual(Math.abs(comparacao))} ${sentido > 0 ? 'maior' : 'menor'} que o de 1º a ${ateOMesmoDia}`}
            </p>
          )}
        </div>

        {!semConta && (
          <div className={`${estilos.parte} ${estilos.ate}`}>
            <h2 className={estilos.rotulo}>Até {ateOFim}</h2>
            <dl className={estilos.conta}>
              <div>
                <dt>
                  Ainda a pagar
                  {oQueSai.length > 0 && (
                    <span className={estilos.detalhe}>
                      {listaDeNomes.format(oQueSai)}
                      {emAtraso > 0 && `, ${emAtraso} em atraso`}
                    </span>
                  )}
                </dt>
                <dd>
                  <Valor centavos={-sai} oculto={oculto} />
                </dd>
              </div>
              <div className={entra === 0 ? estilos.zerado : undefined}>
                <dt>Ainda a receber</dt>
                <dd>
                  <Valor centavos={entra} sinal="sempre" oculto={oculto} />
                </dd>
              </div>
              {aindaNaoConta < 0 && (
                <div>
                  {/* Negativo como as outras linhas que saem da conta: é a parte do que entra que ainda não pode ser gasta. */}
                  <dt>
                    Ainda não conta
                    <span className={estilos.detalhe}>
                      {depoisDe === 'hoje' ? 'sobra do que entra depois de hoje' : `sobra do que entra depois de ${depoisDe}, o dia mais apertado`}
                    </span>
                  </dt>
                  <dd>
                    <Valor centavos={aindaNaoConta} oculto={oculto} />
                  </dd>
                </div>
              )}
              {p.reservado > 0 && (
                <div>
                  <dt>Guardado em metas</dt>
                  <dd>
                    <Valor centavos={-p.reservado} oculto={oculto} />
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}

        <div className={estilos.fecho}>
          <div className={`${estilos.livre} ${livre < 0 ? estilos.negativo : ''}`}>
            <h2 className={estilos.rotuloDoLivre}>
              {livre < 0 && <CircleAlert aria-hidden />}
              Livre para gastar até {ateOFim}
            </h2>
            <p className={estilos.valorDoLivre}>
              <Valor centavos={livre} oculto={oculto} />
            </p>
          </div>
          {livre < 0 && porQueNegativo && <p className={estilos.explicacao}>{porQueNegativo}</p>}
          {semConta ? (
            <p className={estilos.explicacao}>Nada a pagar nem a receber cadastrado até {ateOFim}. Por isso o livre para gastar é o próprio saldo de hoje.</p>
          ) : (
            <details className={estilos.comoECalculado}>
              <summary>
                <ChevronRight aria-hidden />
                Como essa conta é feita
              </summary>
              <p>
                O livre para gastar começa no saldo de hoje, a soma das contas do dia a dia, sem investimentos. Dele sai o que ainda vai ser pago até {ateOFim}: contas fixas,
                parcelas, faturas dos cartões e o que está em atraso. Entra o que ainda vai ser recebido no mesmo período. O que está guardado em metas também sai, porque esse dinheiro já tem destino.
              </p>
              <p>
                O que ainda vai entrar só conta no dia em que entra. Por isso o livre usa o menor saldo previsto até {ateOFim}, o do dia mais apertado. O que sobra do
                que entra depois desse dia fica de fora. O gasto do mês conta as compras no cartão pela data da compra, mesmo antes de a fatura ser paga.
              </p>
            </details>
          )}
        </div>
      </div>
    </Secao>
  );
}

/** O primeiro dia: o que falta cadastrar para o livre para gastar contar com renda e contas. Some quando está feito. */
function ProximosPassos({ p }: { p: Painel }) {
  const { renda, contas } = p.primeirosPassos;
  if (renda && contas) return null;
  return (
    <Secao titulo="Próximos passos" rotuloId="proximos-passos" className={estilos.passos}>
      <ul className={estilos.listaDePassos}>
        {!renda && (
          <li>
            <div>
              <h3>Cadastre o que você recebe todo mês</h3>
              <p>Salário, aposentadoria ou outra renda, com o dia em que cai. O livre para gastar passa a contar com ela.</p>
            </div>
            <LinkDeBotao href="/contas-fixas/nova?tipo=receita" variante="secundario" pequeno>
              Cadastrar renda
            </LinkDeBotao>
          </li>
        )}
        {!contas && (
          <li>
            <div>
              <h3>Cadastre as contas de todo mês</h3>
              <p>Aluguel, energia, internet, com o dia do vencimento. Elas saem do livre para gastar antes de vencer.</p>
            </div>
            <LinkDeBotao href="/contas-fixas/varias" variante="secundario" pequeno>
              Cadastrar contas fixas
            </LinkDeBotao>
          </li>
        )}
      </ul>
      {!p.contas.some((c) => c.cartao) && (
        <p className={estilos.nota}>
          Usa cartão de crédito? <Link href="/cartoes/novo">Cadastre o cartão</Link> e as faturas entram na conta.
        </p>
      )}
    </Secao>
  );
}

/** A barra mede o limite do cartão inteiro, não a fatura: quanto mais cheia, menos sobra para comprar. */
function LimiteUsado({ cartao, oculto }: { cartao: Painel['contas'][number] | undefined; oculto: boolean }) {
  if (!cartao?.cartao) return null;
  const { limite } = cartao.cartao;
  const usado = cartao.limiteUtilizado / Math.max(limite, 1);
  return (
    <div className={estilos.limite}>
      <BarraDeProgresso
        tom="consumo"
        proporcao={usado}
        rotulo={`Limite usado do ${cartao.nome}`}
        texto={oculto ? undefined : `${textoDoValor(cartao.limiteUtilizado)} de ${textoDoValor(limite)}`}
      />
      <small>{formatarPercentual(usado)} do limite usado</small>
    </div>
  );
}
