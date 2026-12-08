import 'server-only';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ambiente } from './ambiente';
import { consumirTentativa } from './limite-de-taxa';

export type TipoDeEmail = 'confirmacao' | 'cadastro-repetido' | 'redefinicao';

export interface Email {
  tipo: TipoDeEmail;
  para: string;
  assunto: string;
  texto: string;
  html: string;
}

/**
 * aceito: a Resend respondeu 2xx (não quer dizer que chegou à caixa de entrada).
 * recusado: a Resend recusou ou não respondeu a tempo. em-arquivo: gravado em .dados/emails.
 * descartado: não saiu porque o destinatário ou o dia já atingiram o teto.
 */
export type ResultadoDoEnvio = 'aceito' | 'recusado' | 'em-arquivo' | 'descartado';

const DIA = 24 * 60 * 60;
const POR_DESTINATARIO_POR_DIA = 5;
/** O plano gratuito da Resend aceita 100 por dia; a folga cobre um envio manual do painel. */
const POR_DIA_NO_PROVEDOR = 90;

/** A cota da Resend zera à meia-noite UTC: a chave muda junto. */
const chaveDoDia = () => `email:dia:${new Date().toISOString().slice(0, 10)}`;

/** Confirmação e aviso de cadastro repetido dividem a cota: assim, um e-mail com conta e um sem conta gastam igual. */
const chaveDoDestinatario = (email: Email) => `email:${email.tipo === 'redefinicao' ? 'redefinicao' : 'cadastro'}:para:${email.para}`;

/**
 * Envia pela API HTTP da Resend quando RESEND_API_KEY existe. Sem a chave, fora de
 * produção, grava o e-mail em .dados/emails para o desenvolvimento e os testes E2E
 * lerem o link. No log vão o tipo e a resposta do provedor, nunca o endereço nem o link.
 */
export async function enviarEmail(email: Email): Promise<ResultadoDoEnvio> {
  const { RESEND_API_KEY, EMAIL_REMETENTE, NODE_ENV, EMAIL_EM_ARQUIVO_SO_PARA_TESTES } = ambiente();

  if (!(await consumirTentativa(chaveDoDestinatario(email), POR_DESTINATARIO_POR_DIA, DIA))) {
    console.error('[e-mail]', { evento: 'email_descartado_por_limite', tipo: email.tipo, teto: 'destinatario' });
    return 'descartado';
  }

  if (RESEND_API_KEY) {
    if (!(await consumirTentativa(chaveDoDia(), POR_DIA_NO_PROVEDOR, DIA))) {
      console.error('[e-mail]', { evento: 'email_descartado_por_limite', tipo: email.tipo, teto: 'dia' });
      return 'descartado';
    }
    let resposta: Response;
    try {
      resposta = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: EMAIL_REMETENTE, to: [email.para], subject: email.assunto, text: email.texto, html: email.html }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (erro) {
      // Sem resposta não há prova de aceite: para a tela, conta como recusado.
      console.error('[e-mail]', { evento: 'email_sem_resposta', tipo: email.tipo, erro: erro instanceof Error ? erro.name : 'desconhecido' });
      return 'recusado';
    }
    const corpo = (await resposta.json().catch(() => null)) as { id?: unknown; name?: unknown } | null;
    if (resposta.ok) {
      console.info('[e-mail]', { evento: 'email_aceito', tipo: email.tipo, id: typeof corpo?.id === 'string' ? corpo.id : null });
      return 'aceito';
    }
    // Só o "name" (validation_error, daily_quota_exceeded…): o "message" do 403 traz o endereço.
    const nome = typeof corpo?.name === 'string' && /^[a-z_]{1,60}$/.test(corpo.name) ? corpo.name : null;
    console.error('[e-mail]', { evento: 'email_recusado', tipo: email.tipo, status: resposta.status, nome });
    return 'recusado';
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
  return 'em-arquivo';
}

/**
 * Se o teto diário do provedor já foi atingido. Lê a contagem sem somar (peso 0): o limite
 * menos um porque `consumirTentativa` compara a contagem atual, e o próximo envio seria o seguinte.
 */
export async function envioDoDiaEsgotado(): Promise<boolean> {
  if (!ambiente().RESEND_API_KEY) return false;
  return !(await consumirTentativa(chaveDoDia(), POR_DIA_NO_PROVEDOR - 1, DIA, 0));
}

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function montar(tipo: TipoDeEmail, para: string, assunto: string, paragrafos: string[], acao?: { rotulo: string; url: string }): Email {
  const texto = [...paragrafos, ...(acao ? [`${acao.rotulo}: ${acao.url}`] : []), '', 'MiNetworth'].join('\n\n');
  const corpo = paragrafos.map((p) => `<p style="margin:0 0 16px">${escaparHtml(p)}</p>`).join('');
  const botao = acao
    ? `<p style="margin:24px 0"><a href="${escaparHtml(acao.url)}" style="background:#12754e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${escaparHtml(acao.rotulo)}</a></p>
       <p style="margin:0 0 16px;font-size:13px;color:#4f5b55">Se o botão não abrir, copie este endereço no navegador:<br><span style="word-break:break-all">${escaparHtml(acao.url)}</span></p>`
    : '';
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:32px 16px;background:#f4f6f5;font-family:system-ui,sans-serif;color:#131a17;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:32px">${corpo}${botao}
<p style="margin:24px 0 0;font-size:13px;color:#4f5b55">MiNetworth</p></div></body></html>`;
  return { tipo, para, assunto, texto, html };
}

// Sem o nome da conta: ele é digitado por quem cadastra, e o e-mail vai para um endereço que
// ainda não confirmou nada. Com o nome, qualquer pessoa mandaria um texto livre assinado pela MiNetworth.

export function emailDeConfirmacao(para: string, url: string): Email {
  return montar(
    'confirmacao',
    para,
    'Confirme seu e-mail na MiNetworth',
    [
      'Olá.',
      'Para ativar sua conta, confirme que este e-mail é seu. O link vale por 24 horas.',
      'Se você não criou conta na MiNetworth, ignore este e-mail. Sem a confirmação, ninguém entra com este endereço.',
    ],
    { rotulo: 'Confirmar e-mail', url },
  );
}

export function emailDeRedefinicao(para: string, url: string): Email {
  return montar(
    'redefinicao',
    para,
    'Redefinição de senha da MiNetworth',
    [
      'Olá.',
      'Recebemos um pedido para redefinir a sua senha. O link vale por 1 hora e só pode ser usado uma vez.',
      'Se não foi você, ignore este e-mail: sua senha continua a mesma.',
    ],
    { rotulo: 'Criar nova senha', url },
  );
}

export function emailDeCadastroRepetido(para: string, urlEntrar: string): Email {
  return montar(
    'cadastro-repetido',
    para,
    'Tentativa de cadastro com o seu e-mail',
    [
      'Olá.',
      'Alguém tentou criar uma conta na MiNetworth com este e-mail, que já está cadastrado. Nada foi alterado.',
      'Se foi você, entre com a sua senha ou peça uma nova na tela de entrada.',
    ],
    { rotulo: 'Entrar', url: urlEntrar },
  );
}
