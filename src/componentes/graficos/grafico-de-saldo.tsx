import type { CSSProperties } from 'react';
import { formatarData, separarData } from '@/dominio/datas';
import { TabelaDeValores } from '../lista';
import { Valor, textoDoValor } from '../valor';
import { marcasDoEixo } from './escala';
import estilos from './grafico-de-saldo.module.css';
import { LeituraDoGrafico, type PontoDaLeitura } from './leitura-do-grafico';
import { EixoDeValores, emPorcento, Grade, Legenda, lugarDoDestaque, PLANO_ESTREITO, PLANO_LARGO, semValores } from './plano';
import plano from './plano.module.css';

export interface PontoDoGrafico {
  data: string;
  saldo: number;
  realizado: boolean;
}

const REALIZADO = { nome: 'Realizado', amostra: 'linha', cor: 'var(--marca)' } as const;
const PREVISTO = { nome: 'Previsto', amostra: 'tracejado', cor: 'var(--previsto)' } as const;

type Lugar = { y: number; abaixo: boolean };

/**
 * Onde escrever o saldo do fim do mês: logo acima ou logo abaixo da linha no trecho que fica sob o
 * rótulo, o lado mais perto do último ponto primeiro, desde que perto dele, dentro do plano e fora
 * dos rótulos do destaque que aparecem (que têm a largura do plano no celular). Sem lugar assim, não
 * aparece, e o valor fica na leitura e na tabela. `trecho`: alturas em % a partir do topo de todo ponto
 * cujo degrau passa sob o rótulo, a do último dia por último.
 */
export function lugarDoRotuloFinal(trecho: number[], destaques: { y: number; acima: boolean }[] = []): Lugar | null {
  const yFinal = trecho.at(-1)!;
  // Os degraus são contínuos: no trecho, a linha passa por toda altura entre o topo e a base.
  const topo = Math.min(...trecho);
  const base = Math.max(...trecho);
  const faixa = ({ y, abaixo }: Lugar, altura: number): [number, number] =>
    abaixo ? [y + emPorcento(6), y + emPorcento(6 + altura)] : [y - emPorcento(6 + altura), y - emPorcento(6)];
  // 40 px: num plano mais estreito que ele, o rótulo do destaque quebra em duas linhas.
  const dosDestaques = destaques.map((d) => faixa({ y: d.y, abaixo: !d.acima }, 40));
  const livre = (lugar: Lugar) => {
    // 22 px: a pílula, com o respiro de cima e de baixo.
    const [de, ate] = faixa(lugar, 22);
    return de >= 0 && ate <= 100 && !dosDestaques.some(([a, b]) => de < b && ate > a);
  };
  const lugares = [
    { y: topo, abaixo: false },
    { y: base, abaixo: true },
  ].sort((a, b) => Math.abs(a.y - yFinal) - Math.abs(b.y - yFinal));
  return lugares.find((l) => Math.abs(l.y - yFinal) <= 10 && livre(l)) ?? null;
}

/**
 * Saldo dia a dia em degraus: o saldo muda no fim do dia, então a linha não inventa
 * valores entre um dia e outro. O realizado é contínuo; o previsto, tracejado. O SVG
 * escala sem distorcer o traço (vector-effect) e os rótulos são HTML, para continuarem
 * legíveis em qualquer largura. A leitura dia a dia fica por cima, e a tabela equivalente
 * fica disponível para leitores de tela.
 */
