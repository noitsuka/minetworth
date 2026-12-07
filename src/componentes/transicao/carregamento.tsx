import { Plus } from 'lucide-react';
import { type CSSProperties, type ReactNode, ViewTransition } from 'react';
import { CarregandoPagina } from '@/componentes/basicos';
import { classesDeBotao } from '@/componentes/botao';
import estilos from './transicao.module.css';

/**
 * Fallback dos loading.tsx, com o cabeçalho da página que vai chegar: o título não troca de texto
 * nem de lugar, e os blocos de espera só aparecem depois de --atraso-esqueleto. Ele é opaco, e
 * quando a página chega some por cima dela: o conteúdo aparece num fade, não de uma vez.
 */
export function Carregamento({ mensagem, children }: { mensagem: string; children?: ReactNode }) {
  return (
    <ViewTransition exit="carregamento-sai" default="none">
      <div className={estilos.carregamento}>
        {children}
        <CarregandoPagina mensagem={mensagem} />
      </div>
    </ViewTransition>
  );
}

/** Lugar do NavegadorDeMes que é o título da página, com a mesma altura e a mesma largura, que não depende do mês. */
export function MesReservado() {
  const seta = classesDeBotao({ variante: 'fantasma', icone: true, pequeno: true }, estilos.seta);
  return (
    <div className={estilos.mes} aria-hidden>
      <span className={seta} />
      <span className={estilos.titulo} />
      <span className={seta} />
    </div>
  );
}

/** Lugar de um título que só a página sabe, como o nome da conta. */
export function TituloReservado() {
  return <span className={estilos.titulo} aria-hidden />;
}

/**
 * Lugar de uma descrição que depende dos dados; `linhasNoCelular`, as linhas que ela ocupa abaixo de 640 px;
 * `texto`, um exemplo invisível dela, para as ações quebrarem a linha onde a página as quebra.
 */
export function LinhaReservada({ linhasNoCelular = 1, texto }: { linhasNoCelular?: number; texto?: string }) {
  return (
    <span className={estilos.linha} style={{ '--linhas-no-celular': linhasNoCelular } as CSSProperties} aria-hidden>
      {texto}
    </span>
  );
}

/**
 * Botões invisíveis com os rótulos das ações da página: o título fica onde a página o põe, também quando elas quebram a linha.
 * `pequeno` para o botão que abre um diálogo (Dialogo), que é pequeno.
 */
export function AcoesReservadas({ rotulos, pequeno = false }: { rotulos: string[]; pequeno?: boolean }) {
  return rotulos.map((rotulo) => (
    <span key={rotulo} className={classesDeBotao({ pequeno }, estilos.acao)} aria-hidden>
      <Plus aria-hidden />
      {rotulo}
    </span>
  ));
}
