'use client';

import { MailCheck, MailX } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoTexto } from '@/componentes/campos';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { criarConta, entrar, type EstadoDaAutenticacao, pedirNovaSenha, redefinirSenha, verificarCodigo } from './acoes';
import estilos from './autenticacao.module.css';

const recusado = (estado: EstadoDaAutenticacao) => Boolean(estado?.erro || estado?.campos);

function Enviado({ titulo, falhou, children }: { titulo: string; falhou?: boolean; children: React.ReactNode }) {
  const Icone = falhou ? MailX : MailCheck;
  const cabecalho = useRef<HTMLHeadingElement>(null);
  // O formulário some com o envio e o foco cairia no <body>: pelo título, o teclado continua daqui até as ações da tela.
  useEffect(() => cabecalho.current?.focus(), []);
  return (
    <div role={falhou ? 'alert' : 'status'} className={`${estilos.formulario} ${estilos.resultado}`}>
      <Icone aria-hidden className={falhou ? estilos.iconeFalhou : estilos.iconeEnviado} />
      <h2 ref={cabecalho} tabIndex={-1}>
        {titulo}
      </h2>
      {children}
    </div>
  );
}

/** Só sem RESEND_API_KEY (desenvolvimento e E2E): quem testa procura o e-mail na caixa de entrada, e ele está num arquivo. */
function AvisoLocal({ para }: { para?: string }) {
  return (
    <p>
      Ambiente local: nenhum e-mail sai deste computador.{' '}
      {para ? (
        <>
          A mensagem para <strong>{para}</strong> foi gravada em <code>.dados/emails</code>.
        </>
      ) : (
        <>
          {/* Na recuperação, sem conta nada é gravado. */}
          Se houver conta, a mensagem fica em <code>.dados/emails</code>.
        </>
      )}
    </p>
  );
}

export function FormularioDeEntrada({ para }: { para?: string }) {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(entrar, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
      {estado?.erro && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro}
        </Aviso>
      )}
      <input type="hidden" name="para" value={para ?? ''} />
      <CampoTexto rotulo="E-mail" name="email" type="email" autoComplete="email" defaultValue={estado?.email} erro={estado?.campos?.email} autoFocus />
      <CampoTexto rotulo="Senha" name="senha" type="password" autoComplete="current-password" erro={estado?.campos?.senha} />
      <div className={estilos.linha}>
        <CaixaDeMarcacao rotulo="Manter conectado" name="lembrar" defaultChecked={estado?.lembrar ?? true} />
        <Link href="/recuperar-senha">Esqueci a senha</Link>
      </div>
      <Botao type="submit" largo pendente={pendente} rotuloPendente="Entrando…">
        Entrar
      </Botao>
    </form>
  );
}

/** A chave remonta o formulário vazio quando a pessoa quer trocar o e-mail digitado. */
export function FormularioDeCadastro() {
  const [tentativa, setTentativa] = useState(0);
  return <Cadastro key={tentativa} recomecar={() => setTentativa((n) => n + 1)} />;
}

