import { CabecalhoDaPagina } from '@/componentes/basicos';
import estilos from './projecao.module.css';

export default function CarregandoProjecao() {
  return (
    <div aria-busy="true">
      <CabecalhoDaPagina titulo="Projeção" descricao="Calculando o saldo previsto…" />
      <p className="so-leitor" role="status">
        Carregando a projeção.
      </p>
      <div className={estilos.esqueleto} aria-hidden>
        <div className={`${estilos.bloco} ${estilos.blocoPrincipal}`} />
        <div className={`${estilos.bloco} ${estilos.blocoSecundario}`} />
      </div>
    </div>
  );
}
