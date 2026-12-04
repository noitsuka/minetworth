'use client';

import { Ellipsis, X } from 'lucide-react';
import { type CSSProperties, type ReactNode, type Ref, useEffect, useId, useRef, useState } from 'react';
import { Botao, type VarianteDeBotao } from './botao';
import estilos from './dialogo.module.css';

/**
 * Diálogo modal nativo (<dialog> com showModal): foco preso dentro dele, Esc fecha e o
 * conteúdo de trás fica inerte, sem biblioteca. No celular abre como folha inferior.
 */
export function Dialogo({
  rotuloDoBotao,
  varianteDoBotao = 'secundario',
  botaoPequeno = true,
  titulo,
  descricao,
  children,
}: {
  rotuloDoBotao: ReactNode;
  varianteDoBotao?: VarianteDeBotao;
  botaoPequeno?: boolean;
  titulo: string;
  descricao?: ReactNode;
  /** Pode receber a função de fechar, para formulários que fecham ao concluir. */
  children: ReactNode | ((fechar: () => void) => ReactNode);
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idDoDialogo = useId();
  // Cada fechamento (Esc, fundo, X ou Cancelar) remonta o conteúdo: reabrir mostra os valores
  // salvos, não o que foi digitado e descartado.
  const [aberturas, setAberturas] = useState(0);
  // Pelo id, e não pela ref: a função pode ser entregue aos filhos durante a renderização.
  const fechar = () => (document.getElementById(idDoDialogo) as HTMLDialogElement | null)?.close();
  return (
    <>
      <Botao variante={varianteDoBotao} pequeno={botaoPequeno} onClick={() => ref.current?.showModal()} aria-haspopup="dialog">
        {rotuloDoBotao}
      </Botao>
      <dialog
        ref={ref}
        id={idDoDialogo}
        className={estilos.dialogo}
        {...rotulosDoDialogo(idDoDialogo, Boolean(descricao))}
        onMouseDown={marcarInicio}
        onClick={fecharPeloFundo}
        onClose={() => setAberturas((n) => n + 1)}
      >
        <Conteudo key={aberturas} id={idDoDialogo} titulo={titulo} descricao={descricao} fechar={fechar}>
          {typeof children === 'function' ? children(fechar) : children}
        </Conteudo>
      </dialog>
    </>
  );
}

/**
 * Diálogo aberto por um item de menu ou por estado: existe só enquanto está aberto. Fechar
 * (Esc, fundo, X ou um botão que chame `fechar`) dispara aoFechar depois que o diálogo
 * deixa de ser modal, quando já dá para devolver o foco a quem o abriu.
 */
export function Folha({
  titulo,
  descricao,
  aoFechar,
  children,
}: {
  titulo: string;
  descricao?: ReactNode;
  aoFechar: () => void;
  children: (fechar: () => void) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idDoDialogo = useId();
  const fechar = () => (document.getElementById(idDoDialogo) as HTMLDialogElement | null)?.close();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      id={idDoDialogo}
      className={estilos.dialogo}
      {...rotulosDoDialogo(idDoDialogo, Boolean(descricao))}
      onClose={aoFechar}
      onMouseDown={marcarInicio} onClick={fecharPeloFundo}
    >
      <Conteudo id={idDoDialogo} titulo={titulo} descricao={descricao} fechar={fechar}>
        {children(fechar)}
      </Conteudo>
    </dialog>
  );
}

// O título nomeia o diálogo e a descrição (o efeito da ação) é lida junto ao abrir.
function rotulosDoDialogo(id: string, comDescricao: boolean) {
  return { 'aria-labelledby': `${id}-titulo`, 'aria-describedby': comDescricao ? `${id}-descricao` : undefined };
}

// Fecha só quando o clique começa e termina no fundo: selecionar um texto e soltar o mouse
// fora da caixa não pode fechar o diálogo e perder o que foi digitado.
const comecouNoFundo = new WeakSet<HTMLDialogElement>();

function marcarInicio(e: React.MouseEvent<HTMLDialogElement>) {
  if (e.target === e.currentTarget) comecouNoFundo.add(e.currentTarget);
  else comecouNoFundo.delete(e.currentTarget);
}

function fecharPeloFundo(e: React.MouseEvent<HTMLDialogElement>) {
  if (e.target === e.currentTarget && comecouNoFundo.has(e.currentTarget)) e.currentTarget.close();
}

function Conteudo({ id, titulo, descricao, fechar, children }: { id: string; titulo: string; descricao?: ReactNode; fechar: () => void; children: ReactNode }) {
  return (
    <div className={estilos.conteudo}>
      <header className={estilos.topo}>
        <h2 id={`${id}-titulo`}>{titulo}</h2>
        <button type="button" className={estilos.fechar} onClick={fechar} aria-label="Fechar">
          <X aria-hidden />
        </button>
      </header>
      {descricao && (
        <p id={`${id}-descricao`} className={estilos.descricao}>
          {descricao}
        </p>
      )}
      {children}
    </div>
  );
}

/**
 * Confirmação de ação destrutiva: o botão abre um diálogo que explica o efeito; só o
 * botão do diálogo envia o formulário para a Server Action.
 */
export function ConfirmarAcao({
  acao,
  campos,
  rotulo,
  titulo,
  descricao,
  confirmar,
  varianteDoBotao = 'fantasma',
}: {
  acao: (dados: FormData) => void | Promise<void>;
  campos: Record<string, string>;
  rotulo: ReactNode;
  titulo: string;
  descricao: ReactNode;
  confirmar: string;
  varianteDoBotao?: VarianteDeBotao;
}) {
  return (
    <Dialogo rotuloDoBotao={rotulo} varianteDoBotao={varianteDoBotao} titulo={titulo} descricao={descricao}>
      {(fechar) => (
        <form action={acao} className={estilos.acoes}>
          {Object.entries(campos).map(([nome, valor]) => (
            <input key={nome} type="hidden" name={nome} value={valor} />
          ))}
          {/* Botão comum: um submit com formMethod="dialog" ainda dispara a Server Action no React. */}
          <Botao variante="secundario" onClick={fechar}>
            Cancelar
          </Botao>
          <Botao type="submit" variante="perigo">
            {confirmar}
          </Botao>
        </form>
      )}
    </Dialogo>
  );
}

/**
 * Menu de ações de uma linha (editar, duplicar, excluir…), com a API popover nativa:
 * abre pelo botão, fecha com Esc ou clique fora, sem JavaScript próprio.
 */
export function MenuDeAcoes({ rotulo, children, ref }: { rotulo: string; children: ReactNode; ref?: Ref<HTMLButtonElement> }) {
  const id = useId().replace(/:/g, '');
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={estilos.gatilhoDoMenu}
        popoverTarget={id}
        aria-label={rotulo}
        style={{ anchorName: `--${id}` } as CSSProperties}
      >
        <Ellipsis aria-hidden />
      </button>
      <div id={id} popover="auto" className={estilos.menu} style={{ positionAnchor: `--${id}` } as CSSProperties}>
        {children}
      </div>
    </>
  );
}

