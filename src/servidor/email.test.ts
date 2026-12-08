import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBancoDeTeste } from './banco/banco-de-teste';
import { limiteDeTaxa } from './banco/esquema';
import type { Banco } from './banco/transacao';
import { emailDeCadastroRepetido, emailDeConfirmacao, emailDeRedefinicao, enviarEmail, envioDoDiaEsgotado } from './email';

// O ramo da Resend, com o fetch simulado nas respostas que ela documenta, e os tetos de envio
// contra um Postgres de verdade (PGlite), com o mesmo SQL de consumirTentativa.
const bd = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  vi.stubEnv('RESEND_API_KEY', 're_chave_falsa');
  vi.stubEnv('EMAIL_REMETENTE', 'MiNetworth <nao-responda@avisos.exemplo.com.br>');
  return { atual: undefined as unknown };
});
vi.mock('./banco/cliente', () => ({ banco: () => bd.atual }));

let banco: Banco;
let encerrar: () => Promise<void>;
let n = 0;
const endereco = () => `pessoa-${n++}@exemplo.test`;
const URL_DO_LINK = 'http://localhost:3000/api/auth/verify-email?token=abc';

const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

let fetchSimulado: ReturnType<typeof vi.fn>;
let logs: unknown[][];

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  bd.atual = banco;
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await encerrar();
});
beforeEach(async () => {
  await banco.execute(sql`delete from limite_de_taxa`);
  fetchSimulado = vi.fn(async () => resposta(200, { id: 'id-da-resend' }));
  vi.stubGlobal('fetch', fetchSimulado);
  logs = [];
  for (const nivel of ['info', 'warn', 'error'] as const) vi.spyOn(console, nivel).mockImplementation((...a) => void logs.push(a));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('envio pela Resend', () => {
  it('aceite: devolve "aceito" e registra o tipo e o id, sem endereço nem link', async () => {
    const para = endereco();
    expect(await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK))).toBe('aceito');

    const [url, pedido] = fetchSimulado.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(pedido.body as string)).toMatchObject({ from: 'MiNetworth <nao-responda@avisos.exemplo.com.br>', to: [para] });
    expect(logs).toContainEqual(['[e-mail]', { evento: 'email_aceito', tipo: 'confirmacao', id: 'id-da-resend' }]);
    expect(JSON.stringify(logs)).not.toContain(para);
    expect(JSON.stringify(logs)).not.toContain('token=');
  });

  it('recusa 403: devolve "recusado" e registra o name, nunca o message com o endereço', async () => {
    const para = endereco();
    fetchSimulado.mockResolvedValueOnce(
      resposta(403, { statusCode: 403, name: 'validation_error', message: `You can only send testing emails to your own email address (${para}).` }),
    );
    expect(await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK))).toBe('recusado');
    expect(logs).toContainEqual(['[e-mail]', { evento: 'email_recusado', tipo: 'confirmacao', status: 403, nome: 'validation_error' }]);
    expect(JSON.stringify(logs)).not.toContain(para);
  });

  it('cota da Resend esgotada (429): devolve "recusado" com o motivo', async () => {
    fetchSimulado.mockResolvedValueOnce(resposta(429, { statusCode: 429, name: 'daily_quota_exceeded', message: 'You have reached your daily email sending quota.' }));
    expect(await enviarEmail(emailDeRedefinicao(endereco(), URL_DO_LINK))).toBe('recusado');
    expect(logs).toContainEqual(['[e-mail]', { evento: 'email_recusado', tipo: 'redefinicao', status: 429, nome: 'daily_quota_exceeded' }]);
  });

  it('"name" fora do formato vira null no log', async () => {
    fetchSimulado.mockResolvedValueOnce(resposta(422, { name: 'Erro com fulano@exemplo.test' }));
    expect(await enviarEmail(emailDeConfirmacao(endereco(), URL_DO_LINK))).toBe('recusado');
    expect(logs).toContainEqual(['[e-mail]', { evento: 'email_recusado', tipo: 'confirmacao', status: 422, nome: null }]);
  });

  it('sem resposta (tempo esgotado ou rede): conta como recusado', async () => {
    fetchSimulado.mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'));
    expect(await enviarEmail(emailDeConfirmacao(endereco(), URL_DO_LINK))).toBe('recusado');
    expect(logs).toContainEqual(['[e-mail]', { evento: 'email_sem_resposta', tipo: 'confirmacao', erro: 'TimeoutError' }]);
  });
});

