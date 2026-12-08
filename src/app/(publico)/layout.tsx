import Link from 'next/link';
import { LinkDoRepositorio } from '@/componentes/link-do-repositorio';
import { Marca } from '@/componentes/marca';
import { FeitoPor } from '../autor';
import estilos from './privacidade/leitura.module.css';

export default function LayoutPublico({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className={estilos.topo}>
        <div className={estilos.coluna}>
          <Marca href="/" />
        </div>
      </header>
      <main className={estilos.coluna}>{children}</main>
      {/* O documento termina com uma saída: o outro documento e as telas de acesso. */}
      <footer className={estilos.rodape}>
        <div className={estilos.coluna}>
          <nav aria-label="Outras páginas">
            <Link href="/termos">Termos de uso</Link>
            <Link href="/privacidade">Política de privacidade</Link>
            <Link href="/entrar">Entrar</Link>
            <Link href="/criar-conta">Criar conta</Link>
          </nav>
          <p>
            <FeitoPor />
            <LinkDoRepositorio />
          </p>
        </div>
      </footer>
    </>
  );
}
