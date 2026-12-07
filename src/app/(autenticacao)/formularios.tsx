'use client';

import { MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoTexto } from '@/componentes/campos';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { criarConta, entrar, type EstadoDaAutenticacao, pedirNovaSenha, redefinirSenha, verificarCodigo } from './acoes';
import estilos from './autenticacao.module.css';

const recusado = (estado: EstadoDaAutenticacao) => Boolean(estado?.erro || estado?.campos);

function Enviado({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div role="status" className={estilos.formulario}>
      <MailCheck aria-hidden className={estilos.iconeEnviado} />
      <h2>{titulo}</h2>
      <p>{children}</p>
    </div>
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

export function FormularioDeCadastro() {
  const [estado, acao, pendente] = useActionState<EstadoDaAutenticacao, FormData>(criarConta, null);
  const formulario = useFocoNoErro(estado, recusado(estado));
  if (estado?.enviadoPara) {
    return (
      <Enviado titulo="Confira seu e-mail">
        Enviamos um link para <strong>{estado.enviadoPara}</strong>. Abra o e-mail e confirme o endereço para ativar a conta. O link vale por 24 horas.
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
        Se existir uma conta com <strong>{estado.enviadoPara}</strong>, enviamos um link para criar uma nova senha. Ele vale por 1 hora.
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