export function GraficoDeSaldo({
  pontos,
  hoje,
  destaque,
  oculto = false,
  rotulo,
  legenda = false,
}: {
  pontos: PontoDoGrafico[];
  hoje?: string;
  /** Ponto marcado no gráfico, como o dia mais apertado. */
  destaque?: { data: string; saldo: number; rotulo: string } | null;
  oculto?: boolean;
  rotulo: string;
  /** Legenda acima do plano, quando há realizado e previsto. */
  legenda?: boolean;
}) {
  if (pontos.length === 0) return null;
  const dias = [...new Set(pontos.map((p) => p.data))];
  const indice = new Map(dias.map((d, i) => [d, i]));
  const valores = pontos.map((p) => p.saldo);
  const { inicio, fim, marcas } = marcasDoEixo(Math.min(...valores), Math.max(...valores));
  const x = (data: string) => (dias.length === 1 ? 50 : ((indice.get(data) ?? 0) / (dias.length - 1)) * 100);
  const y = (valor: number) => ((fim - valor) / (fim - inicio)) * 100;

  const caminho = (lista: PontoDoGrafico[]) =>
    lista.map((p, i) => (i === 0 ? `M${x(p.data)},${y(p.saldo)}` : `H${x(p.data)}V${y(p.saldo)}`)).join('');
  // A área desce da linha até o zero; abaixo dele fica só a faixa negativa, sem duas camadas de cor. Nos
  // degraus, prender cada saldo no zero basta. Um dia só não tem largura.
  const area = (lista: PontoDoGrafico[]) =>
    dias.length > 1 && lista.length > 0 ? `${caminho(lista.map((p) => ({ ...p, saldo: Math.max(p.saldo, 0) })))}V${y(0)}H${x(lista[0]!.data)}Z` : '';

  const realizados = pontos.filter((p) => p.realizado);
  const previstos = pontos.filter((p) => !p.realizado);
  const ligacao = realizados.at(-1);
  const linhaPrevista = ligacao && previstos.length ? [ligacao, ...previstos] : previstos;

  const ultimo = pontos.at(-1)!;
  // O dia 8, 15 ou 22 a menos de três dias do primeiro encostaria nele ("7 8").
  const rotulosDoEixoX = [dias[0]!, ...dias.filter((d, i) => i >= 3 && [8, 15, 22].includes(separarData(d).dia)), ultimo.data];
  const comHoje = hoje !== undefined && indice.has(hoje);
  const comDestaque = destaque && indice.has(destaque.data) ? destaque : null;
  // Um lugar para o celular e outro para o gráfico largo; a container query escolhe.
  const lugarDoRotulo = (largura: number) =>
    comDestaque ? lugarDoDestaque([pontos.map((p) => ({ x: x(p.data), y: y(p.saldo) }))], { x: x(comDestaque.data), y: y(comDestaque.saldo) }, comDestaque.rotulo, largura) : 'nenhum';
  const lugaresDoDestaque = { estreito: lugarDoRotulo(PLANO_ESTREITO), largo: lugarDoRotulo(PLANO_LARGO) };
  const yFinal = y(ultimo.saldo);
  const textoFinal = textoDoValor(ultimo.saldo);
  // Começo do rótulo no plano mais estreito (186 px, na tela de 320): 6,5 px por caractere mais a pílula.
  const inicioDoRotulo = 100 - ((textoFinal.length * 6.5 + 16) / 186) * 100;
  // Rótulo direto só no fim do mês e no dia mais apertado. Se o fim repete o dia ou o valor do destaque, ele fica só
  // nas larguras em que o rótulo do destaque não aparece; nas outras, sai do caminho dele.
  const repete = comDestaque !== null && (comDestaque.data === ultimo.data || comDestaque.saldo === ultimo.saldo);
  const larguras = (['estreito', 'largo'] as const).filter((l) => !repete || lugaresDoDestaque[l] === 'nenhum');
  const rotuloFinal =
    oculto || larguras.length === 0
      ? null
      : lugarDoRotuloFinal(
          // Entra também o ponto anterior ao rótulo: o degrau dele segue reto até o dia seguinte.
          pontos.filter((p) => x(p.data) > inicioDoRotulo - 100 / (dias.length - 1)).map((p) => y(p.saldo)),
          comDestaque
            ? larguras.filter((l) => lugaresDoDestaque[l] !== 'nenhum').map((l) => ({ y: y(comDestaque.saldo), acima: lugaresDoDestaque[l] === 'acima' }))
            : [],
        );

  const porDia = Map.groupBy(pontos, (p) => p.data);
  const leitura: PontoDaLeitura[] = dias.map((d, i) => {
    const doDia = porDia.get(d)!;
    const variacao = i === 0 ? 0 : doDia.at(-1)!.saldo - porDia.get(dias[i - 1]!)!.at(-1)!.saldo;
    return {
      x: x(d),
      titulo: formatarData(d, 'semana'),
      series: doDia.map((p) => ({ ...(p.realizado ? REALIZADO : PREVISTO), valor: p.saldo, y: y(p.saldo) })),
      nota: variacao !== 0 && !oculto ? [`${textoDoValor(variacao, 'BRL', 'sempre')} no dia`] : undefined,
    };
  });

  const resumo = oculto
    ? ''
    : ` ${comHoje ? `Hoje, ${textoDoValor(porDia.get(hoje)!.at(-1)!.saldo)}. ` : ''}${
        comDestaque ? `${comDestaque.rotulo}, ${formatarData(comDestaque.data, 'diaMes')}. ` : ''
      }No dia ${separarData(ultimo.data).dia}, ${textoDoValor(ultimo.saldo)}${ultimo.realizado ? '' : ', previsto'}.`;

  return (
    <figure className={plano.figura}>
      <figcaption className="so-leitor">{`${rotulo}.${resumo}`}</figcaption>
      {legenda && realizados.length > 0 && previstos.length > 0 && <Legenda itens={[REALIZADO, PREVISTO]} />}
      <div className={plano.area} data-marca-no-topo={comHoje || undefined}>
        {!oculto && <EixoDeValores marcas={marcas} y={y} />}
        <div className={plano.plano} aria-hidden>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={plano.svg}>
            <Grade marcas={marcas} y={y} />
            {area(realizados) && <path d={area(realizados)} className={estilos.areaRealizada} />}
            {area(linhaPrevista) && <path d={area(linhaPrevista)} className={estilos.areaPrevista} />}
            {comHoje && <line x1={x(hoje)} x2={x(hoje)} y1="0" y2="100" className={estilos.hoje} vectorEffect="non-scaling-stroke" />}
            {realizados.length > 0 && <path d={caminho(realizados)} className={estilos.realizado} vectorEffect="non-scaling-stroke" />}
            {linhaPrevista.length > 0 && <path d={caminho(linhaPrevista)} className={estilos.previsto} vectorEffect="non-scaling-stroke" />}
          </svg>
          {comHoje && (
            <span
              className={estilos.marcaHoje}
              style={{ '--x': `${x(hoje)}%` } as CSSProperties}
              data-borda={x(hoje) < 6 ? 'inicio' : x(hoje) > 94 ? 'fim' : undefined}
            >
              Hoje
            </span>
          )}
          {dias.length === 1 && <span className={estilos.pontoUnico} style={{ '--x': '50%', '--y': `${yFinal}%` } as CSSProperties} />}
          {rotuloFinal && (
            <span
              className={estilos.rotuloFinal}
              data-so-no={larguras.length === 1 ? larguras[0] : undefined}
              style={{ '--x': `${x(ultimo.data)}%`, '--y': `${rotuloFinal.y}%` } as CSSProperties}
              data-abaixo={rotuloFinal.abaixo || undefined}
              data-centro={dias.length === 1 || undefined}
            >
              {textoFinal}
            </span>
          )}
          {comDestaque && (
            <>
              <span
                className={`${estilos.destaque} ${comDestaque.saldo < 0 ? estilos.negativo : ''}`}
                style={{ '--x': `${x(comDestaque.data)}%`, '--y': `${y(comDestaque.saldo)}%` } as CSSProperties}
              />
              {/* Embaixo do ponto, depois em cima, onde nenhum degrau passe; sem lugar, só o ponto. */}
              <span
                className={estilos.rotuloDoDestaque}
                style={{ '--x': `${x(comDestaque.data)}%`, '--y': `${y(comDestaque.saldo)}%`, '--p': x(comDestaque.data) } as CSSProperties}
                data-estreito={lugaresDoDestaque.estreito}
                data-largo={lugaresDoDestaque.largo}
              >
                {comDestaque.rotulo}
              </span>
            </>
          )}
        </div>
        <LeituraDoGrafico pontos={oculto ? semValores(leitura) : leitura} rotulo={rotulo} forma="linha" inicial={comHoje ? indice.get(hoje) : undefined} oculto={oculto} />
        <div className={plano.eixoDoTempo} aria-hidden>
          {[...new Set(rotulosDoEixoX)].map((d) => (
            <span
              key={d}
              className={plano.marcaDoTempo}
              style={{ '--x': `${x(d)}%` } as CSSProperties}
              data-inicio={(dias.length > 1 && d === dias[0]) || undefined}
              data-fim={(dias.length > 1 && d === ultimo.data) || undefined}
            >
              {separarData(d).dia}
            </span>
          ))}
        </div>
      </div>
      <details className={plano.detalhes}>
        <summary>Ver os valores em tabela</summary>
        <TabelaDeValores
          legenda={rotulo}
          colunas={['Dia', 'Saldo no fim do dia', 'Situação']}
          // Uma linha por mudança, no dia em que o saldo muda, mais o primeiro e o último dia.
          linhas={pontos
            .filter((p, i, lista) => i === 0 || i === lista.length - 1 || p.saldo !== lista[i - 1]!.saldo || p.realizado !== lista[i - 1]!.realizado)
            .map((p) => ({
              chave: `${p.data}-${p.realizado}`,
              titulo: formatarData(p.data),
              valores: [<Valor key="saldo" centavos={p.saldo} oculto={oculto} />, p.realizado ? 'realizado' : 'previsto'],
            }))}
        />
      </details>
    </figure>
  );
}
