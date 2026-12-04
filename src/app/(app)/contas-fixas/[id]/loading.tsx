import { CarregandoPagina } from '@/componentes/basicos';

// Sem isto, valeria o carregamento da lista, com o título "Contas fixas".
export default function CarregandoContaFixa() {
  return <CarregandoPagina titulo="Conta fixa" mensagem="Carregando a conta fixa…" />;
}
