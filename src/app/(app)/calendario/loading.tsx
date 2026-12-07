import { CabecalhoDaPagina } from '@/componentes/basicos';
import { Carregamento, MesReservado } from '@/componentes/transicao/carregamento';

export default function CarregandoCalendario() {
  return (
    <Carregamento mensagem="Carregando o calendário…">
      <CabecalhoDaPagina
        titulo={<MesReservado />}
        descricao="Receitas, despesas, transferências e faturas das contas do dia a dia. Compras no cartão aparecem no vencimento da fatura."
      />
    </Carregamento>
  );
}
