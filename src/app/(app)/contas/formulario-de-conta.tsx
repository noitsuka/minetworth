'use client';

import { Pencil } from 'lucide-react';
import { useActionState, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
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

/**
 * Paleta com o nome de cada cor, para a escolha não depender só de enxergar a cor. Recolhida, mostra só a cor
 * escolhida e "Trocar cor": em contas e cartões a cor só distingue um do outro, e o app já escolhe uma livre.
 */
export function CampoDeCor({ valor, recolhido = false }: { valor: string; recolhido?: boolean }) {
  const [aberto, setAberto] = useState(!recolhido);
  const paleta = useRef<HTMLDivElement>(null);
  const escolhida = useId();
  // O botão some ao abrir: o foco vai para a cor marcada, e não para o começo da página.
  const abrir = () => {
    flushSync(() => setAberto(true));
    paleta.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
  };
  return (
    <div ref={paleta} className={estilos.campoDeCor}>
      {/* Aberta, a legenda do grupo já nomeia o campo para o leitor de tela; este rótulo é para quem vê. */}
      <span className={estilosDosCampos.rotulo} aria-hidden={aberto || undefined}>
        Cor
      </span>
      {aberto ? (
        <GrupoDeOpcoes legenda="Cor" name="cor" opcoes={OPCOES_DE_COR} valor={valor as Cor} />
      ) : (
        <div className={estilos.corEscolhida}>
          <input type="hidden" name="cor" value={valor} />
          <span id={escolhida}>
            <PontoDeCor cor={valor} />
            {ROTULOS_DAS_CORES[valor as Cor]}
          </span>
          <Botao variante="fantasma" pequeno onClick={abrir} aria-describedby={escolhida}>
            Trocar cor
          </Botao>
        </div>
      )}
    </div>
  );
}

const TIPOS = TIPOS_DE_CONTA.filter((tipo) => tipo !== 'cartao_credito');

export function FormularioDeConta({
  conta,
  corSugerida = 'azul',
  aoCancelar,
}: {
  conta?: { id: string; nome: string; tipo: TipoDeConta; cor: string };
  /** No cadastro, uma cor que nenhuma conta ativa usa. */
  corSugerida?: string;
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
        opcional={!conta}
        maxLength={40}
        placeholder="Ex.: Nubank, Itaú"
        defaultValue={anterior('nome') ?? conta?.nome}
        erro={erro('nome')}
        ajuda={conta ? undefined : 'Sem nome, a conta fica com o do tipo.'}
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
      <CampoDeCor valor={anterior('cor') ?? conta?.cor ?? corSugerida} recolhido />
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
