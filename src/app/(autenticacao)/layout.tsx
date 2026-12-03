import Link from 'next/link';
import { SimboloDaMarca } from '@/componentes/marca';
import estilos from './autenticacao.module.css';

export default function LayoutDaAutenticacao({ children }: { children: React.ReactNode }) {
  return (
    <main className={estilos.pagina}>
      <Link href="/" className={estilos.marca}>
        <SimboloDaMarca tamanho={28} />
        MiNetworth
      </Link>
      {children}
      <p className={estilos.legal}>
        <Link href="/termos">Termos de uso</Link> · <Link href="/privacidade">Política de privacidade</Link>
      </p>
    </main>
  );
}
