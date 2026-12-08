'use client';

import { ArrowRight, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Aviso, Etiqueta, Secao } from '@/componentes/basicos';
import { Botao, LinkDeBotao } from '@/componentes/botao';
import { CampoSelecao, CampoTexto, CampoValor } from '@/componentes/campos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { textoDoValor, Valor } from '@/componentes/valor';
import { formatarDataCurta } from '@/dominio/datas';
import { type EntradaDaProjecao, type Movimento, resumirPorMes } from '@/dominio/projecao';
import { FREQUENCIAS } from '@/dominio/recorrencia';
import {
  type CartaoSimulado,
  efeitoDeCancelar,
  faturasComCompra,
  type RecorrenciaSimulada,
  type ResultadoDaSimulacao,
  simular,
} from '@/dominio/simulacao';
import { GraficoDaProjecao, RotuloDoMes } from './grafico-da-projecao';
import {
  type Campo,
  type DadosDoSimulador,
  emQuando,
  type FaturaDoCartao,
  linkParaRegistrar,
  MAXIMO_DE_PARCELAS,
  type Montagem,
  montarHipotese,
  novoRascunho,
  primeiraDataParaAdiar,
  type Rascunho,
  recebimentosPrevistos,
  resumoDoResultado,
  sugerirNovaData,
  textoDasIncompletas,
  textoDasParcelas,
  type TipoDeHipotese,
  TITULOS,
} from './hipoteses';
import estilos from './simulador.module.css';

const ORDEM: TipoDeHipotese[] = ['gasto', 'receita', 'compra-parcelada', 'cancelar-recorrencia', 'adiar'];

const dia = (data: string, hoje: string) => (data === hoje ? 'hoje' : formatarDataCurta(data, hoje));

/**
 * Troca de valor sem contar: o número novo entra com um fade curto, subindo 4 px, e nenhum valor
 * intermediário aparece. Os algarismos tabulares mantêm a largura.
 */
function Trocando({ chave, children }: { chave: string | number; children: ReactNode }) {
  return (
    <span key={chave} className={estilos.troca}>
      {children}
    </span>
  );
}

function Diferenca({ diferenca, oculto }: { diferenca: number; oculto: boolean }) {
  if (diferenca === 0) return 'Igual à projeção';
  return (
    <>
      <Trocando chave={diferenca}>
        <Valor centavos={Math.abs(diferenca)} oculto={oculto} />
      </Trocando>{' '}
      {diferenca > 0 ? 'a mais' : 'a menos'} que na projeção
    </>
  );
}

/**
 * Simulador "E se…?". Calcula no navegador, com as mesmas funções do domínio que a
 * projeção usa, e não grava nada. Hipótese incompleta fica fora da conta até ser completada.
 */
