'use client';

import Script from 'next/script';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { AcaoDoDesafio, ConfiguracaoDoDesafio } from '@/servidor/desafio';
import estilos from './autenticacao.module.css';

/** A parte da API do Turnstile que o app usa (developers.cloudflare.com/turnstile/get-started/client-side-rendering). */
type Turnstile = {
  render(caixa: HTMLElement, opcoes: Record<string, unknown>): string | undefined;
  reset(id: string): void;
  remove(id: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

// Direto da Cloudflare: a documentação avisa que o api.js deixa de funcionar se passar por proxy ou cache.
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * Verificação contra robôs (Cloudflare Turnstile) num formulário de autenticação. Quase sempre ela não
 * aparece: com `interaction-only`, a Cloudflare só mostra a caixa de marcar quando desconfia do acesso. O
 * token vai no campo `desafio` e vale uma vez, então cada envio já pede o próximo. Quem envia antes de o
 * token chegar espera por ele, até 10 segundos ou o tempo de marcar a caixa. Se a verificação falhar ou não
 * carregar, o formulário segue sem token, e o servidor decide até onde o pedido vai.
 */
export function useDesafio(configuracao: ConfiguracaoDoDesafio, acao: AcaoDoDesafio) {
  const chave = configuracao?.chave;
  const caixa = useRef<HTMLDivElement>(null);
  const widget = useRef<string | undefined>(undefined);
  const falhou = useRef(false);
  const esperando = useRef<HTMLFormElement | null>(null);
  const prazo = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [carregado, setCarregado] = useState(false);
  const [token, setToken] = useState('');
  const [interativo, setInterativo] = useState(false);
  const [aguardando, setAguardando] = useState(false);

  const enviarOQueEsperava = useCallback(() => {
    const formulario = esperando.current;
    if (!formulario) return;
    esperando.current = null;
    clearTimeout(prazo.current);
    setAguardando(false);
    formulario.requestSubmit();
  }, []);

  const desistir = useCallback(() => {
    falhou.current = true;
    enviarOQueEsperava();
  }, [enviarOQueEsperava]);

  // O <Script> avisa quando o api.js carregou, inclusive se ele já veio de outra tela.
  useEffect(() => {
    if (!carregado || !chave || !caixa.current || !window.turnstile) return;
    // Segue o tema fixado em Configurações; sem ele, o do sistema, como o resto do app.
    const tema = document.documentElement.dataset.tema;
    const id = window.turnstile.render(caixa.current, {
      sitekey: chave,
      action: acao,
      appearance: 'interaction-only',
      theme: tema === 'claro' ? 'light' : tema === 'escuro' ? 'dark' : 'auto',
      language: 'pt-br',
      size: 'flexible',
      'response-field': false,
      callback: (valor: string) => {
        falhou.current = false;
        // O campo escondido precisa do token antes do envio que estava esperando por ele.
        flushSync(() => setToken(valor));
        enviarOQueEsperava();
      },
      'expired-callback': () => setToken(''),
      'error-callback': desistir,
      'unsupported-callback': desistir,
      'before-interactive-callback': () => {
        clearTimeout(prazo.current);
        setInterativo(true);
      },
      'after-interactive-callback': () => setInterativo(false),
    });
    widget.current = id;
    return () => {
      clearTimeout(prazo.current);
      if (id) window.turnstile?.remove(id);
      widget.current = undefined;
    };
  }, [carregado, chave, acao, enviarOQueEsperava, desistir]);

  function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    if (!configuracao) return;
    if (token) {
      // Este envio leva o token, que vale uma vez: o widget já começa a buscar o próximo.
      setToken('');
      if (widget.current) window.turnstile?.reset(widget.current);
      return;
    }
    if (falhou.current) return;
    evento.preventDefault();
    esperando.current = evento.currentTarget;
    setAguardando(true);
    if (!interativo) prazo.current = setTimeout(desistir, 10_000);
  }

  const campos = configuracao && (
    <>
      <Script src={SCRIPT} nonce={configuracao.nonce} onReady={() => setCarregado(true)} onError={desistir} />
      <input type="hidden" name="desafio" value={token} />
      <div ref={caixa} className={estilos.desafio} data-visivel={interativo || undefined} />
      <p role="status" className="so-leitor">
        {interativo ? 'Marque a caixa da verificação contra robôs, acima do botão, para continuar.' : ''}
      </p>
    </>
  );
  return { campos, aoEnviar, aguardando };
}