describe('tetos de envio', () => {
  it('confirmação e aviso de cadastro repetido dividem 5 envios por dia para o mesmo endereço', async () => {
    const para = endereco();
    for (let i = 0; i < 3; i++) expect(await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK))).toBe('aceito');
    for (let i = 0; i < 2; i++) expect(await enviarEmail(emailDeCadastroRepetido(para, 'http://localhost:3000/entrar'))).toBe('aceito');
    expect(await enviarEmail(emailDeCadastroRepetido(para, 'http://localhost:3000/entrar'))).toBe('descartado');
    expect(await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK))).toBe('descartado');
    expect(fetchSimulado).toHaveBeenCalledTimes(5);
    expect(logs).toContainEqual(['[e-mail]', { evento: 'email_descartado_por_limite', tipo: 'confirmacao', teto: 'destinatario' }]);
  });

  it('a redefinição de senha tem cota própria, e outro endereço não é afetado', async () => {
    const para = endereco();
    for (let i = 0; i < 5; i++) await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK));
    for (let i = 0; i < 5; i++) expect(await enviarEmail(emailDeRedefinicao(para, URL_DO_LINK))).toBe('aceito');
    expect(await enviarEmail(emailDeRedefinicao(para, URL_DO_LINK))).toBe('descartado');
    expect(await enviarEmail(emailDeConfirmacao(endereco(), URL_DO_LINK))).toBe('aceito');
  });

  it('o teto por destinatário volta depois de 24 horas', async () => {
    const para = endereco();
    for (let i = 0; i < 5; i++) await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK));
    expect(await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK))).toBe('descartado');
    // A janela é medida pelo relógio do Postgres: volta o início dela em vez de adiantar o do teste.
    await banco.execute(sql`update limite_de_taxa set janela_iniciada_em = now() - interval '25 hours'`);
    expect(await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK))).toBe('aceito');
  });

  it('o banco guarda contagens com chave em HMAC, sem o endereço', async () => {
    const para = endereco();
    await enviarEmail(emailDeConfirmacao(para, URL_DO_LINK));
    const linhas = await banco.select({ chave: limiteDeTaxa.chave }).from(limiteDeTaxa);
    expect(linhas.length).toBeGreaterThan(0);
    for (const { chave } of linhas) expect(chave).not.toContain('@');
  });

  it('teto diário de 90 envios pela Resend, que zera à meia-noite UTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T20:00:00Z'));
    for (let i = 0; i < 89; i++) expect(await enviarEmail(emailDeConfirmacao(endereco(), URL_DO_LINK))).toBe('aceito');
    expect(await envioDoDiaEsgotado()).toBe(false);
    expect(await enviarEmail(emailDeConfirmacao(endereco(), URL_DO_LINK))).toBe('aceito');
    expect(await envioDoDiaEsgotado()).toBe(true);

    expect(await enviarEmail(emailDeConfirmacao(endereco(), URL_DO_LINK))).toBe('descartado');
    expect(fetchSimulado).toHaveBeenCalledTimes(90);
    expect(logs).toContainEqual(['[e-mail]', { evento: 'email_descartado_por_limite', tipo: 'confirmacao', teto: 'dia' }]);

    vi.setSystemTime(new Date('2026-12-08T00:00:01Z'));
    expect(await envioDoDiaEsgotado()).toBe(false);
    expect(await enviarEmail(emailDeConfirmacao(endereco(), URL_DO_LINK))).toBe('aceito');
  });
});

describe('modelos de e-mail', () => {
  it('nenhum dos três leva o nome da conta, e cada um diz o próprio tipo', () => {
    const modelos = [
      emailDeConfirmacao('a@exemplo.test', URL_DO_LINK),
      emailDeRedefinicao('a@exemplo.test', URL_DO_LINK),
      emailDeCadastroRepetido('a@exemplo.test', 'http://localhost:3000/entrar'),
    ];
    expect(modelos.map((m) => m.tipo)).toEqual(['confirmacao', 'redefinicao', 'cadastro-repetido']);
    for (const m of modelos) {
      expect(m.texto.split('\n')[0]).toBe('Olá.');
      expect(m.html).toContain('>Olá.</p>');
    }
  });
});
