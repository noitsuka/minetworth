import Link from 'next/link';
import { SimboloDaMarca } from '@/componentes/marca';
import estilos from './privacidade/leitura.module.css';

export default function LayoutPublico({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className={estilos.topo}>
        <div className={estilos.coluna}>
          <Link href="/" className={estilos.marca} aria-label="MiNetworth, página inicial">
            <SimboloDaMarca tamanho={24} />
            MiNetworth
          </Link>
        </div>
      </header>
      <main className={estilos.coluna}>{children}</main>
    </>
  );
}
