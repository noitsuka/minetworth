import type { Metadata } from 'next';
import { CabecalhoDaPagina, Secao } from '@/componentes/basicos';
import estilos from '../../contas/contas.module.css';
import { VoltarParaContas } from '../../contas/voltar';
import { FormularioDeCartao } from '../formulario-de-cartao';

export const metadata: Metadata = { title: 'Novo cartão' };

export default function PaginaDeNovoCartao() {
  return (
    <div className={estilos.estreito}>
      <VoltarParaContas />
      <CabecalhoDaPagina titulo="Novo cartão" descricao="Limite, melhor dia de compra e vencimento aparecem no app do banco, na área do cartão." />
      <Secao>
        <FormularioDeCartao />
      </Secao>
    </div>
  );
}
