'use client';

import { Check, ChevronDown, Copy } from 'lucide-react';
import { type ReactNode, useActionState, useEffect, useRef, useState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoSelecao, CampoTexto } from '@/componentes/campos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { Dialogo } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { MOEDAS } from '@/dominio/dinheiro';
import type { EstadoDoFormulario } from '../resultado';
import {
  confirmarDoisFatores,
  desativarDoisFatores,
  encerrarOutrasSessoes,
  encerrarSessao,
  type EstadoDoDoisFatores,
  excluirConta,
  iniciarDoisFatores,
  type RespostaDaConfirmacao,
  salvarPerfil,
  salvarPreferencias,
  trocarSenha,
} from './acoes';
import estilos from './configuracoes.module.css';
import { FUSOS_DO_BRASIL } from './fusos';

function Retorno({ estado }: { estado: EstadoDoFormulario }) {
  if (!estado) return null;
  if (estado.ok) return estado.mensagem ? <Aviso tom="sucesso" papel="status">{estado.mensagem}</Aviso> : null;
  return estado.erro ? <Aviso tom="alerta" papel="alert">{estado.erro}</Aviso> : null;
}

const erroDe = (estado: EstadoDoFormulario, campo: string) => (estado && !estado.ok ? estado.campos?.[campo] : undefined);
const anteriorDe = (estado: EstadoDoFormulario, campo: string) => (estado && !estado.ok ? estado.valores?.[campo] : undefined);
const recusado = (estado: EstadoDoFormulario) => Boolean(estado && !estado.ok);

export function FormularioDePerfil({ nome, email }: { nome: string; email: string }) {
  const [estado, acao, pendente] = useActionState(salvarPerfil, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      <Retorno estado={estado} />
      <CampoTexto rotulo="Nome" name="nome" defaultValue={anteriorDe(estado, 'nome') ?? nome} maxLength={60} autoComplete="given-name" erro={erroDe(estado, 'nome')} />
      <div className={estilosDosCampos.campo}>
        <span className={estilosDosCampos.rotulo}>E-mail de acesso</span>
        <p className={estilos.email}>{email}</p>
      </div>
      <div className={estilos.acoes}>
        <Botao type="submit" variante="secundario" pendente={pendente} rotuloPendente="Salvando…">
          Salvar nome
        </Botao>
      </div>
    </form>
  );
}

export function FormularioDePreferencias({ moeda, fuso }: { moeda: string; fuso: string }) {
  const [estado, acao, pendente] = useActionState(salvarPreferencias, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  // O React limpa o formulário depois do envio e o select volta ao valor com que foi montado:
  // a chave remonta cada um com o valor salvo ou, depois de um erro, com o enviado.
  const valorDe = (campo: string, salvo: string) => anteriorDe(estado, campo) ?? salvo;
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      <Retorno estado={estado} />
      <div className={estilos.duplo}>
        <CampoSelecao
          key={`moeda:${valorDe('moeda', moeda)}`}
          rotulo="Moeda"
          name="moeda"
          defaultValue={valorDe('moeda', moeda)}
          ajuda="Muda só a exibição. Os valores não são convertidos."
        >
          {MOEDAS.map((m) => (
            <option key={m} value={m}>
              {{ BRL: 'Real (R$)', USD: 'Dólar americano (US$)', EUR: 'Euro (€)' }[m]}
            </option>
          ))}
        </CampoSelecao>
        <CampoSelecao
          key={`fuso:${valorDe('fuso', fuso)}`}
          rotulo="Fuso horário"
          name="fuso"
          defaultValue={valorDe('fuso', fuso)}
          ajuda="Define quando um dia termina e uma conta vence."
        >
          {FUSOS_DO_BRASIL.map(([id, rotulo]) => (
            <option key={id} value={id}>
              {rotulo}
            </option>
          ))}
        </CampoSelecao>
      </div>
      <div className={estilos.acoes}>
        <Botao type="submit" variante="secundario" pendente={pendente} rotuloPendente="Salvando…">
          Salvar preferências
        </Botao>
      </div>
    </form>
  );
}

export function FormularioDeSenha() {
  const [estado, acao, pendente] = useActionState(trocarSenha, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      <Retorno estado={estado} />
      <CampoTexto rotulo="Senha atual" name="atual" type="password" autoComplete="current-password" erro={erroDe(estado, 'atual')} />
      <div className={estilos.duplo}>
        <CampoTexto rotulo="Nova senha" name="nova" type="password" autoComplete="new-password" minLength={10} maxLength={128} erro={erroDe(estado, 'nova')} />
        <CampoTexto rotulo="Repita a nova senha" name="confirmacao" type="password" autoComplete="new-password" erro={erroDe(estado, 'confirmacao')} />
      </div>
      <p className={estilos.nota}>Ao trocar a senha, as sessões abertas em outros aparelhos são encerradas.</p>
      <div className={estilos.acoes}>
        <Botao type="submit" variante="secundario" pendente={pendente} rotuloPendente="Trocando…">
          Trocar senha
        </Botao>
      </div>
    </form>
  );
}

