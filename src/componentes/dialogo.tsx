'use client';

import { Ellipsis, X } from 'lucide-react';
import { type CSSProperties, type ReactNode, type Ref, useId, useRef } from 'react';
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
  const idTitulo = useId();
  const idDoDialogo = useId();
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
        aria-labelledby={idTitulo}
        onClick={(e) => {
          if (e.target === e.currentTarget) fechar();
        }}
      >
        <div className={estilos.conteudo}>
          <header className={estilos.topo}>
            <h2 id={idTitulo}>{titulo}</h2>
            <button type="button" className={estilos.fechar} onClick={fechar} aria-label="Fechar">
              <X aria-hidden />
            </button>
          </header>
          {descricao && <p className={estilos.descricao}>{descricao}</p>}
          {typeof children === 'function' ? children(fechar) : children}
        </div>
      </dialog>
    </>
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

