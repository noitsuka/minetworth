import type { CSSProperties } from 'react';
import { marcasDoEixo } from '@/componentes/graficos/escala';
import { LeituraDoGrafico, type PontoDaLeitura } from '@/componentes/graficos/leitura-do-grafico';
import { ALTURAS_DO_PLANO, Chave, cruzam, EixoDeValores, emPorcento, Grade, Legenda, lugarDoDestaque, PLANO_ESTREITO, PLANO_LARGO, type Retangulo, retanguloDoDestaque, semValores } from '@/componentes/graficos/plano';
import plano from '@/componentes/graficos/plano.module.css';
import { textoDoValor } from '@/componentes/valor';
import { adicionarDias, diferencaEmDias, formatarData, formatarMes } from '@/dominio/datas';
import { caminhoEmDegraus, escalaDoTempo, marcasDoTempo, type SaldoNoDia, viradasDeMes } from './escala-do-tempo';
import estilos from './grafico-da-projecao.module.css';

/** Mês abreviado ("Dez 2026") nas tabelas que acompanham o gráfico; o leitor de tela ouve o nome inteiro. */
export function RotuloDoMes({ mes }: { mes: string }) {
  const nome = formatarMes(mes, 'nomeDoMes');
  return (
    <>
      <span aria-hidden>{`${nome.charAt(0).toUpperCase()}${nome.slice(1, 3)} ${mes.slice(0, 4)}`}</span>
      <span className="so-leitor">{formatarMes(mes)}</span>
    </>
  );
}

export interface SerieDoGrafico {
  nome: string;
  /** Projecao.fimDoDia: saldo no fim de cada dia com movimento, começando hoje. */
  pontos: SaldoNoDia[];
  /** previsto: a projeção, tracejada quando divide o plano com outra série. cenario: sólida na cor da marca, o que o simulador compara com ela. */
  estilo: 'previsto' | 'cenario';
}

/** Pontos de fim de mês só até três meses: em seis e doze, a tabela e a leitura cobrem. */
const DIAS_COM_FIM_DO_MES = 100;
const MOVIMENTOS_NA_LEITURA = 3;

/**
 * Saldo dia a dia de hoje até `ate`, em degraus, com uma ou mais séries no mesmo eixo.
 * Segue o gráfico do painel (SVG que escala sem distorcer o traço, rótulos em HTML), mas
 * o tempo anda em meses e cabe a comparação entre a projeção e um cenário. O desenho fica
 * oculto para leitores de tela: `descricao` diz onde está a alternativa em texto, e a
 * leitura dia a dia fica por cima, com os movimentos de cada dia quando vierem.
 */
