import { CabecalhoDaPagina } from '@/componentes/basicos';
import { Carregamento, LinhaReservada } from '@/componentes/transicao/carregamento';

export default function CarregandoRelatorios() {
  return (
    <Carregamento mensagem="Carregando os relatórios…">
      <CabecalhoDaPagina titulo="Relatórios" descricao={<LinhaReservada linhasNoCelular={2} />} />
    </Carregamento>
  );
}