type Ativacao = Extract<EstadoDoDoisFatores, { etapa: 'confirmar' }>;

/** O prazo em que o servidor aceita a confirmação (PRAZO_DA_ATIVACAO_DO_2FA, em servidor/autenticacao.ts). */
const PRAZO_DA_CHAVE_MS = 10 * 60_000;

/** O rótulo não muda, e o botão não muda de largura: a confirmação aparece ao lado, num role="status". */
function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [resultado, setResultado] = useState<'copiado' | 'falhou' | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  async function copiar() {
    clearTimeout(espera.current);
    try {
      await navigator.clipboard.writeText(texto);
      setResultado('copiado');
    } catch {
      setResultado('falhou');
    }
    espera.current = setTimeout(() => setResultado(null), 4000);
  }
  return (
    <div className={estilos.copiar}>
      <Botao variante="secundario" pequeno onClick={copiar}>
        {resultado === 'copiado' ? <Check aria-hidden /> : <Copy aria-hidden />}
        {rotulo}
      </Botao>
      <span role="status">{resultado === 'copiado' ? 'Copiado.' : resultado === 'falhou' ? 'Não deu para copiar. Selecione o texto e copie.' : ''}</span>
    </div>
  );
}

export function AtivarDoisFatores() {
  // Fora do diálogo para sobreviver ao fechar: pedir de novo gera outro segredo e outros códigos, e o que o app já leu deixa de valer.
  // Vencida, a chave sai da tela mesmo com o diálogo fechado: reabrir pede a senha, e ninguém guarda códigos que nunca vão valer.
  const [ativacao, setAtivacao] = useState<Ativacao | 'vencida' | null>(null);
  useEffect(() => {
    if (!ativacao || ativacao === 'vencida') return;
    // Conta a partir da chegada da chave, depois do registro no servidor: a tela não a esconde antes de ela vencer lá.
    const espera = setTimeout(() => setAtivacao('vencida'), PRAZO_DA_CHAVE_MS);
    return () => clearTimeout(espera);
  }, [ativacao]);
  return (
    <Dialogo rotuloDoBotao="Ativar" varianteDoBotao="primario" titulo="Verificação em duas etapas">
      {(fechar) =>
        ativacao && ativacao !== 'vencida' ? (
          <ConfirmacaoDaAtivacao ativacao={ativacao} fechar={fechar} aoVencer={() => setAtivacao('vencida')} />
        ) : (
          <InicioDaAtivacao aoGerar={setAtivacao} fechar={fechar} venceu={ativacao === 'vencida'} />
        )
      }
    </Dialogo>
  );
}

/** Os dois passos ficam dentro do diálogo, e não em AtivarDoisFatores, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function ConfirmacaoDaAtivacao({ ativacao, fechar, aoVencer }: { ativacao: Ativacao; fechar: () => void; aoVencer: () => void }) {
  const [resposta, confirmar, confirmando] = useActionState<RespostaDaConfirmacao, FormData>(async (anterior, dados) => {
    const resultado = await confirmarDoisFatores(anterior, dados);
    if (resultado && 'venceu' in resultado) aoVencer();
    return resultado;
  }, null);
  // O fim do envio é o que muda a cada tentativa, inclusive com o mesmo código errado duas vezes.
  const formulario = useFocoNoErro(confirmando, !confirmando && Boolean(resposta));
  return (
    <form ref={formulario} action={confirmar} className={estilos.formulario}>
      <p>
        Abra um app autenticador (Google Authenticator, Microsoft Authenticator, 1Password, Aegis) e leia o código abaixo. Esta chave vale por 10 minutos.
      </p>
      <svg className={estilos.qr} viewBox={`0 0 ${ativacao.qr.tamanho} ${ativacao.qr.tamanho}`} role="img" aria-label="Código QR para o app autenticador" shapeRendering="crispEdges">
        <rect width={ativacao.qr.tamanho} height={ativacao.qr.tamanho} fill="#fff" />
        <path d={ativacao.qr.caminho} fill="#000" />
      </svg>
      <div className={estilos.chave}>
        <p className={estilos.nota}>
          Sem câmera? Digite esta chave no app: <code className={estilos.segredo}>{ativacao.segredo}</code>
        </p>
        <Copiar texto={ativacao.segredo} rotulo="Copiar chave" />
      </div>
      <details className={estilos.codigos}>
        <summary>
          Códigos de recuperação (guarde agora)
          <ChevronDown aria-hidden />
        </summary>
        <p className={estilos.nota}>
          Guarde estes códigos. Cada um serve para entrar uma vez se você perder o celular. Depois da ativação, eles não aparecem de novo.
        </p>
        <ul>
          {ativacao.codigosDeRecuperacao.map((c) => (
            <li key={c}>
              <code>{c}</code>
            </li>
          ))}
        </ul>
        <Copiar texto={ativacao.codigosDeRecuperacao.join('\n')} rotulo={`Copiar os ${ativacao.codigosDeRecuperacao.length} códigos`} />
      </details>
      {resposta && 'erro' in resposta && (
        <Aviso tom="alerta" papel="alert">
          {resposta.erro}
        </Aviso>
      )}
      {/* Sem maxLength: colado do app, "123 456" tem 7 caracteres e o servidor tira o espaço. */}
      <CampoTexto rotulo="Código de 6 números" name="codigo" inputMode="numeric" autoComplete="one-time-code" />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={fechar}>
          Cancelar
        </Botao>
        <Botao type="submit" pendente={confirmando} rotuloPendente="Confirmando…">
          Confirmar e ativar
        </Botao>
      </div>
    </form>
  );
}

