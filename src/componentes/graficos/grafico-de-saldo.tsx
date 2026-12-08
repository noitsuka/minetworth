import type { CSSProperties } from 'react';
import { diferencaEmDias, formatarData, formatarDataCurta, separarData } from '@/dominio/datas';
import { TabelaDeValores } from '../lista';
import { Valor, textoDoValor } from '../valor';
import { marcasDoEixo, rotulosDoEixo } from './escala';
import { caminhoEmDegraus, escalaDoTempo, marcasDoTempo } from './escala-do-tempo';
import estilos from './grafico-de-saldo.module.css';
import { LeituraDoGrafico, type PontoDaLeitura } from './leitura-do-grafico';
import {
  type Caixa,
  caixaDoPonto,
  caixaDoRotuloDeValor,
  contagemDasSaidas,
  contextoDaQueda,
  type Degraus,
  emPorcento,
  LARGURAS_DO_PLANO,
  lugaresDasNotas,
  maiorQueda,
  medirNota,
  type Nota as GeometriaDaNota,
  type SaidaDoDia,
} from './notas';
import { Grade, type ItemDaLegenda, Legenda, Nota, semValores, ValoresNoPlano } from './plano';
import plano from './plano.module.css';

export interface PontoDoGrafico {
  data: string;
  saldo: number;
  realizado: boolean;
}

const ATE_HOJE = { nome: 'Até hoje', amostra: 'linha', cor: 'var(--marca)' } as const;
const PREVISTO = { nome: 'Previsto', amostra: 'tracejado', cor: 'var(--previsto)' } as const;

/** Abaixo disso a cota do livre para gastar fica só com a linha, e o número fica no cartão. */
const COTA_COM_NOTA = 30;

interface NotaNoPlano {
  geometria: GeometriaDaNota;
  valor?: string;
  contexto?: string;
}

/**
 * Saldo dia a dia em degraus: o saldo muda no fim do dia, então a linha não inventa valores entre um
 * dia e outro. Até hoje em linha contínua, o previsto tracejado. No mês atual, com o livre para gastar,
 * o gráfico mostra de onde vem o número: a faixa do reservado em metas sobre o zero e a cota do topo
 * dela até o dia mais apertado. A maior queda prevista vira nota. O SVG escala sem distorcer o traço
 * (vector-effect) e o texto é HTML; a leitura dia a dia fica por cima, e a tabela é a alternativa completa.
 */
