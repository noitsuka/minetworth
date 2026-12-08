'use client';

import Link from 'next/link';
import { type ReactNode, useActionState, useEffect, useRef, useState } from 'react';
import { sair } from '@/app/(app)/acoes-da-sessao';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoTexto } from '@/componentes/campos';
import { CodigosDeRecuperacao } from '@/componentes/codigos-de-recuperacao';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import {
  criarConta,
  entrar,
  escolherNomeDeUsuario,
  type EstadoComCodigos,
  type EstadoDaAutenticacao,
  recuperarConta,
  verificarCodigo,
} from './acoes';
import estilos from './autenticacao.module.css';

const recusado = (estado: EstadoDaAutenticacao | EstadoComCodigos) => Boolean(estado?.erro || estado?.campos);

const REGRAS_DO_NOME = 'Comece com uma letra. De 3 a 30 caracteres: letras sem acento, números, ponto e sublinhado.';

function Erro({ estado }: { estado: EstadoDaAutenticacao | EstadoComCodigos }) {
  return estado?.erro ? (
    <Aviso tom="alerta" papel="alert">
      {estado.erro}
    </Aviso>
  ) : null;
}

function CampoDoNome({ estado, novo, focar = true }: { estado: EstadoDaAutenticacao | EstadoComCodigos; novo?: boolean; focar?: boolean }) {
  return (
    <CampoTexto
      rotulo="Nome de usuário"
      name="usuario"
      autoComplete="username"
      autoCapitalize="none"
      spellCheck={false}
      maxLength={novo ? 30 : undefined}
      defaultValue={estado?.usuario}
      erro={estado?.campos?.usuario}
      ajuda={novo ? REGRAS_DO_NOME : undefined}
      autoFocus={focar}
    />
  );
}

/** Os códigos tomam o lugar do formulário, no mesmo cartão, e o título da tela muda junto. */
function TelaDeCodigos({ codigos, usuario, descricao, continuar }: { codigos: string[]; usuario?: string; descricao: ReactNode; continuar: string }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Roda depois do efeito de CodigosDeRecuperacao, que foca a instrução: aqui o leitor de tela começa pelo título.
    titulo.current?.focus();
    // A URL é a mesma, mas a tela mudou: o título da aba acompanha o h1.
    document.title = 'Guarde seus códigos · MiNetworth';
  }, []);
  return (
    <>
      <header>
        <h1 id="titulo" ref={titulo} tabIndex={-1} className={estilos.focoSemAnel}>
          Guarde seus códigos de recuperação
        </h1>
        <p>{descricao} Se sair desta tela sem guardar, gere outros em Configurações.</p>
      </header>
      <CodigosDeRecuperacao codigos={codigos} nomeDeUsuario={usuario} continuar={{ href: continuar, rotulo: 'Já guardei' }} />
    </>
  );
}

