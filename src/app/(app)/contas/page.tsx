import { ChevronDown, CreditCard, HandCoins, Plus, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BarraDeProgresso, CabecalhoDaPagina, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { Linha, Lista } from '@/componentes/lista';
import { textoDoValor, Valor } from '@/componentes/valor';
import { faturaAtual } from '@/dominio/cartao';
import { ehContaDoDiaADia, ROTULOS_DOS_TIPOS } from '@/dominio/contas';
import { formatarMes, mesDaData } from '@/dominio/datas';
import { faturaParaPagar, listarFaturas, type ResumoDeFatura } from '@/servidor/casos-de-uso/cartoes';
import { type ContaComSaldo, listarContas } from '@/servidor/casos-de-uso/contas';
import { listarDividas } from '@/servidor/casos-de-uso/dividas';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { PagarFatura } from '../cartoes/[id]/pagar-fatura';
import { contasParaPagar, EtiquetaDaFatura, quandoDaFatura } from '../cartoes/fatura';
import { capitalizar, plural } from '../texto';
import estilos from './contas.module.css';

export const metadata: Metadata = { title: 'Contas e cartões' };

export default async function PaginaDeContas() {
  const { hoje, ocultarValores: oculto } = await obterContexto();
  const { contas, faturas, dividas } = await noEscopoDoUsuario(async (escopo) => {
    const contas = await listarContas(escopo, { incluirArquivadas: true });
    // De cada cartão ativo: a fatura fechada que falta pagar, se houver, e a fatura atual.
    const faturas = new Map<string, ResumoDeFatura[]>();
    for (const c of contas) {
      if (!c.cartao || c.arquivada) continue;
      const atual = faturaAtual(c.cartao, escopo.hoje);
      const [aberta] = await listarFaturas(escopo, c.id, { desde: atual, ate: atual });
      const aPagar = await faturaParaPagar(escopo, c.id);
      faturas.set(c.id, [aPagar?.fatura === atual ? null : aPagar, aberta].filter((f) => f != null));
    }
    return { contas, faturas, dividas: (await listarDividas(escopo)).filter((d) => !d.quitadaEm) };
  });

  const ativas = contas.filter((c) => !c.arquivada);
  const doDiaADia = ativas.filter((c) => ehContaDoDiaADia(c.tipo));
  const investimentos = ativas.filter((c) => c.tipo === 'investimento');
  const cartoes = ativas.filter((c) => c.cartao);
  const arquivadas = contas.filter((c) => c.arquivada);
  const soma = (lista: ContaComSaldo[]) => lista.reduce((total, c) => total + c.saldo, 0);
  const totalNasContas = soma(doDiaADia);
  const paraPagar = contasParaPagar(contas);
  // Como em Dívidas: saldo estimado não passa por valor informado pelo credor.
  const estimadas = dividas.filter((d) => d.resumo.origemDoSaldo !== 'informado').length;

  const acoes = (
    <>
      <LinkDeBotao href="/contas/nova">
        <Plus aria-hidden />
        Nova conta
      </LinkDeBotao>
      <LinkDeBotao href="/cartoes/novo" variante="secundario">
        <CreditCard aria-hidden />
        Novo cartão
      </LinkDeBotao>
    </>
  );

  const linhaDaConta = (c: ContaComSaldo) => {
    const tipo = ROTULOS_DOS_TIPOS[c.tipo];
    return (
      <Linha
        key={c.id}
        href={`/${c.cartao ? 'cartoes' : 'contas'}/${c.id}`}
        inicio={<PontoDeCor cor={c.cor} />}
        titulo={c.nome}
        // "Carteira digital / Carteira digital": o tipo só aparece quando diz algo além do nome.
        detalhes={tipo.toLowerCase() === c.nome.toLowerCase() ? undefined : tipo}
        valor={<Valor centavos={c.saldo} oculto={oculto} className={c.saldo < 0 ? estilos.negativo : undefined} />}
      />
    );
  };

  return (
    <>
      <CabecalhoDaPagina titulo="Contas e cartões" acoes={ativas.length > 0 && acoes} />
      <div className={estilos.grade}>
        {ativas.length === 0 ? (
          <Secao className={estilos.largo}>
            <Vazio icone={Wallet} titulo="Nenhuma conta cadastrada" nivel={2} acao={<div className={estilos.acoesDoVazio}>{acoes}</div>}>
              Cadastre a conta onde seu dinheiro fica, com o saldo de hoje, e os cartões de crédito com limite, melhor dia de compra e vencimento.
            </Vazio>
          </Secao>
        ) : (
          <>
            <div className={estilos.coluna}>
              <Secao titulo="Contas do dia a dia" descricao="Saldo de hoje" rotuloId="contas-do-dia-a-dia">
                {doDiaADia.length === 0 ? (
                  <Vazio icone={Wallet} titulo="Nenhuma conta do dia a dia" link={{ href: '/contas/nova', rotulo: 'Nova conta' }}>
                    É de onde sai o dinheiro do mês: conta corrente, poupança, carteira digital ou dinheiro.
                  </Vazio>
                ) : (
                  <>
                    <Lista rotulo="Contas do dia a dia">{doDiaADia.map(linhaDaConta)}</Lista>
                    <p className={estilos.total}>
                      <span>Total nas contas</span>
                      <Valor centavos={totalNasContas} oculto={oculto} className={totalNasContas < 0 ? estilos.negativo : undefined} />
                    </p>
                  </>
                )}
              </Secao>
              {investimentos.length > 0 && (
                <Secao titulo="Investimentos" descricao="Fora do total nas contas" rotuloId="investimentos">
                  <Lista rotulo="Investimentos">{investimentos.map(linhaDaConta)}</Lista>
                  <p className={estilos.total}>
                    <span>Total em investimentos</span>
                    <Valor centavos={soma(investimentos)} oculto={oculto} />
                  </p>
                </Secao>
              )}
              {/* Dívidas moram em Planejamento; aqui fica a porta para quem procura junto das contas. */}
              <Secao titulo="Empréstimos e dívidas" rotuloId="emprestimos-e-dividas">
                {dividas.length === 0 ? (
                  <Vazio icone={HandCoins} titulo="Nenhuma dívida em aberto" link={{ href: '/planejamento/dividas', rotulo: 'Ir para Dívidas' }}>
                    Empréstimo, financiamento, carnê ou dinheiro que você deve a alguém. As parcelas entram nas contas a pagar.
                  </Vazio>
                ) : (
                  <Lista rotulo="Empréstimos e dívidas">
                    <Linha
                      href="/planejamento/dividas"
                      titulo={`${plural(dividas.length, 'dívida', 'dívidas')} em aberto`}
                      detalhes={`${dividas.length === 1 ? 'Saldo devedor' : 'Saldo devedor somado'}${
                        estimadas === 0 ? '' : estimadas === dividas.length ? ' · estimativa' : ' · inclui estimativa'
                      }`}
                      valor={<Valor centavos={dividas.reduce((total, d) => total + d.resumo.saldoDevedor, 0)} oculto={oculto} />}
                    />
                  </Lista>
                )}
              </Secao>
            </div>

            <Secao titulo="Cartões de crédito" descricao="O total a pagar inclui as parcelas futuras" rotuloId="cartoes">
              {cartoes.length === 0 ? (
                <Vazio icone={CreditCard} titulo="Nenhum cartão cadastrado" link={{ href: '/cartoes/novo', rotulo: 'Novo cartão' }}>
                  Com o cartão cadastrado, o app acompanha faturas, parcelas e limite.
                </Vazio>
              ) : (
                <ul className={estilos.cartoes}>
                  {cartoes.map((c) => {
                    const limite = c.cartao?.limite ?? 0;
                    const disponivel = limite - c.limiteUtilizado;
                    const credito = c.limiteUtilizado === 0 && c.saldo > 0;
                    return (
                      <li key={c.id} className={estilos.cartao}>
                        <div className={estilos.topoDoCartao}>
                          <PontoDeCor cor={c.cor} />
                          <h3>
                            <Link href={`/cartoes/${c.id}` as never}>{c.nome}</Link>
                          </h3>
                          {/* O mesmo total do patrimônio nos relatórios: compras feitas, com as parcelas que ainda vão cair. */}
                          <p className={estilos.divida}>
                            <small>{credito ? 'Crédito no cartão' : 'Total a pagar'}</small>
                            <Valor centavos={credito ? c.saldo : c.limiteUtilizado} oculto={oculto} />
                          </p>
                        </div>
                        <BarraDeProgresso
                          tom="consumo"
                          proporcao={limite > 0 ? c.limiteUtilizado / limite : 0}
                          rotulo={`Limite usado do ${c.nome}`}
                          texto={oculto ? undefined : `${textoDoValor(c.limiteUtilizado)} de ${textoDoValor(limite)}`}
                        />
                        <p className={estilos.usoDoLimite}>
                          <span>
                            Limite de <Valor centavos={limite} oculto={oculto} />
                          </span>
                          <span className={disponivel < 0 ? estilos.negativo : undefined}>
                            Disponível <Valor centavos={disponivel} oculto={oculto} />
                          </span>
                        </p>
                        {/* Faturas como linhas do cartão, separadas por fios: sem bloco cinza dentro do bloco do cartão. */}
                        <ul className={estilos.faturasDoCartao} aria-label={`Faturas do ${c.nome}`}>
                          {(faturas.get(c.id) ?? []).map((f) => (
                            <li key={f.fatura} className={estilos.faturaDoCartao}>
                              <p className={estilos.sobreAFatura}>
                                <strong>{capitalizar(formatarMes(mesDaData(f.fatura), 'nomeDoMes'))}</strong>
                                <EtiquetaDaFatura situacao={f.situacao} />
                                <span className={estilos.quando}>{quandoDaFatura(f, hoje)}</span>
                              </p>
                              <Valor centavos={f.saldo} oculto={oculto} className={estilos.saldoDaFatura} />
                              {f.previsto > 0 && (
                                <p className={estilos.previstoNaFatura}>
                                  Inclui <Valor centavos={f.previsto} oculto={oculto} /> de cobranças agendadas
                                </p>
                              )}
                              {(f.situacao === 'fechada' || f.situacao === 'vencida') && f.saldo > 0 && (
                                <div className={estilos.pagar}>
                                  <PagarFatura
                                    cartaoId={c.id}
                                    cartaoNome={c.nome}
                                    fatura={f.fatura}
                                    vencimento={f.vencimento}
                                    saldo={f.saldo}
                                    contas={paraPagar}
                                    hoje={hoje}
                                  />
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Secao>
          </>
        )}

        {arquivadas.length > 0 && (
          <details className={`${estilos.arquivadas} ${estilos.largo}`}>
            <summary>
              Arquivadas ({arquivadas.length})
              <ChevronDown aria-hidden />
            </summary>
            <Lista rotulo="Contas arquivadas">{arquivadas.map(linhaDaConta)}</Lista>
          </details>
        )}
      </div>
    </>
  );
}
