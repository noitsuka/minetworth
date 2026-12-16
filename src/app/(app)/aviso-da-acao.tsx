'use client';

import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { type KeyboardEvent, Suspense, useActionState, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Botao } from '@/componentes/botao';
import estilos from './aviso-da-acao.module.css';
import { alternarEfetivado } from './lancamentos/acoes-rapidas';
import type { EstadoDoFormulario } from './resultado';

/**
 * Confirmações depois de um redirecionamento ("Despesa registrada."). A ação manda um
 * código conhecido na URL, nunca texto livre: nada que alguém escreva num link aparece
 * na tela. O parâmetro sai da URL assim que o aviso é lido, para não voltar no recarregar.
 * Marcar como pago é à parte: o nome vem do cookie que a própria ação grava, e o aviso traz
 * o "Desfazer". Esse aviso não tem prazo (WCAG 2.2.1): fica até a pessoa fechar, apertar Esc,
 * marcar outro item ou ir para outra página.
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
  'contas-fixas-criadas': 'Contas fixas criadas.',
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
  'parcelas-registradas': 'Compra parcelada registrada nas faturas.',
  'fatura-corrigida': 'Valor da fatura corrigido.',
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
  'aporte-registrado': 'Valor registrado na meta.',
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

interface Desfazer {
  id: string;
  nome: string;
  /** Vencimento antes de marcar: desfazer devolve o lançamento para ele. */
  data: string;
  recebido: boolean;
  transferencia: boolean;
}

// O mesmo nome de alternarEfetivado (lancamentos/acoes-rapidas.ts), que grava o cookie.
const COOKIE_DO_DESFAZER = 'aviso-desfazer';

