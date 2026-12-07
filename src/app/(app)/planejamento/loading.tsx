import { Carregamento } from '@/componentes/transicao/carregamento';

// Sem título: o título e as abas ficam no layout.
export default function CarregandoPlanejamento() {
  return <Carregamento mensagem="Carregando o planejamento…" />;
}
