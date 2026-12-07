import { CabecalhoDaPagina } from '@/componentes/basicos';
import { Carregamento } from '@/componentes/transicao/carregamento';

export default function CarregandoConfiguracoes() {
  return (
    <Carregamento mensagem="Carregando as configurações…">
      <CabecalhoDaPagina titulo="Configurações" />
    </Carregamento>
  );
}
