import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import estilos from './contas.module.css';

export function VoltarParaContas() {
  return (
    <Link href="/contas" className={estilos.voltar}>
      <ChevronLeft aria-hidden />
      Contas e cartões
    </Link>
  );
}
