import type { Metadata } from 'next';
import Link from 'next/link';
import { CabecalhoDaPagina, Secao } from '@/componentes/basicos';
import estilos from '../contas.module.css';
import { FormularioDeConta } from '../formulario-de-conta';
import { VoltarParaContas } from '../voltar';

export const metadata: Metadata = { title: 'Nova conta' };

export default function PaginaDeNovaConta() {
  return (
    <div className={estilos.estreito}>
      <VoltarParaContas />
      <CabecalhoDaPagina
        titulo="Nova conta"
        descricao={
          <>
            Conta corrente, poupança, carteira digital, dinheiro ou investimento. Para cartão de crédito, use{' '}
            <Link href="/cartoes/novo">novo cartão</Link>.
          </>
        }
      />
      <Secao>
        <FormularioDeConta />
      </Secao>
    </div>
  );
}
