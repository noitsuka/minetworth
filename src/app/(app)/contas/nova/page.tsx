import type { Metadata } from 'next';
import Link from 'next/link';
import { CabecalhoDaPagina, LinkDeVolta, Secao } from '@/componentes/basicos';
import { corLivre } from '../contas-do-usuario';
import estilos from '../contas.module.css';
import { FormularioDeConta } from '../formulario-de-conta';

export const metadata: Metadata = { title: 'Nova conta' };

export default async function PaginaDeNovaConta() {
  return (
    <div className={estilos.estreito}>
      <LinkDeVolta href="/contas">Contas e cartões</LinkDeVolta>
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
        <FormularioDeConta corSugerida={await corLivre()} />
      </Secao>
    </div>
  );
}