export function GraficoDaProjecao({
  hoje,
  ate,
  series,
  fimDosMeses = [],
  destaque,
  movimentos = [],
  oculto,
  descricao,
}: {
  hoje: string;
  ate: string;
  series: SerieDoGrafico[];
  /** Saldo no último dia de cada mês, marcado com um ponto. */
  fimDosMeses?: SaldoNoDia[];
  destaque?: (SaldoNoDia & { rotulo: string }) | null;
  /** Projecao.passos: o que entra e sai em cada dia, mostrado na leitura. */
  movimentos?: { data: string; descricao: string; valor: number }[];
  oculto: boolean;
  descricao: string;
}) {
  const valores = series.flatMap((s) => s.pontos.map((p) => p.saldo));
  if (valores.length === 0) return null;
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...valores), Math.max(...valores));
  const x = escalaDoTempo(hoje, ate);
  const y = (saldo: number) => ((fim - saldo) / (fim - inicio)) * 100;
  const posicao = (px: number, py?: number) => ({ '--x': `${px}%`, ...(py !== undefined && { '--y': `${py}%` }) }) as CSSProperties;
  const comparacao = series.length > 1;
  const amostra = (s: SerieDoGrafico) => (s.estilo === 'previsto' && comparacao ? 'tracejado' : 'linha');
  const cor = (s: SerieDoGrafico) => (s.estilo === 'cenario' ? 'var(--marca)' : 'var(--previsto)');
  const totalDeDias = diferencaEmDias(hoje, ate) + 1;
  const meioDoDia = 50 / totalDeDias;
  // Área sob uma linha só: a do previsto sozinho ou, na comparação, a do cenário; duas áreas sobrepostas turvariam as cores.
  const comArea = comparacao ? series.find((s) => s.estilo === 'cenario') : series[0];

  // Saldo de cada série em cada dia: o último ponto até aquele dia.
  const cursores = series.map(() => 0);
  let anterior = series[0]!.pontos[0]!.saldo;
  // Sem Map.groupBy: este gráfico também roda no navegador (simulador), e o alvo do Next inclui Safari 16.4.
  const movimentosDoDia = new Map<string, typeof movimentos>();
  for (const m of movimentos) movimentosDoDia.set(m.data, [...(movimentosDoDia.get(m.data) ?? []), m]);
  const leitura: PontoDaLeitura[] = Array.from({ length: totalDeDias }, (_, i) => {
    const dia = adicionarDias(hoje, i);
    const saldos = series.map((s, k) => {
      while (s.pontos[cursores[k]! + 1] && s.pontos[cursores[k]! + 1]!.data <= dia) cursores[k]!++;
      return s.pontos[cursores[k]!]!.saldo;
    });
    const doDia = movimentosDoDia.get(dia) ?? [];
    const variacao = saldos[0]! - anterior;
    anterior = saldos[0]!;
    const nota =
      doDia.length > 0
        ? [
            ...doDia
              .slice(0, MOVIMENTOS_NA_LEITURA)
              .map((m) => `${oculto ? `${m.valor < 0 ? '−' : '+'}R$ ••••` : textoDoValor(m.valor, 'BRL', 'sempre')} ${m.descricao}`),
            ...(doDia.length > MOVIMENTOS_NA_LEITURA ? [`e mais ${doDia.length - MOVIMENTOS_NA_LEITURA}`] : []),
          ]
        : variacao !== 0 && !oculto
          ? [`${textoDoValor(variacao, 'BRL', 'sempre')} no dia`]
          : undefined;
    return {
      x: x(dia) + meioDoDia,
      titulo: `${dia === hoje ? 'hoje, ' : ''}${formatarData(dia, 'semana')}${dia.slice(0, 4) === hoje.slice(0, 4) ? '' : ` de ${dia.slice(0, 4)}`}`,
      series: series.map((s, k) => ({ nome: s.nome, valor: saldos[k]!, y: y(saldos[k]!), amostra: amostra(s), cor: cor(s) })),
      detalhes: comparacao ? [{ nome: 'Diferença', valor: saldos[1]! - saldos[0]!, sinal: 'sempre' as const }] : undefined,
      nota,
    };
  });

  // Rótulo do dia mais apertado: um lugar no celular e outro no gráfico largo, livres de todas as linhas.
  const alvo = destaque ? { x: x(destaque.data) + meioDoDia, y: y(destaque.saldo) } : null;
  const lugarDoRotulo = (largura: number) =>
    destaque && alvo
      ? lugarDoDestaque(
          series.map((s) => s.pontos.map((p) => ({ x: x(p.data), y: y(p.saldo) }))),
          alvo,
          destaque.rotulo,
          largura,
        )
      : 'nenhum';
  const lugares = { estreito: lugarDoRotulo(PLANO_ESTREITO), largo: lugarDoRotulo(PLANO_LARGO) };

  // Valor no fim de cada linha, com a chave da legenda: a cor não é o único sinal. Se as duas terminam juntas, fica o do cenário.
  const finais = series.map((s) => ({ s, saldo: s.pontos.at(-1)!.saldo }));
  const separados = comparacao && Math.abs(y(finais[0]!.saldo) - y(finais[1]!.saldo)) >= 14;
  const acimaDoOutro = (saldo: number) => finais.every((f) => f.saldo <= saldo);
  // Eles só aparecem no gráfico largo, onde o ponto e o rótulo do dia mais apertado vêm primeiro: o fim que repete o
  // valor dele sai, e cada um fica do lado preferido ou do outro, dentro do plano e fora do que já está posto; sem
  // lugar, sai. Na largura, as contas usam o plano largo mais estreito (400 px), onde tudo toma a maior fração dele.
  // Na altura, valem para as duas do plano: os vãos são em px e os pontos em %, então dois rótulos de lados opostos
  // dos seus pontos que se livram a 180 px podem se cruzar a 220.
  const ocupados = ALTURAS_DO_PLANO.map((altura): Retangulo[] =>
    destaque && alvo
      ? [
          // O ponto tem 10 px; com 1 px do anel, a pílula da própria linha, a 6 px dela, encosta nele sem cobri-lo.
          { esquerda: alvo.x - (6 / PLANO_LARGO) * 100, direita: alvo.x + (6 / PLANO_LARGO) * 100, topo: alvo.y - emPorcento(6, altura), base: alvo.y + emPorcento(6, altura) },
          ...(lugares.largo === 'nenhum' ? [] : [retanguloDoDestaque(alvo, destaque.rotulo, PLANO_LARGO, lugares.largo, altura)]),
        ]
      : [],
  );
  const rotulosFinais = (!comparacao || oculto ? [] : separados ? finais : finais.filter((f) => f.s.estilo === 'cenario')).flatMap(({ s, saldo }) => {
    if (lugares.largo !== 'nenhum' && saldo === destaque?.saldo) return [];
    const preferido = separados ? !acimaDoOutro(saldo) : y(saldo) < 15;
    // Pílula de 22 px a 6 px da linha: chave de 16, vão de 8, valor em negrito e respiro de 8 de cada lado.
    const esquerda = 100 - ((textoDoValor(saldo).length * 7 + 40) / PLANO_LARGO) * 100;
    const pilula = (abaixo: boolean, altura: number): Retangulo => {
      const topo = abaixo ? y(saldo) + emPorcento(6, altura) : y(saldo) - emPorcento(28, altura);
      return { esquerda, direita: 100, topo, base: topo + emPorcento(22, altura) };
    };
    const abaixo = [preferido, !preferido].find((abaixo) =>
      ALTURAS_DO_PLANO.every((altura, i) => {
        const ret = pilula(abaixo, altura);
        return ret.topo >= 0 && ret.base <= 100 && !ocupados[i]!.some((o) => cruzam(o, ret));
      }),
    );
    if (abaixo === undefined) return [];
    ALTURAS_DO_PLANO.forEach((altura, i) => ocupados[i]!.push(pilula(abaixo, altura)));
    return [{ s, saldo, abaixo }];
  });

  const resumo = oculto
    ? ''
    : series
        .map((s) => {
          const menor = s.pontos.reduce((a, b) => (b.saldo < a.saldo ? b : a));
          return ` ${s.nome}: termina em ${textoDoValor(s.pontos.at(-1)!.saldo)}; dia mais apertado, ${textoDoValor(menor.saldo)} em ${formatarData(menor.data, 'diaMes')}.`;
        })
        .join('');

  return (
    <figure className={plano.figura}>
      <figcaption className="so-leitor">{`${descricao}${resumo}`}</figcaption>
      {comparacao && <Legenda itens={series.map((s) => ({ nome: s.nome, amostra: amostra(s), cor: cor(s) }))} />}
      <div className={plano.area}>
        {!oculto && <EixoDeValores marcas={marcas} y={y} />}
        <div className={plano.plano} aria-hidden>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={plano.svg}>
            <Grade marcas={marcas} y={y} />
            {viradasDeMes(hoje, ate).map((d) => (
              <line key={d} x1={x(d)} x2={x(d)} y1="0" y2="100" className={estilos.virada} vectorEffect="non-scaling-stroke" />
            ))}
            {/* Até o zero; abaixo dele fica só a faixa negativa. Nos degraus, prender cada saldo no zero basta. */}
            {comArea && comArea.pontos.length > 0 && (
              <path
                d={`${caminhoEmDegraus(
                  comArea.pontos.map((p) => ({ ...p, saldo: Math.max(p.saldo, 0) })),
                  x,
                  y,
                )}V${y(0)}H${x(comArea.pontos[0]!.data)}Z`}
                className={comArea.estilo === 'cenario' ? estilos.areaDoCenario : estilos.areaPrevista}
              />
            )}
            {series.map((s) => (
              <path
                key={s.nome}
                d={caminhoEmDegraus(s.pontos, x, y)}
                className={`${estilos.linha} ${estilos[s.estilo]}`}
                data-tracejado={amostra(s) === 'tracejado' || undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {totalDeDias <= DIAS_COM_FIM_DO_MES &&
            fimDosMeses.map((p) => (
              <span key={p.data} className={`${estilos.fimDoMes} ${p.saldo < 0 ? estilos.negativo : ''}`} style={posicao(x(adicionarDias(p.data, 1)), y(p.saldo))} />
            ))}
          {rotulosFinais.map(({ s, saldo, abaixo }) => (
            <span key={s.nome} className={estilos.rotuloFinal} style={{ '--y': `${y(saldo)}%` } as CSSProperties} data-abaixo={abaixo || undefined}>
              <Chave amostra={amostra(s)} cor={cor(s)} serie={series.indexOf(s)} />
              {textoDoValor(saldo)}
            </span>
          ))}
          {destaque && (
            <>
              <span className={`${estilos.destaque} ${destaque.saldo < 0 ? estilos.negativo : ''}`} style={posicao(x(destaque.data) + meioDoDia, y(destaque.saldo))} />
              {/* Embaixo do ponto, depois em cima, onde nenhuma linha passe; sem lugar, só o ponto. */}
              <span
                className={estilos.rotuloDoDestaque}
                style={{ ...posicao(x(destaque.data) + meioDoDia, y(destaque.saldo)), '--p': x(destaque.data) + meioDoDia } as CSSProperties}
                data-estreito={lugares.estreito}
                data-largo={lugares.largo}
              >
                {destaque.rotulo}
              </span>
            </>
          )}
        </div>
        <LeituraDoGrafico pontos={oculto ? semValores(leitura) : leitura} rotulo={comparacao ? 'Saldo dia a dia na projeção e com as hipóteses' : 'Saldo previsto dia a dia'} forma="linha" inicial={0} salto={totalDeDias > 62 ? 30 : 7} oculto={oculto} />
        <div className={plano.eixoDoTempo} aria-hidden>
          {marcasDoTempo(hoje, ate).map((m) => (
            <span
              key={m.data}
              className={`${plano.marcaDoTempo} ${m.vizinhoDoHoje ? estilos.vizinhoDoHoje : ''}`}
              data-inicio={m.data === hoje || undefined}
              style={posicao(x(m.data))}
            >
              {m.rotulo}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
