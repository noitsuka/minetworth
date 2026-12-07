'use client';

import { Pencil } from 'lucide-react';
import { useActionState } from 'react';
import { PontoDeCor } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoSelecao, CampoTexto, CampoValor, GrupoDeOpcoes } from '@/componentes/campos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { Dialogo } from '@/componentes/dialogo';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { CORES, type Cor, ROTULOS_DAS_CORES } from '@/dominio/categorias';
import { ROTULOS_DOS_TIPOS, TIPOS_DE_CONTA, type TipoDeConta } from '@/dominio/contas';
import type { EstadoDoFormulario } from '../resultado';
import { BotoesDoFormulario, lerRetorno } from '../retorno-do-formulario';
import { salvarConta } from './acoes';
import estilos from './contas.module.css';

const OPCOES_DE_COR = CORES.map((cor) => ({
  valor: cor,
  rotulo: (
    <>
      <PontoDeCor cor={cor} />
      {ROTULOS_DAS_CORES[cor]}
    </>
  ),
}));

/** Paleta com o nome de cada cor, para a escolha não depender só de enxergar a cor. */
export function CampoDeCor({ valor }: { valor: string }) {
  return (
    <div className={estilos.campoDeCor}>
      {/* A legenda do grupo já nomeia o campo para o leitor de tela; este rótulo é para quem vê. */}
      <span className={estilosDosCampos.rotulo} aria-hidden>
        Cor
      </span>
      <GrupoDeOpcoes legenda="Cor" name="cor" opcoes={OPCOES_DE_COR} valor={valor as Cor} />
    </div>
  );
}

const TIPOS = TIPOS_DE_CONTA.filter((tipo) => tipo !== 'cartao_credito');

export function FormularioDeConta({
  conta,
  aoCancelar,
}: {
  conta?: { id: string; nome: string; tipo: TipoDeConta; cor: string };
  /** Na edição, dentro do diálogo. */
  aoCancelar?: () => void;
}) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(salvarConta, null);
  const { erroGeral, erro, anterior, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      {conta && <input type="hidden" name="id" value={conta.id} />}
      <CampoTexto
        rotulo="Nome"
        name="nome"
        maxLength={40}
        placeholder="Ex.: Conta do banco"
        defaultValue={anterior('nome') ?? conta?.nome}
        erro={erro('nome')}
      />
      {/* O select só lê defaultValue ao montar: a chave mantém o tipo escolhido depois de um erro. */}
      <CampoSelecao
        key={`tipo:${anterior('tipo') ?? ''}`}
        rotulo="Tipo"
        name="tipo"
        defaultValue={anterior('tipo') ?? conta?.tipo ?? 'corrente'}
        erro={erro('tipo')}
        ajuda="Investimentos ficam fora do total nas contas e do quanto está livre para gastar."
      >
        {TIPOS.map((tipo) => (
          <option key={tipo} value={tipo}>
            {ROTULOS_DOS_TIPOS[tipo]}
          </option>
        ))}
      </CampoSelecao>
      {!conta && (
        <CampoValor
          rotulo="Saldo inicial"
          name="saldo"
          permitirNegativo
          valorInicial={0}
          erro={erro('saldo')}
          ajuda="O saldo de hoje, como aparece no app do banco. Não conta como receita. No cheque especial, use o sinal de menos."
        />
      )}
      <CampoDeCor valor={anterior('cor') ?? conta?.cor ?? 'azul'} />
      <BotoesDoFormulario aoCancelar={aoCancelar}>
        <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">
          {conta ? 'Salvar alterações' : 'Criar conta'}
        </Botao>
      </BotoesDoFormulario>
    </form>
  );
}

export function EditarConta({ conta }: { conta: { id: string; nome: string; tipo: TipoDeConta; cor: string } }) {
  return (
    <Dialogo
      rotuloDoBotao={
        <>
          <Pencil aria-hidden />
          Editar
        </>
      }
      titulo="Editar conta"
    >
      {(fechar) => <FormularioDeConta conta={conta} aoCancelar={fechar} />}
    </Dialogo>
  );
}
