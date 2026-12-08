'use client';

import { Trash2 } from 'lucide-react';
import { useActionState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoTexto } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { ConfirmacaoComErro } from '../contas/confirmacao-com-erro';
import type { EstadoDoFormulario } from '../resultado';
import { encerrarContaFixa, excluirContaFixa, pausarContaFixa, retomarContaFixa } from './acoes';
import estilos from './contas-fixas.module.css';
import type { Situacao } from './regras';

type Acao = (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;

function Erro({ estado }: { estado: EstadoDoFormulario }) {
  if (!estado || estado.ok || !estado.erro) return null;
  return (
    <Aviso tom="alerta" papel="alert">
      {estado.erro}
    </Aviso>
  );
}

function MudarSituacao({ id, acao, rotulo, explicacao }: { id: string; acao: Acao; rotulo: string; explicacao: string }) {
  const [estado, enviar, pendente] = useActionState(acao, null);
  return (
    <li>
      <p className={estilos.explicacao}>{explicacao}</p>
      <form action={enviar}>
        <input type="hidden" name="id" value={id} />
        <Botao type="submit" variante="secundario" pequeno pendente={pendente}>
          {rotulo}
        </Botao>
      </form>
      <Erro estado={estado} />
    </li>
  );
}

function Encerrar({ id, inicio, padrao, datas }: { id: string; inicio: string; padrao: string; datas: string }) {
  return (
    <li>
      <p className={estilos.explicacao}>Define a data final. Os {datas} previstos depois dela saem da projeção.</p>
      <Dialogo
        rotuloDoBotao="Encerrar"
        titulo="Encerrar conta fixa"
        descricao={`Os ${datas} previstos depois da data final saem da projeção. Uma conta fixa encerrada não pode ser retomada.`}
      >
        {(fechar) => <FormularioDeEncerramento id={id} inicio={inicio} padrao={padrao} aoCancelar={fechar} />}
      </Dialogo>
    </li>
  );
}

/** Dentro do diálogo, e não em Encerrar, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function FormularioDeEncerramento({ id, inicio, padrao, aoCancelar }: { id: string; inicio: string; padrao: string; aoCancelar: () => void }) {
  const [estado, enviar, pendente] = useActionState(encerrarContaFixa, null);
  const anterior = estado && !estado.ok ? estado : undefined;
  const formulario = useFocoNoErro(estado, Boolean(anterior));
  return (
    <form ref={formulario} action={enviar} className={estilos.formularioDoDialogo} noValidate>
      <Erro estado={estado} />
      <input type="hidden" name="id" value={id} />
      <CampoTexto rotulo="Data final" name="fim" type="date" min={inicio} defaultValue={anterior?.valores?.fim ?? padrao} erro={anterior?.campos?.fim} />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={aoCancelar}>
          Cancelar
        </Botao>
        <Botao type="submit" pendente={pendente} rotuloPendente="Encerrando…">
          Encerrar
        </Botao>
      </div>
    </form>
  );
}

function Excluir({ id, descricao, pago }: { id: string; descricao: string; pago: string }) {
  const falta = pago === 'pago' ? 'a pagar' : 'a receber';
  return (
    <li>
      <p className={estilos.explicacao}>
        Apaga a conta fixa e o que ainda está {falta}. O que já foi {pago} fica no histórico.
      </p>
      <ConfirmacaoComErro
        acao={excluirContaFixa}
        campos={{ id }}
        rotulo={
          <>
            <Trash2 aria-hidden />
            Excluir
          </>
        }
        titulo={`Excluir a conta fixa ${descricao}?`}
        descricao={`O que ainda está ${falta} também será apagado. O que já foi ${pago} continua no histórico de lançamentos.`}
        confirmar="Excluir"
      />
    </li>
  );
}

/** Pausar, retomar, encerrar e excluir, cada uma com o efeito explicado ao lado do botão. */
export function AcoesDaContaFixa({
  id,
  descricao,
  tipo,
  situacao,
  inicio,
  hoje,
}: {
  id: string;
  descricao: string;
  tipo: 'despesa' | 'receita';
  situacao: Situacao;
  inicio: string;
  hoje: string;
}) {
  const datas = tipo === 'despesa' ? 'vencimentos' : 'recebimentos';
  return (
    <ul className={estilos.acoes}>
      {situacao === 'ativa' && (
        <MudarSituacao
          id={id}
          acao={pausarContaFixa}
          rotulo="Pausar"
          explicacao={`Tira os próximos ${datas} da projeção até você retomar. Os que estão em atraso continuam ${tipo === 'despesa' ? 'a pagar' : 'a receber'}.`}
        />
      )}
      {situacao === 'pausada' && (
        <MudarSituacao id={id} acao={retomarContaFixa} rotulo="Retomar" explicacao={`Volta a prever os ${datas} a partir de hoje.`} />
      )}
      {situacao !== 'encerrada' && <Encerrar id={id} inicio={inicio} padrao={inicio > hoje ? inicio : hoje} datas={datas} />}
      <Excluir id={id} descricao={descricao} pago={tipo === 'despesa' ? 'pago' : 'recebido'} />
    </ul>
  );
}
