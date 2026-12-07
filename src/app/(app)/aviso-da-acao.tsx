'use client';

import { CircleCheck } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import estilos from './aviso-da-acao.module.css';

/**
 * Confirmações depois de um redirecionamento ("Despesa registrada."). A ação manda um
 * código conhecido na URL, nunca texto livre: nada que alguém escreva num link aparece
 * na tela. O parâmetro sai da URL assim que o aviso é lido, para não voltar no recarregar.
 */
export const AVISOS = {
  'despesa-registrada': 'Despesa registrada.',
  'receita-registrada': 'Receita registrada.',
  'transferencia-registrada': 'Transferência registrada.',
  'lancamento-salvo': 'Alterações salvas.',
  'lancamento-excluido': 'Lançamento excluído.',
  'conta-criada': 'Conta criada.',
  'conta-salva': 'Conta atualizada.',
  'cartao-criado': 'Cartão criado.',
  'fatura-paga': 'Pagamento da fatura registrado.',
  'serie-criada': 'Conta fixa criada.',
  'serie-salva': 'Conta fixa atualizada.',
  'importacao-concluida': 'Importação concluída.',
  'importacao-desfeita': 'Importação desfeita.',
  'preferencias-salvas': 'Preferências salvas.',
  'cartao-salvo': 'Cartão atualizado.',
  'conta-arquivada': 'Conta arquivada.',
  'conta-reativada': 'Conta reativada.',
  'conta-excluida': 'Conta excluída.',
  'cartao-arquivado': 'Cartão arquivado.',
  'cartao-reativado': 'Cartão reativado.',
  'cartao-excluido': 'Cartão excluído.',
  'saldo-ajustado': 'Saldo ajustado.',
  'estorno-registrado': 'Estorno registrado.',
  'parcelas-canceladas': 'Parcelas futuras canceladas.',
  'saldo-levado': 'Saldo levado para a próxima fatura.',
  'credito-devolvido': 'Crédito devolvido para a conta.',
  'serie-pausada': 'Conta fixa pausada.',
  'serie-retomada': 'Conta fixa retomada.',
  'serie-encerrada': 'Conta fixa encerrada.',
  'serie-com-data-final': 'Data final definida. A conta fixa termina nessa data.',
  'serie-excluida': 'Conta fixa excluída.',
  'divida-criada': 'Dívida cadastrada.',
  'divida-salva': 'Dívida atualizada.',
  'divida-quitada': 'Dívida quitada.',
  'divida-excluida': 'Dívida excluída.',
  'meta-criada': 'Meta criada.',
  'meta-salva': 'Meta atualizada.',
  'meta-excluida': 'Meta excluída.',
  'aporte-registrado': 'Movimento da meta registrado.',
  'orcamento-salvo': 'Orçamento salvo.',
  'orcamento-excluido': 'Orçamento excluído.',
  'categoria-criada': 'Categoria criada.',
  'categoria-salva': 'Categoria atualizada.',
  'categoria-excluida': 'Categoria excluída.',
  'perfil-salvo': 'Perfil atualizado.',
  'senha-alterada': 'Senha alterada.',
  'sessao-encerrada': 'Sessão encerrada.',
  'sessoes-encerradas': 'Outras sessões encerradas.',
  'dois-fatores-ativado': 'Verificação em duas etapas ativada.',
  'dois-fatores-desativado': 'Verificação em duas etapas desativada.',
} as const;

export type CodigoDeAviso = keyof typeof AVISOS;

const TEMPO_NA_TELA = 4000;

function Conteudo() {
  const codigo = useSearchParams().get('aviso');
  const [aviso, setAviso] = useState<{ codigo: string | null; mensagem: string | null; vez: number; visivel: boolean }>({
    codigo: null,
    mensagem: null,
    vez: 0,
    visivel: false,
  });
  const ref = useRef<HTMLParagraphElement>(null);

  // Estado ajustado durante a renderização, como recomenda o React para reagir a uma
  // mudança de entrada: a mensagem continua na tela depois que o parâmetro sai da URL.
  if (codigo !== aviso.codigo) {
    const nova = codigo && Object.hasOwn(AVISOS, codigo) ? AVISOS[codigo as CodigoDeAviso] : null;
    setAviso(nova ? { codigo, mensagem: nova, vez: aviso.vez + 1, visivel: true } : { ...aviso, codigo });
  }

  // replaceState nativo atualiza useSearchParams sem pedir a página de novo ao servidor.
  useEffect(() => {
    if (!codigo) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('aviso');
    window.history.replaceState(null, '', url);
  }, [codigo]);

  // O tempo para enquanto o ponteiro está sobre o aviso, enquanto ele tem o foco (um toque no
  // aviso o segura no celular) e enquanto a aba está oculta; depois continua de onde parou.
  useEffect(() => {
    const elemento = ref.current;
    if (!aviso.visivel || !elemento) return;
    const pausas = { ponteiro: false, foco: false, aba: document.hidden };
    let restante = TEMPO_NA_TELA;
    let inicio = 0;
    let tempo: number | undefined;
    const atualizar = () => {
      const pausado = pausas.ponteiro || pausas.foco || pausas.aba;
      if (pausado && tempo !== undefined) {
        window.clearTimeout(tempo);
        tempo = undefined;
        restante -= performance.now() - inicio;
      } else if (!pausado && tempo === undefined) {
        inicio = performance.now();
        tempo = window.setTimeout(() => setAviso((atual) => ({ ...atual, visivel: false })), restante);
      }
    };
    const quando = (motivo: keyof typeof pausas, valor: () => boolean) => () => {
      pausas[motivo] = valor();
      atualizar();
    };
    const ouvintes: [EventTarget, string, () => void][] = [
      [elemento, 'pointerenter', quando('ponteiro', () => true)],
      [elemento, 'pointerleave', quando('ponteiro', () => false)],
      [elemento, 'focusin', quando('foco', () => true)],
      [elemento, 'focusout', quando('foco', () => false)],
      [document, 'visibilitychange', quando('aba', () => document.hidden)],
    ];
    for (const [alvo, evento, ouvinte] of ouvintes) alvo.addEventListener(evento, ouvinte);
    atualizar();
    return () => {
      window.clearTimeout(tempo);
      for (const [alvo, evento, ouvinte] of ouvintes) alvo.removeEventListener(evento, ouvinte);
    };
  }, [aviso.vez, aviso.visivel]);

  // O parágrafo fica montado depois de sumir, para a saída animar; oculto, ele não é lido.
  return (
    <div role="status" aria-live="polite" className={estilos.regiao}>
      {aviso.mensagem && (
        <p ref={ref} className={estilos.aviso} hidden={!aviso.visivel} tabIndex={-1}>
          <CircleCheck aria-hidden />
          {aviso.mensagem}
        </p>
      )}
    </div>
  );
}

export function AvisoDaAcao() {
  return (
    <Suspense>
      <Conteudo />
    </Suspense>
  );
}
