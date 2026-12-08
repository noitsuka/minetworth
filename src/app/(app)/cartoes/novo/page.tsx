import type { Metadata } from 'next';
import { CabecalhoDaPagina, LinkDeVolta, Secao } from '@/componentes/basicos';
import { obterContexto } from '@/servidor/sessao';
import { corLivre } from '../../contas/contas-do-usuario';
import estilos from '../../contas/contas.module.css';
import { FormularioDeCartao } from '../formulario-de-cartao';

export const metadata: Metadata = { title: 'Novo cartão' };

export default async function PaginaDeNovoCartao() {
  const { hoje } = await obterContexto();
  return (
    <div className={estilos.estreito}>
      <LinkDeVolta href="/contas">Contas e cartões</LinkDeVolta>
      <CabecalhoDaPagina titulo="Novo cartão" descricao="Limite, melhor dia de compra e vencimento aparecem no app do banco, na área do cartão." />
      <Secao>
        <FormularioDeCartao hoje={hoje} corSugerida={await corLivre()} />
      </Secao>
    </div>
  );
}
