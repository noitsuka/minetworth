'use client';

import { CircleAlert } from 'lucide-react';
import { type ReactNode, useActionState } from 'react';
import { Botao, type VarianteDeBotao } from '@/componentes/botao';
import { Dialogo } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import type { EstadoDoFormulario } from '../resultado';
import estilos from './contas.module.css';

/**
 * Confirmação de uma ação que a regra de negócio pode recusar (excluir conta com
 * transferências, por exemplo): o motivo aparece no próprio diálogo, abaixo da descrição.
 * O vermelho fica para o que apaga dados; quem só move valores passa outra variante.
 */
export function ConfirmacaoComErro({
  acao,
  campos,
  rotulo,
  titulo,
  descricao,
  confirmar,
  varianteDoBotao = 'fantasma',
  varianteDoConfirmar = 'perigo',
}: {
  acao: (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;
  campos: Record<string, string>;
  rotulo: ReactNode;
  titulo: string;
  descricao: ReactNode;
  confirmar: string;
  varianteDoBotao?: VarianteDeBotao;
  varianteDoConfirmar?: VarianteDeBotao;
}) {
  return (
    <Dialogo rotuloDoBotao={rotulo} varianteDoBotao={varianteDoBotao} titulo={titulo} descricao={descricao}>
      {(fechar) => <Confirmacao acao={acao} campos={campos} confirmar={confirmar} varianteDoConfirmar={varianteDoConfirmar} aoCancelar={fechar} />}
    </Dialogo>
  );
}

/** Dentro do diálogo, e não em ConfirmacaoComErro, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function Confirmacao({
  acao,
  campos,
  confirmar,
  varianteDoConfirmar,
  aoCancelar,
}: {
  acao: (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;
  campos: Record<string, string>;
  confirmar: string;
  varianteDoConfirmar: VarianteDeBotao;
  aoCancelar: () => void;
}) {
  const [estado, despachar, pendente] = useActionState(acao, null);
  const erro = estado && !estado.ok ? estado.erro : undefined;
  return (
    <>
      {erro && (
        <p role="alert" className={estilos.erroNaConfirmacao}>
          <CircleAlert aria-hidden />
          {erro}
        </p>
      )}
      <form action={despachar} className={estilosDoDialogo.acoes}>
        {Object.entries(campos).map(([nome, valor]) => (
          <input key={nome} type="hidden" name={nome} value={valor} />
        ))}
        {/* Botão comum: um submit com formMethod="dialog" ainda dispara a Server Action no React. */}
        <Botao variante="secundario" onClick={aoCancelar}>
          Cancelar
        </Botao>
        {/* Pendente, e não desabilitado: o foco fica no botão e o motivo da recusa é anunciado pelo alerta. */}
        <Botao type="submit" variante={varianteDoConfirmar} pendente={pendente}>
          {confirmar}
        </Botao>
      </form>
    </>
  );
}
