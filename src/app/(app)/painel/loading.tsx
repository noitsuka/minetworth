import { Carregamento, MesReservado } from '@/componentes/transicao/carregamento';
import estilos from './painel.module.css';

// O título do painel é o mês, que só a página sabe: o fallback guarda o lugar dele.
export default function CarregandoPainel() {
  return (
    <Carregamento mensagem="Carregando o painel…">
      <header className={estilos.cabecalho}>
        <MesReservado />
      </header>
    </Carregamento>
  );
}
