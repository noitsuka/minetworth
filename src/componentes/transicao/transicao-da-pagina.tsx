'use client';

import { usePathname } from 'next/navigation';
import { type ReactNode, ViewTransition } from 'react';

// "pela-folha": a folha "Mais" desce por cima da troca, que acontece por baixo sem animar.
const ENTRADA = { 'pela-folha': 'none', default: 'pagina-entra' };
const SAIDA = { 'pela-folha': 'none', default: 'pagina-sai' };
const ATUALIZACAO = { 'mes-anterior': 'mes-anterior', 'mes-seguinte': 'mes-seguinte', 'troca-de-filtro': 'troca-de-filtro', default: 'none' };

/**
 * Troca de página da área logada (as classes estão em base.css). A chave muda com o endereço: a
 * página antiga sai e a nova entra, e a casca fica parada. Mês e filtro mudam só a busca do
 * endereço, então a página se atualiza no lugar, com direção ou em troca cruzada. Atualização sem
 * tipo (salvar, ocultar valores, a página que termina de carregar) não anima: com um diálogo
 * aberto, o conteúdo animado passaria por cima dele.
 */
export function TransicaoDaPagina({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  // O título e as abas do planejamento ficam no layout dele: trocar de aba não os remonta.
  const chave = caminho.startsWith('/planejamento') ? '/planejamento' : caminho;
  return (
    <ViewTransition key={chave} enter={ENTRADA} exit={SAIDA} update={ATUALIZACAO} default="none">
      {children}
    </ViewTransition>
  );
}