/** `aviso`: o resultado da recuperação de senha, que precisa ser lido antes do formulário. */
export function FormularioDeEntrada({ para, aviso }: { para?: string; aviso?: ReactNode }) {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(entrar, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  const refDoAviso = useRef<HTMLDivElement>(null);
  // O leitor de tela não anuncia uma região viva que já nasce com texto: o foco vai ao aviso, e não ao campo.
  useEffect(() => refDoAviso.current?.focus(), []);
  return (
    <>
      {aviso && (
        <div ref={refDoAviso} tabIndex={-1} className={estilos.focoSemAnel}>
          {aviso}
        </div>
      )}
      <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
        <Erro estado={estado} />
        <input type="hidden" name="para" value={para ?? ''} />
        <CampoDoNome estado={estado} focar={!aviso} />
        <CampoTexto rotulo="Senha" name="senha" type="password" autoComplete="current-password" erro={estado?.campos?.senha} />
        <div className={estilos.linha}>
          <CaixaDeMarcacao rotulo="Manter conectado" name="lembrar" defaultChecked={estado?.lembrar ?? true} />
          <Link href="/recuperar-conta">Esqueci a senha</Link>
        </div>
        <Botao type="submit" largo pendente={pendente} rotuloPendente="Entrando…">
          Entrar
        </Botao>
      </form>
    </>
  );
}

export function FormularioDeCadastro() {
  const [estado, acao, pendente] = useActionState<EstadoComCodigos, FormData>(criarConta, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  if (estado?.codigos) {
    return (
      <TelaDeCodigos
        codigos={estado.codigos}
        usuario={estado.usuario}
        descricao={
          <>
            Conta criada. Você entra com o nome <strong className={estilos.nome}>{estado.usuario}</strong> e a sua senha.
          </>
        }
        continuar="/boas-vindas"
      />
    );
  }
  return (
    <>
      <header>
        <h1 id="titulo">Criar conta</h1>
        <p>Só um nome de usuário e uma senha. Nenhum e-mail ou telefone.</p>
      </header>
      <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
        <Erro estado={estado} />
        <CampoDoNome estado={estado} novo />
        <CampoTexto
          rotulo="Senha"
          name="senha"
          type="password"
          autoComplete="new-password"
          minLength={10}
          maxLength={128}
          erro={estado?.campos?.senha}
          ajuda="Pelo menos 10 caracteres. Uma frase com palavras soltas funciona bem."
        />
        <CampoTexto rotulo="Repita a senha" name="confirmacao" type="password" autoComplete="new-password" erro={estado?.campos?.confirmacao} />
        {/* Acima do botão, para ser lido antes do envio; "declara que leu" é o que a política diz, e não consentimento. */}
        <p className={estilos.aceite}>
          {/* Em nova aba: na mesma, a volta apagaria o que já foi digitado. */}
          Ao criar a conta, você aceita os{' '}
          <Link href="/termos" target="_blank">
            termos de uso<span className="so-leitor"> (abre em nova aba)</span>
          </Link>{' '}
          e declara que leu a{' '}
          <Link href="/privacidade" target="_blank">
            política de privacidade<span className="so-leitor"> (abre em nova aba)</span>
          </Link>
          .
        </p>
        <Botao type="submit" largo pendente={pendente} rotuloPendente="Criando conta…">
          Criar conta
        </Botao>
      </form>
      <p className={estilos.rodape}>
        Já tem conta? <Link href="/entrar">Entrar</Link>
      </p>
    </>
  );
}

export function FormularioDeRecuperacao() {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(recuperarConta, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  // Controlados: o React esvazia os campos não controlados a cada envio, e o servidor não devolve
  // códigos. Assim uma recusa não obriga a redigitar os 16 caracteres, e dá para conferir o que foi digitado.
  const [codigo, setCodigo] = useState('');
  const [segundoFator, setSegundoFator] = useState('');
  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <CampoDoNome estado={estado} />
      <CampoTexto
        rotulo="Código de recuperação"
        name="codigo"
        value={codigo}
        onChange={(e) => setCodigo(e.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        className={estilos.codigo}
        erro={estado?.campos?.codigo}
        ajuda="Um dos códigos que você guardou: 16 letras e números, em quatro grupos. Pode digitar sem os hífens."
      />
      <CampoTexto
        rotulo="Código da verificação em duas etapas"
        name="segundoFator"
        value={segundoFator}
        onChange={(e) => setSegundoFator(e.target.value)}
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
        opcional
        className={estilos.codigo}
        erro={estado?.campos?.segundoFator}
        ajuda="Só se você ativou a verificação em duas etapas: os 6 números do app autenticador ou um dos códigos de reserva guardados ao ativá-la."
      />
      <CampoTexto
        rotulo="Nova senha"
        name="senha"
        type="password"
        autoComplete="new-password"
        minLength={10}
        maxLength={128}
        erro={estado?.campos?.senha}
        ajuda="Pelo menos 10 caracteres. Uma frase com palavras soltas funciona bem."
      />
      <CampoTexto rotulo="Repita a nova senha" name="confirmacao" type="password" autoComplete="new-password" erro={estado?.campos?.confirmacao} />
      <Botao type="submit" largo pendente={pendente} rotuloPendente="Trocando a senha…">
        Trocar a senha
      </Botao>
    </form>
  );
}

export function FormularioDeEscolhaDeNome() {
  const [estado, acao, pendente] = useActionState<EstadoComCodigos, FormData>(escolherNomeDeUsuario, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  if (estado?.codigos) {
    return (
      <TelaDeCodigos
        codigos={estado.codigos}
        usuario={estado.usuario}
        descricao={
          <>
            Nome salvo, e o e-mail saiu da conta. Daqui em diante, você entra com <strong className={estilos.nome}>{estado.usuario}</strong> e a sua
            senha.
          </>
        }
        continuar="/painel"
      />
    );
  }
  return (
    <>
      <header>
        <h1 id="titulo">Escolha seu nome de usuário</h1>
        <p>A MiNetworth não usa mais e-mail. Daqui em diante, você entra com um nome de usuário e a sua senha, e o e-mail sai da conta.</p>
      </header>
      <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
        <Erro estado={estado} />
        <CampoDoNome estado={estado} novo />
        <Botao type="submit" largo pendente={pendente} rotuloPendente="Salvando…">
          Salvar nome
        </Botao>
      </form>
      {/* Toda a área logada traz a conta de volta para cá: num computador dividido, sair precisa estar à mão. */}
      <form action={sair}>
        <Botao type="submit" variante="fantasma" largo>
          Sair e escolher depois
        </Botao>
      </form>
    </>
  );
}

export function FormularioDeVerificacao({ para }: { para?: string }) {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(verificarCodigo, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  // Controlado pelo mesmo motivo dos códigos da recuperação: a recusa não apaga o que foi digitado.
  const [codigo, setCodigo] = useState('');
  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <input type="hidden" name="para" value={para ?? ''} />
      {/* Sem teclado numérico e sem maiúscula automática: o código de reserva mistura letras maiúsculas e
          minúsculas, e o Better Auth o compara exatamente como foi gerado. */}
      <CampoTexto
        rotulo="Código"
        name="codigo"
        value={codigo}
        onChange={(e) => setCodigo(e.target.value)}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="one-time-code"
        maxLength={20}
        className={estilos.codigo}
        erro={estado?.campos?.codigo}
        ajuda="Os 6 números do app autenticador. Sem o celular, use um dos códigos de reserva guardados ao ativar a verificação."
        autoFocus
      />
      <Botao type="submit" largo pendente={pendente} rotuloPendente="Verificando…">
        Verificar
      </Botao>
    </form>
  );
}
