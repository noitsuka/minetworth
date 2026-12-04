import { formatarValor, type Moeda } from '@/dominio/dinheiro';
import estilos from './valor.module.css';

interface PropsDoValor {
  centavos: number;
  moeda?: Moeda;
  /** "sempre" mostra + nas entradas; "auto" só mostra − nas saídas. */
  sinal?: 'auto' | 'sempre' | 'nenhum';
  /** Cor de entrada para valores positivos. Saídas ficam na cor do texto, acompanhadas do sinal. */
  colorir?: boolean;
  /** Modo privacidade: o valor some da tela, mas o leitor de tela sabe que há um valor oculto. */
  oculto?: boolean;
  className?: string;
}

const MENOS = '−';

export function textoDoValor(centavos: number, moeda: Moeda = 'BRL', sinal: PropsDoValor['sinal'] = 'auto'): string {
  const absoluto = formatarValor(Math.abs(centavos), moeda);
  if (sinal === 'nenhum' || centavos === 0) return absoluto;
  if (centavos < 0) return `${MENOS}${absoluto}`;
  return sinal === 'sempre' ? `+${absoluto}` : absoluto;
}

export function Valor({ centavos, moeda = 'BRL', sinal = 'auto', colorir = false, oculto = false, className }: PropsDoValor) {
  const classes = [estilos.valor, 'valor', colorir && centavos > 0 && estilos.entrada, className].filter(Boolean).join(' ');
  if (oculto) {
    // O sinal continua: só a cor não pode distinguir entrada de saída.
    const prefixo = sinal === 'nenhum' || centavos === 0 ? '' : centavos < 0 ? MENOS : sinal === 'sempre' ? '+' : '';
    return (
      <span className={classes}>
        <span aria-hidden>{prefixo}R$ ••••</span>
        <span className="so-leitor">{centavos < 0 && sinal !== 'nenhum' ? 'valor negativo oculto' : 'valor oculto'}</span>
      </span>
    );
  }
  return <span className={classes}>{textoDoValor(centavos, moeda, sinal)}</span>;
}
