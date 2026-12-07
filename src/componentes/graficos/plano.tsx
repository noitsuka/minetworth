import type { CSSProperties } from 'react';
import { rotulosDoEixo } from './escala';
import type { PontoDaLeitura } from './leitura-do-grafico';
import estilos from './plano.module.css';

/**
 * Com os valores ocultos, a leitura recebe só o sinal de cada número: a tela mostra "R$ ••••" com o
 * sinal, e o valor não vai para o HTML nem para os dados da página.
 */
export function semValores(pontos: PontoDaLeitura[]): PontoDaLeitura[] {
  const soSinal = <T extends { valor: number }>(v: T): T => ({ ...v, valor: Math.sign(v.valor) });
  return pontos.map((p) => ({ ...p, series: p.series.map(soSinal), detalhes: p.detalhes?.map(soSinal) }));
}

export type Amostra = 'linha' | 'tracejado' | 'bloco';

export type LugarDoDestaque = 'abaixo' | 'acima' | 'nenhum';

/**
 * Larguras do plano em px para o rótulo do dia mais apertado: a mais estreita (tela de 320) e a menor
 * com o gráfico a partir de 480 px, a largura da container query dos dois desenhos (eixo de até 80 px).
 */
export const PLANO_ESTREITO = 186;
export const PLANO_LARGO = 400;

/** Alturas do plano em px (plano.module.css): 180 e, a partir de 900 px de tela, 220, em qualquer largura. */
export const ALTURAS_DO_PLANO = [180, 220] as const;

/**
 * Altura em px convertida em % do plano, por padrão do mais baixo. Contra as linhas, que são desenhadas em %,
 * 180 é o pior caso; entre dois rótulos postos em px de lados opostos dos seus pontos, não: confira nas duas.
 */
export const emPorcento = (px: number, altura = 180) => (px / altura) * 100;

export type Retangulo = { esquerda: number; direita: number; topo: number; base: number };

export const cruzam = (a: Retangulo, b: Retangulo) => a.esquerda < b.direita && b.esquerda < a.direita && a.topo < b.base && b.topo < a.base;

/**
 * Retângulo do rótulo do dia mais apertado em % de um plano de `largura` por `alturaDoPlano` px (y a partir
 * do topo), embaixo ou em cima do `alvo`. O rótulo vai preso em --p = x do ponto: ocupa de x·(1 − r) a
 * x·(1 − r) + 100·r, com r a fração do plano que ele toma.
 */
export function retanguloDoDestaque(alvo: { x: number; y: number }, texto: string, largura: number, lugar: 'abaixo' | 'acima', alturaDoPlano = 180): Retangulo {
  // 7 px por caractere em negrito no tamanho de legenda e 16 de respiro; linhas de 18 px mais 4 de borda.
  const conteudo = texto.length * 7;
  const r = Math.min(1, (conteudo + 16) / largura);
  const altura = emPorcento(4 + 18 * Math.ceil(conteudo / (largura - 16)), alturaDoPlano);
  const topo = lugar === 'abaixo' ? alvo.y + emPorcento(9, alturaDoPlano) : alvo.y - emPorcento(9, alturaDoPlano) - altura;
  return { esquerda: alvo.x * (1 - r), direita: alvo.x * (1 - r) + 100 * r, topo, base: topo + altura };
}

/**
 * Onde escrever o rótulo do dia mais apertado sem cobrir nenhuma linha, num plano de `largura` px e do
 * plano mais baixo (180 px): embaixo do ponto, depois em cima. Sem lugar livre, não aparece, e o valor
 * fica no indicador, na leitura e no resumo. `linhas`: os pontos de cada série em degraus, x e y em %
 * (y a partir do topo), cada um valendo até o x do seguinte e o último até o fim.
 */
export function lugarDoDestaque(linhas: { x: number; y: number }[][], alvo: { x: number; y: number }, texto: string, largura: number): LugarDoDestaque {
  for (const lugar of ['abaixo', 'acima'] as const) {
    const { esquerda, direita, topo, base } = retanguloDoDestaque(alvo, texto, largura, lugar);
    // Os degraus são contínuos: sob o rótulo, a linha passa por toda altura entre a menor e a maior.
    const alturas = [alvo.y, ...linhas.flatMap((linha) => linha.filter((p, i) => p.x <= direita && (linha[i + 1]?.x ?? 100) >= esquerda).map((p) => p.y))];
    if (lugar === 'abaixo' ? base <= 100 && Math.max(...alturas) <= topo : topo >= 0 && Math.min(...alturas) >= base) return lugar;
  }
  return 'nenhum';
}

/**
 * Coluna dos valores à esquerda do plano. O rótulo mais longo fica invisível e no fluxo, para dar
 * a largura da coluna; os outros ficam por cima, na altura de cada marca.
 */
export function EixoDeValores({ marcas, y }: { marcas: number[]; y: (valor: number) => number }) {
  const rotulos = rotulosDoEixo(marcas);
  return (
    <div className={estilos.eixoDeValores} aria-hidden>
      <span className={estilos.medida}>{rotulos.reduce((a, b) => (b.length > a.length ? b : a))}</span>
      {marcas.map((m, i) => (
        <span key={m} style={{ '--y': `${y(m)}%` } as CSSProperties}>
          {rotulos[i]}
        </span>
      ))}
    </div>
  );
}

/**
 * Grade horizontal dentro de um <svg viewBox="0 0 100 100">: linhas finas em cada marca, o zero um
 * pouco mais forte e, com saldo negativo, o zero tracejado em alerta sobre a faixa abaixo dele.
 * `alerta={false}` nas colunas: abaixo do zero ali é estorno maior que o gasto, não dinheiro faltando.
 */
export function Grade({ marcas, y, alerta = true }: { marcas: number[]; y: (valor: number) => number; alerta?: boolean }) {
  const temNegativo = alerta && marcas[0]! < 0;
  return (
    <>
      {temNegativo && <rect x="0" y={y(0)} width="100" height={100 - y(0)} className={estilos.faixaNegativa} />}
      {marcas.map((m) => (
        <line
          key={m}
          x1="0"
          x2="100"
          y1={y(m)}
          y2={y(m)}
          className={m !== 0 ? estilos.grade : temNegativo ? estilos.zero : estilos.base}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </>
  );
}

/** Legenda no formato da marca (traço para linha, bloco para coluna), desenhada com borda para sobreviver às cores forçadas. */
export function Legenda({ itens }: { itens: { nome: string; amostra: Amostra; cor: string }[] }) {
  return (
    <ul className={estilos.legenda} aria-label="Legenda do gráfico">
      {itens.map((item, i) => (
        <li key={`${i}-${item.nome}`}>
          <Chave amostra={item.amostra} cor={item.cor} serie={i} />
          {item.nome}
        </li>
      ))}
    </ul>
  );
}

/** Amostra de uma série. `serie` dá a ordem, que separa os blocos em cores forçadas (cheio, vazado, hachurado, cheio…). */
export function Chave({ amostra, cor, serie }: { amostra: Amostra; cor: string; serie: number }) {
  return <span className={estilos.chave} data-amostra={amostra} data-serie={serie % 3} style={{ '--cor': cor } as CSSProperties} aria-hidden />;
}
