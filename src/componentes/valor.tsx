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
  /**
   * O número principal da tela: algarismos proporcionais (o "1" tabular abre vãos em corpo grande)
   * e o símbolo da moeda menor, em texto secundário. Listas e colunas continuam tabulares.
   */
  destaque?: boolean;
  /** Algarismos proporcionais num número solto, que não forma coluna com outros (o recebido e o gasto do painel). */
  proporcional?: boolean;
  className?: string;
}

const MENOS = '−';

function prefixoDoSinal(centavos: number, sinal: PropsDoValor['sinal']): string {
  if (sinal === 'nenhum' || centavos === 0) return '';
  if (centavos < 0) return MENOS;
  return sinal === 'sempre' ? '+' : '';
}

export function textoDoValor(centavos: number, moeda: Moeda = 'BRL', sinal: PropsDoValor['sinal'] = 'auto'): string {
  return `${prefixoDoSinal(centavos, sinal)}${formatarValor(Math.abs(centavos), moeda)}`;
}

export function Valor({ centavos, moeda = 'BRL', sinal = 'auto', colorir = false, oculto = false, destaque = false, proporcional = false, className }: PropsDoValor) {
  const classes = [estilos.valor, 'valor', (destaque || proporcional) && estilos.proporcional, colorir && centavos > 0 && estilos.entrada, className]
    .filter(Boolean)
    .join(' ');
  // O sinal continua com o valor oculto: só a cor não pode distinguir entrada de saída.
  const prefixo = prefixoDoSinal(centavos, sinal);
  if (destaque) {
    const absoluto = formatarValor(Math.abs(centavos), moeda);
    const inicioDoNumero = absoluto.search(/\d/);
    // O sinal vem antes do símbolo, como em textoDoValor: "−R$ 6.110,28".
    return (
      <span className={classes}>
        {oculto ? (
          <>
            <span aria-hidden>
              {prefixo}
              <span className={estilos.moeda}>{absoluto.slice(0, inicioDoNumero)}</span>••••
            </span>
            <span className="so-leitor">{centavos < 0 && sinal !== 'nenhum' ? 'valor negativo oculto' : 'valor oculto'}</span>
          </>
        ) : (
          <>
            {prefixo}
            <span className={estilos.moeda}>{absoluto.slice(0, inicioDoNumero)}</span>
            {absoluto.slice(inicioDoNumero)}
          </>
        )}
      </span>
    );
  }
  if (oculto) {
    return (
      <span className={classes}>
        <span aria-hidden>{prefixo}R$ ••••</span>
        <span className="so-leitor">{centavos < 0 && sinal !== 'nenhum' ? 'valor negativo oculto' : 'valor oculto'}</span>
      </span>
    );
  }
  return <span className={classes}>{textoDoValor(centavos, moeda, sinal)}</span>;
}