export function Simulador({
  entrada,
  ate,
  cartoes,
  faturas,
  recorrencias,
  oculto,
  voltar,
}: {
  entrada: EntradaDaProjecao;
  ate: string;
  cartoes: CartaoSimulado[];
  faturas: FaturaDoCartao[];
  recorrencias: RecorrenciaSimulada[];
  oculto: boolean;
  /** Endereço desta tela, para o formulário de lançamento voltar depois de salvar. */
  voltar: string;
}) {
  const dados: DadosDoSimulador = { hoje: entrada.hoje, ate, cartoes, recorrencias, recebimentos: recebimentosPrevistos(entrada.movimentos) };
  const [rascunhos, setRascunhos] = useState<Rascunho[]>([]);
  const [recemAdicionada, setRecemAdicionada] = useState<number | null>(null);
  const [anuncio, setAnuncio] = useState('');
  const tituloDeAdicionar = useRef<HTMLHeadingElement>(null);
  const idDeAdicionar = useId();

  const montagens = rascunhos.map((r) => montarHipotese(r, dados));
  const hipoteses = montagens.flatMap((m) => (m.ok ? [m.hipotese] : []));
  const incompletas = montagens.length - hipoteses.length;
  const resultado = hipoteses.length > 0 ? simular(entrada, hipoteses, ate) : null;
  const resumo = resultado ? resumoDoResultado(resultado, oculto, incompletas) : '';
  const fim = formatarDataCurta(ate, entrada.hoje);
  const semResultado = rascunhos.length === 0 ? 'Adicione uma hipótese para comparar com a projeção.' : 'Complete a hipótese para ver o efeito.';

  useEffect(() => {
    // Espera a pessoa parar de digitar, para o leitor de tela não anunciar cada tecla.
    const espera = setTimeout(() => setAnuncio(resumo), 800);
    return () => clearTimeout(espera);
  }, [resumo]);

  const indisponivel = (tipo: TipoDeHipotese): string | null => {
    if (tipo === 'compra-parcelada' && cartoes.length === 0) return 'Para simular uma compra parcelada, cadastre um cartão.';
    if (tipo === 'cancelar-recorrencia' && recorrencias.length === 0) return 'Não há contas fixas ativas para cancelar.';
    if (tipo === 'adiar' && dados.recebimentos.length === 0) return `Para simular um recebimento atrasado, é preciso ter um recebimento previsto até ${fim}.`;
    return null;
  };
  const faltas = ORDEM.map(indisponivel).filter((f) => f !== null);

  function adicionar(tipo: TipoDeHipotese) {
    const chave = Math.max(0, ...rascunhos.map((r) => r.chave)) + 1;
    setRascunhos([...rascunhos, novoRascunho(tipo, dados, chave)]);
    setRecemAdicionada(chave);
  }

  function remover(chave: number) {
    setRascunhos(rascunhos.filter((r) => r.chave !== chave));
    tituloDeAdicionar.current?.focus();
  }

  return (
    <Secao
      titulo="E se…?"
      rotuloId="titulo-do-simulador"
      descricao={`Teste hipóteses sobre a projeção até ${fim}. Nada aqui é salvo.`}
      acao={<Etiqueta tom="previsto">Simulação</Etiqueta>}
    >
      <div className={estilos.colunas}>
        <div>
          <h3 id={idDeAdicionar} ref={tituloDeAdicionar} tabIndex={-1} className={estilos.subtitulo}>
            Adicionar hipótese
          </h3>
          {/* Sem "+": "Cancelar conta fixa" e "Atrasar recebimento" também são hipóteses, e o título já diz que é para adicionar. */}
          <div role="group" aria-labelledby={idDeAdicionar} className={estilos.adicionar}>
            {ORDEM.filter((tipo) => !indisponivel(tipo)).map((tipo) => (
              <button key={tipo} type="button" onClick={() => adicionar(tipo)}>
                {TITULOS[tipo]}
              </button>
            ))}
          </div>
          {faltas.length > 0 && (
            <ul className={estilos.faltas}>
              {faltas.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
          {rascunhos.length > 0 && (
            <>
              {/* Abaixo de 900 px o resultado fica depois de todas as hipóteses; este resumo acompanha a rolagem. */}
              <div className={estilos.resumoFixo}>
                {resultado ? (
                  <p>
                    Saldo em {fim}:{' '}
                    <strong className={resultado.cenario.saldoFinal < 0 ? estilos.negativo : undefined}>
                      <Trocando chave={resultado.cenario.saldoFinal}>
                        <Valor centavos={resultado.cenario.saldoFinal} oculto={oculto} />
                      </Trocando>
                    </strong>{' '}
                    · <Diferenca diferenca={resultado.diferenca} oculto={oculto} />
                  </p>
                ) : (
                  <p>{semResultado}</p>
                )}
                {resultado && incompletas > 0 && <Etiqueta tom="atencao">{textoDasIncompletas(incompletas)}</Etiqueta>}
              </div>
              <ol className={estilos.lista} aria-label="Hipóteses da simulação">
                {rascunhos.map((r, i) => (
                  <li key={r.chave}>
                    <FormularioDaHipotese
                      r={r}
                      posicao={i + 1}
                      montagem={montagens[i]!}
                      dados={dados}
                      faturas={faturas}
                      oculto={oculto}
                      focar={r.chave === recemAdicionada}
                      voltar={voltar}
                      aoMudar={(novo) => setRascunhos((lista) => lista.map((x) => (x.chave === novo.chave ? novo : x)))}
                      aoRemover={() => remover(r.chave)}
                    />
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>

        <div>
          <h3 className={estilos.subtitulo}>Resultado da simulação</h3>
          {resultado ? (
            <>
              {incompletas > 0 && (
                <p className={estilos.incompletas}>
                  <Etiqueta tom="atencao">{textoDasIncompletas(incompletas)}</Etiqueta>
                </p>
              )}
              <Resultado resultado={resultado} oculto={oculto} />
            </>
          ) : (
            <p className={estilos.semResultado}>{semResultado}</p>
          )}
          <p className="so-leitor" aria-live="polite">
            {anuncio}
          </p>
        </div>
      </div>
    </Secao>
  );
}

function rotuloDaSerie(s: RecorrenciaSimulada, oculto: boolean): string {
  return `${s.descricao} · ${oculto ? '' : `${textoDoValor(s.valor)} `}${FREQUENCIAS[s.frequencia].rotulo.toLowerCase()}`;
}

function rotuloDoRecebimento(m: Movimento, hoje: string, oculto: boolean): string {
  const quando = m.data < hoje ? `em atraso desde ${formatarDataCurta(m.data, hoje)}` : dia(m.data, hoje);
  return `${m.descricao} · ${quando}${oculto ? '' : ` · ${textoDoValor(m.valor)}`}`;
}

export function FormularioDaHipotese({
  r,
  posicao,
  montagem,
  dados,
  faturas,
  oculto,
  focar,
  voltar,
  aoMudar,
  aoRemover,
}: {
  r: Rascunho;
  posicao: number;
  montagem: Montagem;
  dados: DadosDoSimulador;
  faturas: FaturaDoCartao[];
  oculto: boolean;
  focar: boolean;
  voltar: string;
  aoMudar: (novo: Rascunho) => void;
  aoRemover: () => void;
}) {
  const idDoTitulo = useId();
  const idDasParcelas = useId();
  const { hoje, ate } = dados;
  const h = montagem.ok ? montagem.hipotese : null;
  const erro = (campo: Campo) => (!montagem.ok && montagem.campo === campo ? montagem.mensagem : undefined);
  const link = h && linkParaRegistrar(r, h, voltar);

  const campoValor = (rotulo: string, atual: Extract<Rascunho, { valor: number | null }>) => (
    <CampoValor
      rotulo={rotulo}
      name={`valor-${atual.chave}`}
      valorInicial={atual.valor}
      erro={atual.valor === null ? undefined : erro('valor')}
      ajuda={atual.valor === null ? 'Informe o valor para simular.' : undefined}
      autoFocus={focar}
      aoMudar={(valor) => aoMudar({ ...atual, valor })}
    />
  );
  const campoDescricao = (atual: Extract<Rascunho, { descricao: string }>) => (
    <CampoTexto
      rotulo="Descrição"
      opcional
      value={atual.descricao}
      maxLength={120}
      placeholder="Ex.: celular novo"
      ajuda="Vai junto se você registrar de verdade."
      onChange={(e) => aoMudar({ ...atual, descricao: e.target.value })}
    />
  );

  let campos: ReactNode;
  let detalhe: ReactNode = null;
  switch (r.tipo) {
    case 'gasto':
    case 'receita':
      campos = (
        <>
          {campoValor('Valor', r)}
          <CampoTexto rotulo="Data" type="date" value={r.data} min={hoje} max={ate} erro={erro('data')} onChange={(e) => aoMudar({ ...r, data: e.target.value })} />
          {r.tipo === 'gasto' && <div className={estilos.inteiro}>{campoDescricao(r)}</div>}
        </>
      );
      break;

    case 'compra-parcelada':
      campos = (
        <>
          {campoValor('Valor total', r)}
          <CampoSelecao rotulo="Cartão" value={r.cartaoId} erro={erro('cartaoId')} onChange={(e) => aoMudar({ ...r, cartaoId: e.target.value })}>
            {dados.cartoes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </CampoSelecao>
          <CampoTexto
            rotulo="Data da compra"
            type="date"
            value={r.data}
            min={hoje}
            max={ate}
            erro={erro('data')}
            onChange={(e) => aoMudar({ ...r, data: e.target.value })}
          />
          <div className={`${estilosDosCampos.campo} ${estilos.inteiro}`}>
            <div className={estilos.rotuloDaFaixa}>
              <label htmlFor={idDasParcelas} className={estilosDosCampos.rotulo}>
                Parcelas
              </label>
              <span className={estilos.valorDaFaixa} aria-hidden>
                {r.parcelas}x
              </span>
            </div>
            <input
              id={idDasParcelas}
              type="range"
              className={estilos.faixa}
              min={1}
              max={MAXIMO_DE_PARCELAS}
              step={1}
              value={r.parcelas}
              aria-valuetext={`${r.parcelas} ${r.parcelas === 1 ? 'parcela' : 'parcelas'}`}
              aria-describedby={h && !oculto ? `${idDasParcelas}-texto` : undefined}
              onChange={(e) => aoMudar({ ...r, parcelas: Number(e.target.value) })}
            />
            {h?.tipo === 'compra-parcelada' && !oculto && (
              <p id={`${idDasParcelas}-texto`} className={estilos.detalheDaFaixa}>
                {textoDasParcelas(h.valor, h.parcelas)} no {h.cartao.nome}
              </p>
            )}
          </div>
          <div className={estilos.inteiro}>{campoDescricao(r)}</div>
        </>
      );
      if (h?.tipo === 'compra-parcelada') {
        const linhas = faturasComCompra(
          faturas.filter((f) => f.cartaoId === h.cartao.id),
          h,
        );
        const noPeriodo = linhas.filter((f) => f.vencimento <= ate).length;
        detalhe = (
          <>
            <table className={estilos.faturas}>
              <caption>Próximas faturas do {h.cartao.nome}</caption>
              <thead>
                <tr>
                  <th scope="col">Vencimento</th>
                  <th scope="col">Sem a compra</th>
                  <th scope="col">Com a compra</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((f) => (
                  <tr key={f.fatura}>
                    <th scope="row">
                      <time dateTime={f.vencimento}>{formatarDataCurta(f.vencimento, hoje)}</time>
                    </th>
                    <td>
                      <Valor centavos={f.antes} oculto={oculto} />
                    </td>
                    <td>
                      <Valor centavos={f.depois} oculto={oculto} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={estilos.efeito}>
              No período da projeção, até {formatarDataCurta(ate, hoje)}: {noPeriodo} de {linhas.length} {linhas.length === 1 ? 'parcela' : 'parcelas'}.
            </p>
          </>
        );
      }
      break;

    case 'cancelar-recorrencia': {
      const serie = dados.recorrencias.find((s) => s.id === r.recorrenciaId);
      campos = (
        <>
          <div className={estilos.inteiro}>
            <CampoSelecao rotulo="Conta fixa" value={r.recorrenciaId} erro={erro('recorrenciaId')} autoFocus={focar} onChange={(e) => aoMudar({ ...r, recorrenciaId: e.target.value })}>
              {(['despesa', 'receita'] as const).map((tipo) => {
                const doTipo = dados.recorrencias.filter((s) => s.tipo === tipo);
                return (
                  doTipo.length > 0 && (
                    <optgroup key={tipo} label={tipo === 'despesa' ? 'Despesas' : 'Receitas'}>
                      {doTipo.map((s) => (
                        <option key={s.id} value={s.id}>
                          {rotuloDaSerie(s, oculto)}
                        </option>
                      ))}
                    </optgroup>
                  )
                );
              })}
            </CampoSelecao>
          </div>
          <CampoTexto
            rotulo="Cancelar a partir de"
            type="date"
            value={r.aPartirDe}
            min={hoje}
            max={ate}
            erro={erro('aPartirDe')}
            onChange={(e) => aoMudar({ ...r, aPartirDe: e.target.value })}
          />
        </>
      );
      if (serie && h?.tipo === 'cancelar-recorrencia') {
        detalhe = (
          <p className={estilos.efeito}>
            {serie.tipo === 'despesa' ? 'Economia' : 'Deixa de receber'} a partir de {dia(h.aPartirDe, hoje)}:{' '}
            <Valor centavos={efeitoDeCancelar(serie, h.aPartirDe, 6)} oculto={oculto} /> em 6 meses e <Valor centavos={efeitoDeCancelar(serie, h.aPartirDe, 12)} oculto={oculto} /> em 12
            meses.
            {serie.cartao && ` Cobrada no ${serie.cartao.nome}: o efeito aparece nas faturas.`}
          </p>
        );
      }
      break;
    }

    case 'adiar': {
      const movimento = dados.recebimentos.find((m) => m.id === r.movimentoId);
      campos = (
        <>
          <div className={estilos.inteiro}>
            <CampoSelecao
              rotulo="Recebimento"
              value={r.movimentoId}
              erro={erro('movimentoId')}
              autoFocus={focar}
              onChange={(e) => {
                const escolhido = dados.recebimentos.find((m) => m.id === e.target.value);
                aoMudar({ ...r, movimentoId: e.target.value, novaData: escolhido ? sugerirNovaData(escolhido, hoje) : r.novaData });
              }}
            >
              {dados.recebimentos.map((m) => (
                <option key={m.id} value={m.id}>
                  {rotuloDoRecebimento(m, hoje, oculto)}
                </option>
              ))}
            </CampoSelecao>
          </div>
          <CampoTexto
            rotulo="Nova data"
            type="date"
            value={r.novaData}
            min={movimento ? primeiraDataParaAdiar(movimento, hoje) : hoje}
            erro={erro('novaData')}
            ajuda={r.novaData > ate ? `Depois de ${formatarDataCurta(ate, hoje)}, sai do período da projeção.` : undefined}
            onChange={(e) => aoMudar({ ...r, novaData: e.target.value })}
          />
        </>
      );
      break;
    }
  }

  return (
    <div role="group" aria-labelledby={idDoTitulo} className={estilos.hipotese}>
      <div className={estilos.topoDaHipotese}>
        <h4 id={idDoTitulo}>
          <span className="so-leitor">Hipótese {posicao}: </span>
          {TITULOS[r.tipo]}
        </h4>
        <Botao variante="fantasma" onClick={aoRemover} aria-label={`Remover hipótese ${posicao}`}>
          <X aria-hidden />
          Remover
        </Botao>
      </div>
      <div className={estilos.campos}>{campos}</div>
      {detalhe}
      {link && (
        <div className={estilos.registrar}>
          <LinkDeBotao href={link as never} variante="secundario">
            Registrar de verdade
            <ArrowRight aria-hidden />
          </LinkDeBotao>
          <p>Abre o formulário de lançamento já preenchido. A simulação não fica guardada.</p>
        </div>
      )}
    </div>
  );
}

export function Resultado({ resultado: { base, cenario, diferenca }, oculto }: { resultado: ResultadoDaSimulacao; oculto: boolean }) {
  const { hoje } = base;
  const fim = formatarDataCurta(cenario.ate, hoje);
  const mesesDoCenario = resumirPorMes(cenario);
  return (
    <>
      <dl className={estilos.numeros}>
        <div>
          <dt>Saldo em {fim}</dt>
          <dd className={cenario.saldoFinal < 0 ? estilos.negativo : undefined}>
            <Trocando chave={cenario.saldoFinal}>
              <Valor centavos={cenario.saldoFinal} oculto={oculto} />
            </Trocando>
          </dd>
          <dd>
            <Diferenca diferenca={diferenca} oculto={oculto} />
          </dd>
        </div>
        <div>
          <dt>Dia mais apertado</dt>
          <dd className={cenario.menorSaldo.saldo < 0 ? estilos.negativo : undefined}>
            <Trocando chave={cenario.menorSaldo.saldo}>
              <Valor centavos={cenario.menorSaldo.saldo} oculto={oculto} />
            </Trocando>
          </dd>
          <dd>{emQuando(cenario.menorSaldo.data, hoje)}</dd>
          <dd>
            Na projeção: <Valor centavos={base.menorSaldo.saldo} oculto={oculto} /> {emQuando(base.menorSaldo.data, hoje)}
          </dd>
        </div>
      </dl>
      {cenario.primeiroDiaNegativo ? (
        <Aviso tom="alerta" titulo={`Fica negativo pela primeira vez ${emQuando(cenario.primeiroDiaNegativo, hoje)}`}>
          {base.primeiroDiaNegativo ? `Na projeção, pela primeira vez ${emQuando(base.primeiroDiaNegativo, hoje)}.` : 'Na projeção, não fica.'}
        </Aviso>
      ) : (
        <Aviso tom="sucesso" titulo={`Não fica negativo até ${fim}`} />
      )}
      <div className={estilos.grafico}>
        <GraficoDaProjecao
          hoje={hoje}
          ate={base.ate}
          series={[
            { nome: 'Projeção', pontos: base.fimDoDia, estilo: 'previsto' },
            { nome: 'Com as hipóteses', pontos: cenario.fimDoDia, estilo: 'cenario' },
          ]}
          // Com os valores ocultos, o gráfico escreve a nota sem o número.
          destaque={cenario.menorSaldo}
          oculto={oculto}
          descricao="Saldo dia a dia na projeção (linha tracejada) e com as hipóteses (linha contínua). O fim de cada mês está na tabela a seguir."
        />
      </div>
      <details className={estilos.tabela}>
        <summary>Ver o fim de cada mês em tabela</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col">Projeção</th>
              <th scope="col">Com as hipóteses</th>
            </tr>
          </thead>
          <tbody>
            {resumirPorMes(base).map((m, i) => (
              <tr key={m.mes}>
                <th scope="row">
                  <RotuloDoMes mes={m.mes} />
                </th>
                <td>
                  <Valor centavos={m.saldoFinal} oculto={oculto} />
                </td>
                <td>
                  <Valor centavos={mesesDoCenario[i]?.saldoFinal ?? m.saldoFinal} oculto={oculto} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
