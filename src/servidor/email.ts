import 'server-only';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ambiente } from './ambiente';

export interface Email {
  para: string;
  assunto: string;
  texto: string;
  html: string;
}

/**
 * Envia pela API HTTP da Resend quando RESEND_API_KEY existe. Sem a chave, fora de
 * produção, grava o e-mail em .dados/emails para o desenvolvimento e os testes E2E
 * lerem o link de confirmação. Em produção sem a chave, falha. O Better Auth envia depois
 * da resposta (backgroundTasks), então a falha vai para o log em vez de recusar o cadastro.
 */
export async function enviarEmail(email: Email): Promise<void> {
  const { RESEND_API_KEY, EMAIL_REMETENTE, NODE_ENV, EMAIL_EM_ARQUIVO_SO_PARA_TESTES } = ambiente();

  if (RESEND_API_KEY) {
    const resposta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: EMAIL_REMETENTE,
        to: [email.para],
        subject: email.assunto,
        text: email.texto,
        html: email.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resposta.ok) throw new Error(`O provedor de e-mail respondeu HTTP ${resposta.status}.`);
    return;
  }

  // Os testes E2E rodam o build de produção e leem o link de confirmação do arquivo.
  if (NODE_ENV === 'production' && EMAIL_EM_ARQUIVO_SO_PARA_TESTES !== 'sim') {
    throw new Error('RESEND_API_KEY não configurada em produção.');
  }

  const pasta = path.join(process.cwd(), '.dados', 'emails');
  await mkdir(pasta, { recursive: true });
  const arquivo = path.join(pasta, `${Date.now()}-${email.para.replace(/[^a-z0-9@._-]/gi, '_')}.json`);
  await writeFile(arquivo, JSON.stringify(email, null, 2));
  console.info(`[e-mail] "${email.assunto}" gravado em ${arquivo}`);
}

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function montar(para: string, assunto: string, paragrafos: string[], acao?: { rotulo: string; url: string }): Email {
  const texto = [...paragrafos, ...(acao ? [`${acao.rotulo}: ${acao.url}`] : []), '', 'MiNetworth'].join('\n\n');
  const corpo = paragrafos.map((p) => `<p style="margin:0 0 16px">${escaparHtml(p)}</p>`).join('');
  const botao = acao
    ? `<p style="margin:24px 0"><a href="${escaparHtml(acao.url)}" style="background:#12754e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${escaparHtml(acao.rotulo)}</a></p>
       <p style="margin:0 0 16px;font-size:13px;color:#4f5b55">Se o botão não abrir, copie este endereço no navegador:<br><span style="word-break:break-all">${escaparHtml(acao.url)}</span></p>`
    : '';
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:32px 16px;background:#f4f6f5;font-family:system-ui,sans-serif;color:#131a17;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:32px">${corpo}${botao}
<p style="margin:24px 0 0;font-size:13px;color:#4f5b55">MiNetworth</p></div></body></html>`;
  return { para, assunto, texto, html };
}

export function emailDeConfirmacao(para: string, nome: string, url: string): Email {
  return montar(
    para,
    'Confirme seu e-mail na MiNetworth',
    [`Olá, ${nome}.`, 'Para ativar sua conta, confirme que este e-mail é seu. O link vale por 24 horas.'],
    { rotulo: 'Confirmar e-mail', url },
  );
}

export function emailDeRedefinicao(para: string, nome: string, url: string): Email {
  return montar(
    para,
    'Redefinição de senha da MiNetworth',
    [
      `Olá, ${nome}.`,
      'Recebemos um pedido para redefinir a sua senha. O link vale por 1 hora e só pode ser usado uma vez.',
      'Se não foi você, ignore este e-mail: sua senha continua a mesma.',
    ],
    { rotulo: 'Criar nova senha', url },
  );
}

export function emailDeCadastroRepetido(para: string, nome: string, urlEntrar: string): Email {
  return montar(
    para,
    'Tentativa de cadastro com o seu e-mail',
    [
      `Olá, ${nome}.`,
      'Alguém tentou criar uma conta na MiNetworth com este e-mail, que já está cadastrado. Nada foi alterado.',
      'Se foi você, entre com a sua senha ou peça uma nova na tela de entrada.',
    ],
    { rotulo: 'Entrar', url: urlEntrar },
  );
}