const cookieDoDesfazer = () =>
  document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${COOKIE_DO_DESFAZER}=`))
    ?.slice(COOKIE_DO_DESFAZER.length + 1) ?? null;
// Nada avisa quando o cookie muda: ele é lido de novo a cada desenho (veja Conteudo).
const semAssinatura = () => () => {};
const semCookieNoServidor = () => null;

/** O que alternarEfetivado deixou para desfazer. Com o cookie quebrado, não há Desfazer. */
function lerDesfazer(bruto: string): Desfazer | null {
  try {
    const d: unknown = JSON.parse(decodeURIComponent(bruto));
    if (!d || typeof d !== 'object') return null;
    const { id, nome, data, recebido, transferencia } = d as Record<string, unknown>;
    return typeof id === 'string' && typeof nome === 'string' && typeof data === 'string'
      ? { id, nome, data, recebido: recebido === true, transferencia: transferencia === true }
      : null;
  } catch {
    return null;
  }
}

interface EstadoDoAviso {
  codigo: string | null;
  /** O cookie do Desfazer já mostrado, para não mostrar o mesmo duas vezes. */
  cookie: string | null;
  mensagem: string | null;
  vez: number;
  visivel: boolean;
  desfazer: Desfazer | null;
  /** A página em que o aviso apareceu: em outra, ele fecha. */
  caminho: string | null;
  /** O motivo quando o Desfazer é recusado; o botão continua para tentar de novo. */
  erro?: string;
}

// Aspas: o nome pode ter dois-pontos, como as parcelas de dívida ("Banco: Empréstimo").
const marcado = (d: Desfazer) =>
  `${d.transferencia ? 'Transferência marcada como feita' : d.recebido ? 'Marcado como recebido' : 'Marcado como pago'}: “${d.nome}”.`;
const desfeito = (d: Desfazer) =>
  d.transferencia ? `Desfeito. A transferência “${d.nome}” continua agendada.` : `Desfeito. “${d.nome}” continua ${d.recebido ? 'a receber' : 'a pagar'}.`;
const seletorDoItem = (id: string) => `form:has(input[name="id"][value="${CSS.escape(id)}"]):has(input[name="efetivado"][value="sim"]) [type="submit"]`;
const SELETOR_DE_MARCAR = 'form:has(input[name="efetivado"][value="sim"]) [type="submit"]';
// Sem checkVisibility (Safari antes do 17.4), conta como visível.
const visivel = (el: Element | null | undefined): el is HTMLElement => el instanceof HTMLElement && el.isConnected && (el.checkVisibility?.() ?? true);
const visiveis = (seletor: string) => [...document.querySelectorAll(seletor)].filter(visivel);

function Conteudo() {
  const codigo = useSearchParams().get('aviso');
  const caminho = usePathname();
  // Marcar como pago não navega: a página volta do servidor com a lista nova e desenha este
  // componente de novo, e é aí que o cookie aparece. No servidor e na hidratação ele não é lido.
  const cookie = useSyncExternalStore(semAssinatura, cookieDoDesfazer, semCookieNoServidor);
  const [aviso, setAviso] = useState<EstadoDoAviso>({ codigo: null, cookie: null, mensagem: null, vez: 0, visivel: false, desfazer: null, caminho: null });
  const ref = useRef<HTMLDivElement>(null);
  const botaoDoDesfazer = useRef<HTMLButtonElement>(null);
  // A última entrada foi ponteiro (mouse, toque) ou teclado: o foco só se move para quem usa o teclado.
  const peloPonteiro = useRef(false);
  // Depois de desfazer pelo teclado, o id do item que volta à lista e deve receber o foco.
  const devolverFoco = useRef<string | null>(null);
  // Onde o foco estava antes de ir para o Desfazer, para o Esc devolver.
  const anterior = useRef<HTMLElement | null>(null);
  // De onde se marcou pelo teclado: o botão (painel, Dívidas) ou, num menu (Lançamentos), o botão que abre
  // o menu, e a posição dele entre os visíveis. Se ele sair da lista, o Esc vai para o que ficou no lugar;
  // se não ficou nenhum, para o título da seção ou da página.
  const origem = useRef<{ referencia: HTMLElement; seletor: string; posicao: number; titulo: HTMLElement | null } | null>(null);

  // Estado ajustado durante a renderização, como recomenda o React para reagir a uma
  // mudança de entrada: a mensagem continua na tela depois que o parâmetro sai da URL.
  if (codigo !== aviso.codigo || cookie !== aviso.cookie) {
    const desfazer = cookie && cookie !== aviso.cookie ? lerDesfazer(cookie) : null;
    const nova = codigo && codigo !== aviso.codigo && Object.hasOwn(AVISOS, codigo) ? AVISOS[codigo as CodigoDeAviso] : null;
    const mensagem = desfazer ? marcado(desfazer) : nova;
    setAviso(mensagem ? { codigo, cookie, mensagem, vez: aviso.vez + 1, visivel: true, desfazer, caminho } : { ...aviso, codigo, cookie });
  } else if (aviso.visivel && aviso.caminho !== caminho) {
    // Sem prazo, o Desfazer não pode seguir a pessoa para outra página, onde o item nem aparece.
    setAviso({ ...aviso, visivel: false });
  }

  // replaceState nativo atualiza useSearchParams sem pedir a página de novo ao servidor.
  useEffect(() => {
    if (!codigo) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('aviso');
    window.history.replaceState(null, '', url);
  }, [codigo]);

  // Um cookie, um aviso: apagado depois de lido, ele não volta em outra página nem em outra aba.
  useEffect(() => {
    if (cookie) document.cookie = `${COOKIE_DO_DESFAZER}=; Max-Age=0; Path=/; SameSite=Strict`;
  }, [cookie]);

  useEffect(() => {
    const ponteiro = () => {
      peloPonteiro.current = true;
      origem.current = null;
    };
    const teclado = (e: globalThis.KeyboardEvent) => {
      peloPonteiro.current = false;
      if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLElement && e.target.matches(SELETOR_DE_MARCAR)) {
        const menu = e.target.closest('[popover]');
        const referencia = (menu?.id && document.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(menu.id)}"]`)) || e.target;
        const seletor = referencia === e.target ? SELETOR_DE_MARCAR : '[popovertarget]';
        const titulo = referencia.closest('section')?.querySelector<HTMLElement>('h2') ?? null;
        origem.current = { referencia, seletor, posicao: visiveis(seletor).indexOf(referencia), titulo };
      }
    };
    document.addEventListener('pointerdown', ponteiro, true);
    document.addEventListener('keydown', teclado, true);
    return () => {
      document.removeEventListener('pointerdown', ponteiro, true);
      document.removeEventListener('keydown', teclado, true);
    };
  }, []);

  // Pelo teclado, o foco vai para o Desfazer, saia o item da lista (painel) ou fique no lugar com outra
  // parcela (Dívidas); o Esc ou o Fechar devolvem o foco ao item, ao menu dele ou, se o item saiu da lista,
  // ao que ficou no lugar. Com o ponteiro, o foco fica onde está, e o aviso espera o Fechar. Quem está
  // digitando num campo não perde o lugar.
  useEffect(() => {
    if (!aviso.visivel || !aviso.desfazer || peloPonteiro.current) return;
    const ativo = document.activeElement;
    if (ativo instanceof HTMLElement && ativo.matches('input, textarea, select, [contenteditable]')) return;
    anterior.current = ativo instanceof HTMLElement && ativo !== document.body ? ativo : null;
    botaoDoDesfazer.current?.focus();
  }, [aviso.vez, aviso.visivel, aviso.desfazer]);

  // Pelo teclado, o foco volta para onde estava, para o item marcado ou, se ele saiu da lista, para o que
  // ficou no lugar. Com o ponteiro, o foco não se move: levar a página até o título seria um salto.
  const fechar = () => {
    if (peloPonteiro.current) {
      setAviso((atual) => ({ ...atual, visivel: false }));
      return;
    }
    const restantes = origem.current ? visiveis(origem.current.seletor) : [];
    const noLugar = origem.current ? restantes[Math.min(origem.current.posicao, restantes.length - 1)] : null;
    const alvo = [anterior.current, origem.current?.referencia, noLugar, origem.current?.titulo, document.querySelector('main h1')].find(visivel);
    if (alvo?.matches('h1, h2')) alvo.tabIndex = -1;
    alvo?.focus();
    anterior.current = null;
    setAviso((atual) => ({ ...atual, visivel: false }));
  };
  // preventDefault: o mesmo Esc fecharia também o menu de onde o item foi marcado (Lançamentos).
  const fecharPeloTeclado = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    fechar();
  };

  // Sem dependências: o item desfeito volta à lista quando a página chega do servidor, num desenho
  // que pode vir antes ou depois do fim da ação. Só enquanto o foco espera no aviso.
  useEffect(() => {
    const id = devolverFoco.current;
    if (!id) return;
    if (document.activeElement !== ref.current) {
      devolverFoco.current = null;
      return;
    }
    const botao = document.querySelector<HTMLElement>(seletorDoItem(id));
    botao?.focus();
    if (botao && document.activeElement === botao) devolverFoco.current = null;
  });

  const [, desfazer, desfazendo] = useActionState(async (anterior: EstadoDoFormulario, dados: FormData) => {
    const resultado = await alternarEfetivado(anterior, dados);
    if (resultado?.ok) {
      // O botão vai sumir com o foco nele. Pelo teclado, o foco espera no aviso, que anuncia a frase
      // nova, e passa ao item quando ele voltar à lista.
      if (!peloPonteiro.current && ref.current?.contains(document.activeElement)) {
        ref.current.focus();
        devolverFoco.current = String(dados.get('id'));
      }
      // Uma vez nova: a confirmação ganha o tempo inteiro, e não o que sobrou do aviso anterior.
      setAviso((atual) => (atual.desfazer ? { ...atual, mensagem: desfeito(atual.desfazer), vez: atual.vez + 1, desfazer: null, erro: undefined } : atual));
    } else {
      setAviso((atual) => ({ ...atual, erro: (resultado && !resultado.ok && resultado.erro) || 'Não foi possível desfazer agora. Tente de novo.' }));
    }
    return resultado;
  }, null);

  // Só o aviso sem Desfazer some sozinho. O tempo para enquanto o ponteiro está sobre ele, enquanto ele
  // tem o foco e enquanto a aba está oculta; depois continua de onde parou.
  useEffect(() => {
    const elemento = ref.current;
    if (!aviso.visivel || aviso.desfazer || !elemento) return;
    // O foco pode ter chegado antes dos ouvintes, como depois de desfazer pelo teclado.
    const pausas = { ponteiro: false, foco: elemento.contains(document.activeElement), aba: document.hidden };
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
  }, [aviso.vez, aviso.visivel, aviso.desfazer]);

  // O aviso fica montado depois de sumir, para a saída animar; oculto, ele não é lido.
  return (
    <div role="status" aria-live="polite" className={estilos.regiao}>
      {aviso.mensagem && (
        <div ref={ref} className={estilos.aviso} hidden={!aviso.visivel} tabIndex={-1} onKeyDown={fecharPeloTeclado}>
          {aviso.erro ? <CircleAlert aria-hidden /> : <CircleCheck aria-hidden />}
          <span>{aviso.erro ?? aviso.mensagem}</span>
          {aviso.desfazer && (
            <form action={desfazer}>
              <input type="hidden" name="id" value={aviso.desfazer.id} />
              <input type="hidden" name="efetivado" value="nao" />
              <input type="hidden" name="data" value={aviso.desfazer.data} />
              <Botao ref={botaoDoDesfazer} type="submit" variante="fantasma" pequeno pendente={desfazendo} rotuloPendente="Desfazendo…" className={estilos.desfazer}>
                Desfazer
              </Botao>
            </form>
          )}
          {aviso.desfazer && (
            <Botao variante="fantasma" pequeno icone aria-label="Fechar aviso" className={estilos.fechar} onClick={fechar}>
              <X aria-hidden />
            </Botao>
          )}
        </div>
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