export function GraficoDeSaldo({
  pontos,
  hoje,
  destaque,
  reservado = 0,
  livreParaGastar = null,
  movimentos = [],
  oculto = false,
  rotulo,
  legenda = false,
}: {
  pontos: PontoDoGrafico[];
  hoje?: string;
  /** O dia mais apertado, marcado com um ponto e, sem a régua, com uma nota que diz só o dia (sem lugar no plano, na legenda). `rotulo` entra no resumo para o leitor de tela. */
  destaque?: { data: string; saldo: number; rotulo: string } | null;
  /** Total reservado em metas: a faixa sobre o zero, com o livre para gastar. */
  reservado?: number;
  /** Saldo do dia mais apertado menos o reservado; com ele e o destaque, o gráfico desenha a cota. */
  livreParaGastar?: number | null;
  /** Projecao.passos: o que sai em cada dia, para a nota da maior queda dizer quantas contas e faturas são. */
  movimentos?: (SaidaDoDia & { data: string; valor: number })[];
  oculto?: boolean;
  rotulo: string;
  /** Legenda acima do plano, quando há saldo até hoje e previsto. */
  legenda?: boolean;
}) {
  if (pontos.length === 0) return null;
  const de = pontos[0]!.data;
  const ate = pontos.at(-1)!.data;
  const x = escalaDoTempo(de, ate);
  const meio = 50 / (diferencaEmDias(de, ate) + 1);
  const umDia = de === ate;
  const comHoje = hoje !== undefined && hoje >= de && hoje <= ate;
  const comDestaque = destaque && destaque.data >= de && destaque.data <= ate ? destaque : null;
  const regua = comHoje && comDestaque && livreParaGastar !== null;
  const valores = pontos.map((p) => p.saldo);
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...valores), Math.max(...valores, regua ? reservado : 0), 3);
  const y = (valor: number) => ((fim - valor) / (fim - inicio)) * 100;

  const realizados = pontos.filter((p) => p.realizado);
  const previstos = pontos.filter((p) => !p.realizado);
  // Num mês fechado, "até hoje" diria que o valor é parcial: ali ele é só o saldo.
  const serieRealizada = comHoje ? ATE_HOJE : { ...ATE_HOJE, nome: 'Saldo' };
  const ligacao = realizados.at(-1);
  // O painel manda hoje duas vezes, até agora e previsto para o fim do dia: o saldo até hoje segue até o meio do
  // dia de hoje (agora), e dali o previsto desce para o fim do dia. Sem o previsto de hoje, o degrau fica no dia dele.
  const corte = ligacao && previstos.length > 0 ? (comHoje && previstos[0]!.data === hoje ? x(hoje) + meio : x(previstos[0]!.data)) : null;
  const linhaPrevista = ligacao && previstos.length > 0 ? [{ ...ligacao, data: previstos[0]!.data }, ...previstos] : previstos;
  const xDoPrevisto = (data: string) => (corte !== null && data === previstos[0]!.data ? corte : x(data));
  const linhas: Degraus[] = umDia
    ? []
    : [
        ...(realizados.length > 0 ? [{ pontos: realizados.map((p) => ({ x: x(p.data), y: y(p.saldo) })), fim: corte ?? 100 }] : []),
        ...(linhaPrevista.length > 0 ? [{ pontos: linhaPrevista.map((p) => ({ x: xDoPrevisto(p.data), y: y(p.saldo) })) }] : []),
      ];

  // Notas, na ordem de prioridade: a cota do livre para gastar (sem a régua, o dia mais apertado) e a maior
  // queda prevista. Depois, o rótulo da faixa.
  const xDoDestaque = comDestaque ? x(comDestaque.data) + meio : 0;
  const yDoReservado = y(regua ? reservado : 0);
  const cota = regua ? { de: Math.min(yDoReservado, y(comDestaque.saldo)), ate: Math.max(yDoReservado, y(comDestaque.saldo)) } : null;
  const notas: NotaNoPlano[] = [];
  if (regua && cota && cota.ate - cota.de >= emPorcento(COTA_COM_NOTA)) {
    const falta = livreParaGastar < 0;
    // Sem o sinal ao faltar: "−R$ 2.658,43 faltam" leria como dupla negação; a cor da cota dá o alerta.
    const valor = oculto ? undefined : textoDoValor(Math.abs(livreParaGastar));
    const contexto = falta ? 'faltam para as metas' : 'livre para gastar';
    notas.push({
      // Faltando, a cota fica acima do ponto, onde a linha antes dele costuma passar; embaixo do dia mais
      // apertado a linha nunca passa, então a nota fica presa ao ponto.
      geometria: falta
        ? { x: xDoDestaque, y: y(comDestaque.saldo), lado: xDoDestaque > 40 ? 'esquerda' : 'direita', verticais: ['abaixo', 'centro'], ...medirNota(valor, contexto) }
        : { x: xDoDestaque, y: (cota.de + cota.ate) / 2, lado: xDoDestaque > 40 ? 'esquerda' : 'direita', verticais: ['centro'], ...medirNota(valor, contexto) },
      valor,
      contexto,
    });
  }
  // Sem a régua, a nota diz só qual é o dia: o saldo dele sai da folha do painel (saldo menos o que falta pagar,
  // mais o que entra até ele), e repetir o número no plano só somaria um valor à tela. Ele fica na leitura e na tabela.
  // Em três linhas curtas, do lado com mais espaço: até a linha de hoje, quando ela vem antes do ponto, ou até a borda.
  // Onde não cabe, a mesma nota tenta o outro lado e, no plano largo, a quina do degrau do dia, fora da descida até o
  // ponto e da subida depois dele (no fundo do plano, embaixo não há lugar). Depois, duas linhas mais largas e mais
  // baixas e, por último, só a data. Onde nenhuma cabe, o nome vai para a legenda. Ela vem antes da queda.
  if (!regua && comHoje && comDestaque) {
    const dia = formatarDataCurta(comDestaque.data, hoje);
    const aEsquerda = xDoDestaque - (hoje < comDestaque.data ? x(hoje) + meio : 0);
    const lados = aEsquerda > 100 - xDoDestaque ? (['esquerda', 'direita'] as const) : (['direita', 'esquerda'] as const);
    // Com hoje na véspera, a linha de hoje passa entre a quina da esquerda e o ponto: a nota ali pareceria ser de hoje.
    const naVespera = diferencaEmDias(hoje, comDestaque.data) === 1;
    for (const contexto of [`dia mais\napertado\n${dia}`, `dia mais apertado\n${dia}`, dia]) {
      for (const quina of [0, meio]) {
        for (const lado of lados) {
          if (quina > 0 && lado === 'esquerda' && naVespera) continue;
          const xDaNota = lado === 'esquerda' ? xDoDestaque - quina : xDoDestaque + quina;
          notas.push({ geometria: { x: xDaNota, y: y(comDestaque.saldo), lado, verticais: ['abaixo', 'acima'], grupo: 'apertado', ...medirNota(undefined, contexto) }, contexto });
        }
      }
    }
  }
  const queda = umDia ? null : maiorQueda(linhaPrevista);
  const saidasDaQueda = queda ? movimentos.filter((m) => m.data === queda.data && m.valor < 0) : [];
  if (queda && queda.data !== comDestaque?.data) {
    const valor = oculto ? undefined : textoDoValor(queda.queda);
    const contexto = contextoDaQueda(formatarDataCurta(queda.data, hoje ?? de), saidasDaQueda);
    const xDaQueda = xDoPrevisto(queda.data);
    notas.push({ geometria: { x: xDaQueda, y: y(queda.saldo), lado: xDaQueda > 60 ? 'esquerda' : 'direita', verticais: ['abaixo', 'acima'], ...medirNota(valor, contexto) }, valor, contexto });
  }
  const alturaDaFaixa = y(0) - yDoReservado;
  if (regua && reservado > 0 && alturaDaFaixa >= emPorcento(26)) {
    const contexto = `Guardado em metas${oculto ? '' : ` · ${textoDoValor(reservado)}`}`;
    notas.push({ geometria: { x: 100, y: y(0), lado: 'esquerda', verticais: ['acima'], ...medirNota(undefined, contexto) }, contexto });
  }
  const xDeHoje = comHoje ? x(hoje) + meio : null;
  const obstaculos: Caixa[] = [
    ...(oculto ? [] : rotulosDoEixo(marcas).map((texto, i) => caixaDoRotuloDeValor(y(marcas[i]!), texto))),
    ...(comDestaque ? [caixaDoPonto(xDoDestaque, y(comDestaque.saldo))] : []),
    ...(cota ? [{ x: xDoDestaque, y: cota.de, ate: cota.ate, esquerda: -5, direita: 5, topo: 0, base: 0 }] : []),
  ];
  const lugares = lugaresDasNotas(
    notas.map((n) => n.geometria),
    obstaculos,
    [
      ...linhas,
      // A linha de hoje também: de cima a baixo do plano, como um degrau vertical.
      ...(xDeHoje === null ? [] : [{ pontos: [{ x: xDeHoje, y: 0 }, { x: xDeHoje, y: 100 }], fim: xDeHoje }]),
      // E, com saldo negativo, o zero tracejado, como no gráfico da projeção.
      ...(inicio < 0 ? [{ pontos: [{ x: 0, y: y(0) }] }] : []),
    ],
  );
  // Na faixa de largura em que nenhuma versão da nota do dia mais apertado tem lugar no plano, a legenda diz o que é o círculo.
  const versoes = notas.flatMap((n, i) => (n.geometria.grupo === 'apertado' ? [lugares[i]!] : []));
  const semLugar = LARGURAS_DO_PLANO.map((_, f) => versoes.length > 0 && versoes.every((l) => l[f] === null));
  const itensDaLegenda: ItemDaLegenda[] = [
    ...(legenda && realizados.length > 0 && previstos.length > 0 ? [ATE_HOJE, PREVISTO] : []),
    ...(comDestaque && semLugar.includes(true)
      ? [{ nome: `Dia mais apertado, ${formatarDataCurta(comDestaque.data, hoje ?? de)}`, amostra: 'ponto' as const, cor: comDestaque.saldo < 0 ? 'var(--alerta)' : 'var(--previsto)', faixas: semLugar }]
      : []),
  ];

  const porDia = Map.groupBy(pontos, (p) => p.data);
  const dias = [...porDia.keys()];
  const leitura: PontoDaLeitura[] = dias.map((d, i) => {
    const doDia = porDia.get(d)!;
    const variacao = i === 0 ? 0 : doDia.at(-1)!.saldo - porDia.get(dias[i - 1]!)!.at(-1)!.saldo;
    return {
      x: x(d) + meio,
      titulo: formatarData(d, 'semana'),
      series: doDia.map((p) => ({ ...(p.realizado ? serieRealizada : PREVISTO), valor: p.saldo, y: y(p.saldo) })),
      nota: variacao !== 0 && !oculto ? [`${textoDoValor(variacao, 'BRL', 'sempre')} no dia`] : undefined,
    };
  });

  const ultimo = pontos.at(-1)!;
  // As notas são aria-hidden: o que elas dizem vem aqui. Com os valores ocultos, só as datas e as contas.
  const doDestaque = comDestaque ? `${oculto ? 'Dia mais apertado' : comDestaque.rotulo}, ${formatarData(comDestaque.data, 'diaMes')}. ` : '';
  const daQueda = queda
    ? `Maior queda prevista${oculto ? '' : `, ${textoDoValor(queda.queda)}`} em ${formatarData(queda.data, 'diaMes')}${saidasDaQueda.length > 1 ? `, ${contagemDasSaidas(saidasDaQueda)}` : saidasDaQueda.length === 1 ? `, ${saidasDaQueda[0]!.descricao}` : ''}. `
    : '';
  const resumo = oculto
    ? ` ${doDestaque}${daQueda}`.trimEnd()
    : ` ${comHoje ? `Hoje, ${textoDoValor(porDia.get(hoje)!.at(-1)!.saldo)}. ` : ''}${doDestaque}${
        regua ? `Guardado em metas, ${textoDoValor(reservado)}; livre para gastar, ${textoDoValor(livreParaGastar)}. ` : ''
      }${daQueda}No dia ${separarData(ultimo.data).dia}, ${textoDoValor(ultimo.saldo)}${ultimo.realizado ? '' : ', previsto'}.`;

  return (
    <figure className={plano.figura}>
      <figcaption className="so-leitor">{`${rotulo}.${resumo}`}</figcaption>
      <Legenda itens={itensDaLegenda} />
      <div className={plano.area} data-sem-calha>
        <div className={plano.plano} aria-hidden>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={plano.svg}>
            {regua && reservado > 0 && (
              <>
                <rect x="0" y={yDoReservado} width="100" height={alturaDaFaixa} className={estilos.faixaDoReservado} />
                <line x1="0" x2="100" y1={yDoReservado} y2={yDoReservado} className={estilos.bordaDoReservado} vectorEffect="non-scaling-stroke" />
              </>
            )}
            <Grade marcas={marcas} y={y} />
            {comHoje && <line x1={x(hoje) + meio} x2={x(hoje) + meio} y1="0" y2="100" className={estilos.hoje} vectorEffect="non-scaling-stroke" />}
            {!umDia && realizados.length > 0 && <path d={caminhoEmDegraus(realizados, x, y, corte ?? 100)} className={estilos.realizado} vectorEffect="non-scaling-stroke" />}
            {!umDia && linhaPrevista.length > 0 && <path d={caminhoEmDegraus(linhaPrevista, xDoPrevisto, y)} className={estilos.previsto} vectorEffect="non-scaling-stroke" />}
          </svg>
          {!oculto && <ValoresNoPlano marcas={marcas} y={y} />}
          {umDia && <span className={estilos.pontoUnico} style={{ '--x': '50%', '--y': `${y(ultimo.saldo)}%` } as CSSProperties} />}
          {cota && (
            <span
              className={estilos.cota}
              data-alerta={livreParaGastar! < 0 || undefined}
              style={{ '--x': `${xDoDestaque}%`, '--de': `${cota.de}%`, '--ate': `${cota.ate}%` } as CSSProperties}
            />
          )}
          {comDestaque && (
            <span
              className={`${estilos.destaque} ${comDestaque.saldo < 0 ? estilos.negativo : ''}`}
              style={{ '--x': `${xDoDestaque}%`, '--y': `${y(comDestaque.saldo)}%` } as CSSProperties}
            />
          )}
          {notas.map((n, i) => (
            <Nota key={i} nota={n.geometria} valor={n.valor} contexto={n.contexto} lugares={lugares[i]!} />
          ))}
        </div>
        <LeituraDoGrafico
          pontos={oculto ? semValores(leitura) : leitura}
          rotulo={rotulo}
          forma="linha"
          inicial={comHoje ? dias.indexOf(hoje) : undefined}
          oculto={oculto}
        />
        <div className={plano.eixoDoTempo} aria-hidden>
          {marcasDoTempo(de, ate, comHoje ? hoje : undefined).map((m) => (
            <span
              key={m.rotulo}
              className={plano.marcaDoTempo}
              style={{ '--x': `${m.x}%` } as CSSProperties}
              data-inicio={m.lado === 'inicio' || undefined}
              data-fim={m.lado === 'fim' || undefined}
              data-hoje={m.hoje}
              data-some-no-estreito={m.someNoEstreito}
            >
              {m.rotulo}
            </span>
          ))}
        </div>
      </div>
      <details className={plano.detalhes}>
        <summary>Ver os valores em tabela</summary>
        <TabelaDeValores
          legenda={rotulo}
          // A situação só quando há previsto: num mês fechado, todo saldo é o que aconteceu.
          colunas={['Dia', 'Saldo no fim do dia', ...(previstos.length > 0 ? ['Situação'] : [])]}
          // Uma linha por mudança, no dia em que o saldo muda, mais o primeiro e o último dia.
          linhas={pontos
            .filter((p, i, lista) => i === 0 || i === lista.length - 1 || p.saldo !== lista[i - 1]!.saldo || p.realizado !== lista[i - 1]!.realizado)
            .map((p) => ({
              chave: `${p.data}-${p.realizado}`,
              titulo: formatarData(p.data),
              valores: [<Valor key="saldo" centavos={p.saldo} oculto={oculto} />, ...(previstos.length > 0 ? [p.realizado ? 'até hoje' : 'previsto'] : [])],
            }))}
        />
      </details>
    </figure>
  );
}
