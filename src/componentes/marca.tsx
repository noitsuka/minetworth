import Link from 'next/link';
import estilos from './marca.module.css';

// A peça "Mi": a perna direita do M é a haste do i; a diagonal chega nela a dois terços da altura e acima
// sobra um toco com o pingo. Contornos em milésimos de eme, linha de base em y = 0. Construção na seção
// Marca do DESIGN.md; os arquivos-fonte e o gerador ficam em .dados/visual/icone/final/.
const PECA =
  'M0 0L136 0L136 -434.7L350 0L394 0L588 -199.3L588 0L724 0L724 -570L588 -570L588 -380L399 -185.8L136 -720L0 -720ZM727 -719C727 -758.2 695.2 -790 656 -790C616.8 -790 585 -758.2 585 -719C585 -679.8 616.8 -648 656 -648C695.2 -648 727 -679.8 727 -719Z';
// "Networth" desenhado com as alturas e os cortes da Manrope 800. Contornos que se sobrepõem somam (nonzero).
const NETWORTH =
  'M839 0L975 0L975 -490L1281 0L1429 0L1429 -720L1293 -720L1293 -230L987 -720L839 -720ZM2050.7 -228C2052.2 -241.6 2053 -255.6 2053 -270C2053 -440.4 1943.4 -554 1779 -554C1614.6 -554 1505 -440.4 1505 -270C1505 -99.6 1614.6 14 1779 14C1893.4 14 1981.3 -41.1 2024.2 -132L1891.4 -176C1867.9 -130.7 1827.2 -102 1779 -102C1702.6 -102 1645 -174.2 1645 -270C1645 -365.8 1702.6 -438 1779 -438C1855.4 -438 1913 -365.8 1913 -270C1913 -255.4 1911.7 -241.3 1909.1 -228ZM1575 -228L1983 -228L1983 -332L1575 -332ZM2185 -182C2185 -72.2 2281.8 14 2405 14C2430.3 14 2454.5 10.4 2477 3.6L2477 -140.3C2462.4 -117.2 2435.9 -102 2405 -102C2358 -102 2321 -137.2 2321 -182ZM2185 -182L2321 -182L2321 -690L2185 -690ZM2093 -440L2477 -440L2477 -540L2093 -540ZM2641 0L2741 0L2883 -171.7L3025 0L3125 0L3273 -540L3140.3 -540L3041.8 -180.6L2900 -352L2866 -352L2724.2 -180.6L2625.7 -540L2493 -540ZM3865 -270C3865 -440.4 3752.6 -554 3584 -554C3415.4 -554 3303 -440.4 3303 -270C3303 -99.6 3415.4 14 3584 14C3752.6 14 3865 -99.6 3865 -270ZM3723 -270C3723 -174.2 3663.2 -102 3584 -102C3504.8 -102 3445 -174.2 3445 -270C3445 -365.8 3504.8 -438 3584 -438C3663.2 -438 3723 -365.8 3723 -270ZM3939 0L4075 0L4075 -540L3939 -540ZM4275 -539.3C4249.1 -548.9 4220.9 -554 4191 -554C4044.8 -554 3939 -431.4 3939 -262L4075 -262C4075 -364.1 4123.7 -438 4191 -438C4225.1 -438 4254.4 -419.1 4275 -387.1ZM4401 -182C4401 -72.2 4497.8 14 4621 14C4646.3 14 4670.5 10.4 4693 3.6L4693 -140.3C4678.4 -117.2 4651.9 -102 4621 -102C4574 -102 4537 -137.2 4537 -182ZM4401 -182L4537 -182L4537 -690L4401 -690ZM4309 -440L4693 -440L4693 -540L4309 -540ZM4759 0L4895 0L4895 -720L4759 -720ZM5131 0L5267 0L5267 -256L5131 -256ZM5267 -256C5267 -428.8 5160.3 -554 5013 -554C4865.7 -554 4759 -428.8 4759 -256L4895 -256C4895 -361.6 4944.6 -438 5013 -438C5081.4 -438 5131 -361.6 5131 -256Z';

/**
 * Forma curta da marca: a peça sem ladrilho, na cor da marca, ocupando 40 de 48 na altura, com o meio da
 * maiúscula (360) no meio do quadrado; o pingo, leve, sobra para cima. É só desenho.
 */
export function SimboloDaMarca({ tamanho = 24 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="-110.5 -834 948 948" className={estilos.peca} aria-hidden focusable="false">
      <path d={PECA} />
    </svg>
  );
}

/**
 * O logotipo, igual em todas as telas: a peça na cor da marca e "Networth" na cor do texto, com a
 * maiúscula na altura da Manrope 800 no corpo de 1,375 rem (marca.module.css). Com `href`, é um link com alvo de 44 px;
 * sem ele, só a marca. O logotipo não encolhe: quem usa a marca deixa espaço para ela inteira.
 */
export function Marca({ href, className }: { href?: string; className?: string }) {
  const classes = [estilos.marca, className].filter(Boolean).join(' ');
  const logotipo = (
    <svg viewBox="0 -790 5267 804" className={estilos.logotipo} role="img" aria-label="MiNetworth" focusable="false">
      <path className={estilos.peca} d={PECA} />
      <path d={NETWORTH} />
    </svg>
  );
  return href ? (
    <Link href={href as never} className={classes}>
      {logotipo}
    </Link>
  ) : (
    <p className={classes}>{logotipo}</p>
  );
}