// Os textos valem para e-mail novo e para e-mail já cadastrado, que recebe um aviso em vez do
// link de confirmação: a tela não pode dizer qual dos dois aconteceu.
function Cadastro({ recomecar }: { recomecar: () => void }) {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(criarConta, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  if (estado?.enviadoPara) {
    const para = <strong>{estado.enviadoPara}</strong>;
    const outroEmail = (
      <p className={estilos.rodape}>
        Digitou o e-mail errado?{' '}
        <button type="button" className={estilos.botaoDeTexto} onClick={recomecar}>
          Criar conta com outro e-mail
        </button>
      </p>
    );
    if (estado.envio === 'falhou') {
      return (
        <Enviado titulo="O e-mail não saiu" falhou>
          <p>Não conseguimos enviar a mensagem para {para} agora.</p>
          <p>
            Tente mais tarde pela tela <Link href="/entrar">Entrar</Link>, com este e-mail e a senha que você escolheu. Se o endereço ainda não estiver
            confirmado, ela manda um novo link.
          </p>
          {outroEmail}
        </Enviado>
      );
    }
    return (
      <Enviado titulo="Confira seu e-mail">
        {estado.envio === 'em-arquivo' ? (
          <AvisoLocal para={estado.enviadoPara} />
        ) : (
          <>
            <p>O serviço de e-mail aceitou uma mensagem para {para}. Abra a mensagem para continuar.</p>
            <p>
              Ela costuma chegar em poucos minutos. Se não aparecer, olhe a pasta de spam. O aceite não garante a chegada, porque o provedor de quem recebe
              ainda pode atrasar ou bloquear a mensagem.
            </p>
            <p className={estilos.rodape}>
              Não chegou? <Link href="/entrar">Entre com seu e-mail e senha</Link> para receber outro link.
            </p>
          </>
        )}
        {outroEmail}
      </Enviado>
    );
  }
  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
      {estado?.erro && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro}
        </Aviso>
      )}
      <CampoTexto
        rotulo="Como quer ser chamado"
        name="nome"
        autoComplete="given-name"
        maxLength={60}
        defaultValue={estado?.nome}
        erro={estado?.campos?.nome}
        autoFocus
      />
      <CampoTexto rotulo="E-mail" name="email" type="email" autoComplete="email" defaultValue={estado?.email} erro={estado?.campos?.email} />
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
      <CaixaDeMarcacao
        name="termos"
        defaultChecked={estado?.termos}
        erro={estado?.campos?.termos}
        rotulo={
          <>
            {/* Em nova aba: na mesma, a volta apagaria o que já foi digitado. */}
            Li e aceito os{' '}
            <Link href="/termos" target="_blank">
              termos de uso<span className="so-leitor"> (abre em nova aba)</span>
            </Link>{' '}
            e a{' '}
            <Link href="/privacidade" target="_blank">
              política de privacidade<span className="so-leitor"> (abre em nova aba)</span>
            </Link>
            .
          </>
        }
      />
      <Botao type="submit" largo pendente={pendente} rotuloPendente="Criando conta…">
        Criar conta
      </Botao>
    </form>
  );
}

export function FormularioDeRecuperacao() {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(pedirNovaSenha, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  if (estado?.enviadoPara) {
    return (
      <Enviado titulo="Confira seu e-mail">
        <p>
          Se houver uma conta com <strong>{estado.enviadoPara}</strong>, pedimos o envio de um link para criar uma nova senha. Ele vale por 1 hora.
        </p>
        <p>Esta tela não confirma se a conta existe nem se o e-mail saiu, para não revelar quem tem conta. Se nada chegar em alguns minutos, olhe o spam e peça de novo.</p>
        {estado.envio === 'em-arquivo' && <AvisoLocal />}
      </Enviado>
    );
  }
  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
      {estado?.erro && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro}
        </Aviso>
      )}
      <CampoTexto rotulo="E-mail da conta" name="email" type="email" autoComplete="email" defaultValue={estado?.email} erro={estado?.campos?.email} autoFocus />
      <Botao type="submit" largo pendente={pendente} rotuloPendente="Enviando…">
        Enviar link
      </Botao>
    </form>
  );
}

export function FormularioDeNovaSenha({ token }: { token: string }) {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(redefinirSenha, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
      {estado?.erro && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro} <Link href="/recuperar-senha">Pedir novo link</Link>
        </Aviso>
      )}
      <input type="hidden" name="token" value={token} />
      <CampoTexto rotulo="Nova senha" name="senha" type="password" autoComplete="new-password" minLength={10} maxLength={128} erro={estado?.campos?.senha} autoFocus />
      <CampoTexto rotulo="Repita a nova senha" name="confirmacao" type="password" autoComplete="new-password" erro={estado?.campos?.confirmacao} />
      <Botao type="submit" largo pendente={pendente} rotuloPendente="Salvando…">
        Salvar nova senha
      </Botao>
    </form>
  );
}

export function FormularioDeVerificacao({ para }: { para?: string }) {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(verificarCodigo, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
      {estado?.erro && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro}
        </Aviso>
      )}
      <input type="hidden" name="para" value={para ?? ''} />
      <CampoTexto
        rotulo="Código"
        name="codigo"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={20}
        erro={estado?.campos?.codigo}
        ajuda="Os 6 números do app autenticador. Sem o celular, use um código de recuperação."
        autoFocus
      />
      <Botao type="submit" largo pendente={pendente} rotuloPendente="Verificando…">
        Verificar
      </Botao>
    </form>
  );
}