function InicioDaAtivacao({ aoGerar, fechar, venceu }: { aoGerar: (ativacao: Ativacao) => void; fechar: () => void; venceu: boolean }) {
  const [inicio, iniciar, iniciando] = useActionState<EstadoDoDoisFatores, FormData>(async (anterior, dados) => {
    const resultado = await iniciarDoisFatores(anterior, dados);
    if (resultado?.etapa === 'confirmar') aoGerar(resultado);
    return resultado;
  }, null);
  const formulario = useFocoNoErro(inicio, inicio?.etapa === 'erro');
  return (
    <form ref={formulario} action={iniciar} className={estilos.formulario}>
      <p>Além da senha, o acesso vai pedir um código do app autenticador no celular.</p>
      {inicio?.etapa === 'erro' ? (
        <Aviso tom="alerta" papel="alert">
          {inicio.erro}
        </Aviso>
      ) : (
        venceu && (
          <Aviso tom="alerta" papel="alert">
            Esta chave venceu: ela vale por 10 minutos. Digite a senha para gerar outra. Se você já leu a chave anterior no app autenticador, apague essa
            entrada do app.
          </Aviso>
        )
      )}
      {/* autoFocus: quando a chave vence com o diálogo aberto, o campo do código some e o foco iria para o <body>. */}
      <CampoTexto rotulo="Sua senha" name="senha" type="password" autoComplete="current-password" autoFocus />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={fechar}>
          Cancelar
        </Botao>
        <Botao type="submit" pendente={iniciando} rotuloPendente="Gerando…">
          Continuar
        </Botao>
      </div>
    </form>
  );
}

export function DesativarDoisFatores() {
  return (
    <Dialogo rotuloDoBotao="Desativar" varianteDoBotao="secundario" titulo="Desativar verificação em duas etapas" descricao="O acesso volta a pedir só a senha.">
      {(fechar) => <FormularioDeDesativacao aoCancelar={fechar} />}
    </Dialogo>
  );
}

/** Dentro do diálogo, e não em DesativarDoisFatores, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function FormularioDeDesativacao({ aoCancelar }: { aoCancelar: () => void }) {
  const [estado, acao, pendente] = useActionState(desativarDoisFatores, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      <Retorno estado={estado} />
      <CampoTexto rotulo="Sua senha" name="senha" type="password" autoComplete="current-password" erro={erroDe(estado, 'senha')} />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={aoCancelar}>
          Cancelar
        </Botao>
        <Botao type="submit" pendente={pendente} rotuloPendente="Desativando…">
          Desativar
        </Botao>
      </div>
    </form>
  );
}

/** Encerra uma sessão, pelo id, ou todas as outras. A recusa (limite de gravações) aparece embaixo do botão. */
export function EncerrarSessao({ id, children }: { id?: string; children: ReactNode }) {
  const [estado, acao, pendente] = useActionState(id ? encerrarSessao : encerrarOutrasSessoes, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.encerrar}>
      {id && <input type="hidden" name="id" value={id} />}
      <Botao type="submit" variante={id ? 'fantasma' : 'secundario'} pequeno pendente={pendente}>
        {children}
      </Botao>
      <Retorno estado={estado} />
    </form>
  );
}

export function ExcluirConta() {
  return (
    <Dialogo
      rotuloDoBotao="Excluir minha conta"
      varianteDoBotao="perigo"
      titulo="Excluir a conta"
      descricao="Contas, lançamentos, cartões, metas e todo o resto são apagados na hora. Isso não pode ser desfeito. Se quiser guardar uma cópia, exporte seus dados antes."
    >
      {(fechar) => <FormularioDeExclusao aoCancelar={fechar} />}
    </Dialogo>
  );
}

/** Dentro do diálogo, e não em ExcluirConta, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function FormularioDeExclusao({ aoCancelar }: { aoCancelar: () => void }) {
  const [estado, acao, pendente] = useActionState(excluirConta, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      <Retorno estado={estado} />
      <CampoTexto rotulo="Sua senha" name="senha" type="password" autoComplete="current-password" erro={erroDe(estado, 'senha')} />
      <CampoTexto rotulo="Digite EXCLUIR para confirmar" name="confirmacao" autoComplete="off" erro={erroDe(estado, 'confirmacao')} />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={aoCancelar}>
          Cancelar
        </Botao>
        <Botao type="submit" variante="perigo" pendente={pendente} rotuloPendente="Excluindo…">
          Excluir definitivamente
        </Botao>
      </div>
    </form>
  );
}
