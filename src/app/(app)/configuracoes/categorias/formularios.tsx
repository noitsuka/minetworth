'use client';

import { useActionState } from 'react';
import { Aviso, PontoDeCor } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoSelecao, CampoTexto, GrupoDeOpcoes } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import { CORES, type Cor, ROTULOS_DAS_CORES } from '@/dominio/categorias';
import type { EstadoDoFormulario } from '../../resultado';
import estilos from '../configuracoes.module.css';
import { criar, excluir, salvar } from './acoes';

const OPCOES_DE_COR = CORES.map((cor) => ({
  valor: cor,
  rotulo: (
    <>
      <PontoDeCor cor={cor} />
      {ROTULOS_DAS_CORES[cor]}
    </>
  ),
}));

const erroDe = (estado: EstadoDoFormulario, campo: string) => (estado && !estado.ok ? estado.campos?.[campo] : undefined);

function Erro({ estado }: { estado: EstadoDoFormulario }) {
  return estado && !estado.ok && estado.erro ? (
    <Aviso tom="alerta" papel="alert">
      {estado.erro}
    </Aviso>
  ) : null;
}

export function NovaCategoria() {
  const [estado, acao, pendente] = useActionState(criar, null);
  return (
    <form action={acao} className={estilos.formulario}>
      <Erro estado={estado} />
      <div className={estilos.duplo}>
        <CampoTexto rotulo="Nome" name="nome" maxLength={40} erro={erroDe(estado, 'nome')} placeholder="Ex.: Pets" />
        <CampoSelecao rotulo="Tipo" name="tipo" defaultValue="despesa" erro={erroDe(estado, 'tipo')}>
          <option value="despesa">Despesa</option>
          <option value="receita">Receita</option>
        </CampoSelecao>
      </div>
      <GrupoDeOpcoes<Cor> legenda="Cor" name="cor" valor="jade" opcoes={OPCOES_DE_COR} />
      <div className={estilos.acoes}>
        <Botao type="submit" disabled={pendente}>
          {pendente ? 'Criando…' : 'Criar categoria'}
        </Botao>
      </div>
    </form>
  );
}

export function EditarCategoria({ id, nome, cor }: { id: string; nome: string; cor: Cor }) {
  const [estado, acao, pendente] = useActionState(salvar, null);
  return (
    <Dialogo rotuloDoBotao="Editar" varianteDoBotao="fantasma" titulo={`Editar ${nome}`}>
      <form action={acao} className={estilos.formulario}>
        <Erro estado={estado} />
        <input type="hidden" name="id" value={id} />
        <CampoTexto rotulo="Nome" name="nome" defaultValue={nome} maxLength={40} erro={erroDe(estado, 'nome')} />
        <GrupoDeOpcoes<Cor> legenda="Cor" name="cor" valor={cor} opcoes={OPCOES_DE_COR} />
        <Botao type="submit" disabled={pendente}>
          {pendente ? 'Salvando…' : 'Salvar'}
        </Botao>
      </form>
    </Dialogo>
  );
}

export function ExcluirCategoria({ id, nome }: { id: string; nome: string }) {
  const [estado, acao, pendente] = useActionState(excluir, null);
  return (
    <Dialogo rotuloDoBotao="Excluir" varianteDoBotao="fantasma" titulo={`Excluir ${nome}?`} descricao="Só categorias sem nenhum lançamento podem ser excluídas. Com histórico, arquive.">
      <form action={acao} className={estilos.formulario}>
        <Erro estado={estado} />
        <input type="hidden" name="id" value={id} />
        <Botao type="submit" variante="perigo" disabled={pendente}>
          {pendente ? 'Excluindo…' : 'Excluir'}
        </Botao>
      </form>
    </Dialogo>
  );
}
