import { CabecalhoDaPagina } from '@/componentes/basicos';
import { AcoesReservadas, Carregamento } from '@/componentes/transicao/carregamento';

export default function CarregandoContasFixas() {
  return (
    <Carregamento mensagem="Carregando as contas fixas…">
      <CabecalhoDaPagina
        titulo="Contas fixas"
        descricao="O que se repete, como aluguel, contas da casa, assinaturas e salário, entra sozinho na projeção do saldo."
        acoes={<AcoesReservadas rotulos={['Adicionar várias', 'Nova conta fixa']} />}
      />
    </Carregamento>
  );
}
