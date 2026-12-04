'use client';

import { Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoSelecao, CampoTexto, CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import estilos from '../../contas/contas.module.css';
import { BotoesDoFormulario, lerRetorno } from '../../contas/formulario-de-conta';
import type { EstadoDoFormulario } from '../../resultado';
import { devolver } from '../acoes';

/**
 * Crédito que o banco devolveu para uma conta, como ao cancelar o cartão. O valor vem com o
 * crédito do cartão; com os valores ocultos, vem vazio. `contas` vem de contasParaPagar.
 */
export function DevolverCredito({
  cartaoId,
  cartaoNome,
  credito,
  contas,
  hoje,
}: {
  cartaoId: string;
  cartaoNome: string;
  credito: number | null;
  contas: { id: string; nome: string }[];
  hoje: string;
}) {
  return (
    <Dialogo
      rotuloDoBotao={
        <>
          <Undo2 aria-hidden />
          Devolver crédito
        </>
      }
      titulo="Devolver crédito"
      descricao={`${cartaoNome}. Registre o crédito que o banco devolveu para uma conta, como ao cancelar o cartão.`}
    >
      {(fechar) =>
        contas.length === 0 ? (
          <Aviso titulo="Nenhuma conta para receber o crédito">
            <p>
              O crédito volta para uma conta, não para um cartão. <Link href="/contas/nova">Adicionar conta</Link>
            </p>
          </Aviso>
        ) : (
          <FormularioDeDevolucao cartaoId={cartaoId} credito={credito} contas={contas} hoje={hoje} aoCancelar={fechar} />
        )
      }
    </Dialogo>
  );
}

/** Dentro do diálogo, e não em DevolverCredito, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function FormularioDeDevolucao({
  cartaoId,
  credito,
  contas,
  hoje,
  aoCancelar,
}: {
  cartaoId: string;
  credito: number | null;
  contas: { id: string; nome: string }[];
  hoje: string;
  aoCancelar: () => void;
}) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(devolver, null);
  const { erroGeral, erro, anterior, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      <input type="hidden" name="cartaoId" value={cartaoId} />
      {/* O select só lê defaultValue ao montar: a chave mantém a conta escolhida depois de um erro. */}
      <CampoSelecao
        key={`contaId:${anterior('contaId') ?? ''}`}
        rotulo="Conta que recebeu"
        name="contaId"
        defaultValue={anterior('contaId')}
        erro={erro('contaId')}
      >
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      <CampoValor
        rotulo="Valor devolvido"
        name="valor"
        valorInicial={credito}
        erro={erro('valor')}
        ajuda={credito === null ? 'Até o crédito do cartão.' : 'Já vem com o crédito do cartão. Pode ser menos: o restante continua no cartão.'}
      />
      <CampoTexto rotulo="Data da devolução" name="data" type="date" max={hoje} defaultValue={anterior('data') ?? hoje} erro={erro('data')} />
      <BotoesDoFormulario aoCancelar={aoCancelar}>
        <Botao type="submit" disabled={pendente}>
          {pendente ? 'Registrando…' : 'Registrar devolução'}
        </Botao>
      </BotoesDoFormulario>
    </form>
  );
}
