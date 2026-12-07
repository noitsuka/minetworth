import Link from 'next/link';
import { Marca } from '@/componentes/marca';
import estilos from './autenticacao.module.css';

export default function LayoutDaAutenticacao({ children }: { children: React.ReactNode }) {
  return (
    <main className={estilos.pagina}>
      <Marca href="/" />
      {children}
      <p className={estilos.legal}>
        <Link href="/termos">Termos de uso</Link> · <Link href="/privacidade">Política de privacidade</Link>
      </p>
    </main>
  );
}
