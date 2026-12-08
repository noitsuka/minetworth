'use client';

import { ChevronDown } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useActionState, useEffect, useRef, useState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoSelecao, CampoTexto } from '@/componentes/campos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { CodigosDeRecuperacao } from '@/componentes/codigos-de-recuperacao';
import { Copiar } from '@/componentes/copiar';
import { Dialogo } from '@/componentes/dialogo';
import estilosDoDialogo from '@/componentes/dialogo.module.css';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { MOEDAS } from '@/dominio/dinheiro';
import type { CodigoDeAviso } from '../aviso-da-acao';
import type { EstadoDoFormulario } from '../resultado';
import {
  confirmarDoisFatores,
  desativarDoisFatores,
  encerrarOutrasSessoes,
  encerrarSessao,
  type EstadoDoDoisFatores,
  type EstadoDosCodigos,
  excluirConta,
  gerarNovosCodigos,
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

export function FormularioDePerfil({ nome, nomeDeUsuario }: { nome: string; nomeDeUsuario: string }) {
  const [estado, acao, pendente] = useActionState(salvarPerfil, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      <Retorno estado={estado} />
      <CampoTexto
        rotulo="Como quer ser chamado"
        name="nome"
        defaultValue={anteriorDe(estado, 'nome') ?? nome}
        maxLength={60}
        autoComplete="given-name"
        erro={erroDe(estado, 'nome')}
      />
      <div className={estilosDosCampos.campo}>
        <span className={estilosDosCampos.rotulo}>Nome de usuário</span>
        <p className={estilos.nomeDeUsuario}>{nomeDeUsuario}</p>
        <p className={estilosDosCampos.ajuda}>É com ele que você entra. Não muda depois do cadastro.</p>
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

/**
 * Ativar e desativar terminam num redirecionamento que troca um botão pelo outro, e o diálogo sai da página com
 * o foco dentro dele, que cairia no <body>. O aviso na URL diz que a troca acabou de acontecer: o foco vai ao
 * botão novo, e o leitor de tela anuncia o aviso.
 */
function useFocoDepoisDoAviso(aviso: CodigoDeAviso) {
  const botao = useRef<HTMLButtonElement>(null);
  const codigo = useSearchParams().get('aviso');
  useEffect(() => {
    if (codigo === aviso) botao.current?.focus();
  }, [codigo, aviso]);
  return botao;
}

export function AtivarDoisFatores() {
  const botao = useFocoDepoisDoAviso('dois-fatores-desativado');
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
    <Dialogo rotuloDoBotao="Ativar" varianteDoBotao="primario" titulo="Verificação em duas etapas" refDoBotao={botao}>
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
  const instrucao = useRef<HTMLParagraphElement>(null);
  // O formulário da senha saiu com o foco dentro, que cairia no <body>: daqui o leitor de tela lê a instrução e o prazo.
  useEffect(() => instrucao.current?.focus(), []);
  return (
    <form ref={formulario} action={confirmar} className={estilos.formulario}>
      <p ref={instrucao} tabIndex={-1} className={estilos.instrucao}>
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
      {/* Aberto: depois da ativação os códigos não aparecem de novo, e fechado dava para confirmar sem nunca vê-los. */}
      <details open className={estilos.codigos}>
        <summary>
          Códigos de reserva (guarde agora)
          <ChevronDown aria-hidden />
        </summary>
        <p className={estilos.nota}>
          Se você perder o celular, cada código substitui o do app uma vez. Guarde estes em outro lugar, longe dos códigos de recuperação de senha.
          Depois da ativação, eles não aparecem de novo.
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

export function GerarCodigosDeRecuperacao({ nomeDeUsuario }: { nomeDeUsuario: string }) {
  // Fora do diálogo, como em AtivarDoisFatores: os antigos já não valem, e um toque no fundo, o Esc ou o X
  // não podem levar os novos embora antes de "Já guardei". Só esse botão os tira da memória da tela.
  const [codigos, setCodigos] = useState<string[] | null>(null);
  return (
    <Dialogo rotuloDoBotao="Gerar novos códigos" titulo="Novos códigos de recuperação de senha">
      {(fechar) =>
        codigos ? (
          <CodigosNovos codigos={codigos} nomeDeUsuario={nomeDeUsuario} fechar={fechar} descartar={setCodigos} />
        ) : (
          <GeracaoDeCodigos aoGerar={setCodigos} fechar={fechar} />
        )
      }
    </Dialogo>
  );
}

function CodigosNovos({
  codigos,
  nomeDeUsuario,
  fechar,
  descartar,
}: {
  codigos: string[];
  nomeDeUsuario: string;
  fechar: () => void;
  descartar: (codigos: null) => void;
}) {
  const guardou = useRef(false);
  // O diálogo remonta o conteúdo depois da saída: descartar só aí evita trocar a lista pelo formulário enquanto ele some.
  useEffect(
    () => () => {
      if (guardou.current) descartar(null);
    },
    [descartar],
  );
  return (
    <div className={estilos.formulario}>
      <CodigosDeRecuperacao codigos={codigos} nomeDeUsuario={nomeDeUsuario} />
      <div className={estilosDoDialogo.acoes}>
        <Botao
          onClick={() => {
            guardou.current = true;
            fechar();
          }}
        >
          Já guardei
        </Botao>
      </div>
    </div>
  );
}

/** Dentro do diálogo, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function GeracaoDeCodigos({ aoGerar, fechar }: { aoGerar: (codigos: string[]) => void; fechar: () => void }) {
  const [estado, acao, pendente] = useActionState<EstadoDosCodigos, FormData>(async (anterior, dados) => {
    const resultado = await gerarNovosCodigos(anterior, dados);
    if (resultado?.codigos) aoGerar(resultado.codigos);
    return resultado;
  }, null);
  const formulario = useFocoNoErro(estado, Boolean(estado?.erro || estado?.campos));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      <p>Os códigos que você tem hoje deixam de valer assim que os novos aparecem.</p>
      {estado?.erro && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro}
        </Aviso>
      )}
      <CampoTexto rotulo="Sua senha" name="senha" type="password" autoComplete="current-password" erro={estado?.campos?.senha} />
      <div className={estilosDoDialogo.acoes}>
        <Botao variante="secundario" onClick={fechar}>
          Cancelar
        </Botao>
        <Botao type="submit" pendente={pendente} rotuloPendente="Gerando…">
          Gerar códigos
        </Botao>
      </div>
    </form>
  );
}

export function DesativarDoisFatores() {
  const botao = useFocoDepoisDoAviso('dois-fatores-ativado');
  return (
    <Dialogo
      rotuloDoBotao="Desativar"
      varianteDoBotao="secundario"
      titulo="Desativar verificação em duas etapas"
      descricao="O acesso volta a pedir só a senha."
      refDoBotao={botao}
    >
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
