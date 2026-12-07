import { CabecalhoDaPagina } from '@/componentes/basicos';
import { Carregamento, LinhaReservada } from '@/componentes/transicao/carregamento';

export default function CarregandoProjecao() {
  return (
    <Carregamento mensagem="Carregando a projeção…">
      <CabecalhoDaPagina titulo="Projeção" descricao={<LinhaReservada linhasNoCelular={2} />} />
    </Carregamento>
  );
}
