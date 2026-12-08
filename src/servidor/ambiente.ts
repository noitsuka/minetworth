import 'server-only';
import { z } from 'zod';

const LOCAIS = ['localhost', '127.0.0.1', '[::1]'];

/** Domínios que nenhum provedor entrega: reservados para teste (RFC 2606), da Vercel, de teste da Resend e o exemplo do .env.exemplo. */
const REMETENTE_QUE_NAO_ENTREGA = /(\.|^)(localhost|test|invalid|example|example\.(com|net|org)|resend\.dev|vercel\.app)$|seu-dominio/;

const esquema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // Mensagem própria também para a variável ausente: linha vazia vira ausente, e o Zod diria só "Invalid input".
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'DATABASE_URL precisa de uma URL postgres://, como a do .env.exemplo.' }),
    BETTER_AUTH_SECRET: z
      .string('BETTER_AUTH_SECRET é obrigatória: gere um valor com o comando do .env.exemplo.')
      .min(32, 'BETTER_AUTH_SECRET precisa de pelo menos 32 caracteres aleatórios.'),
    BETTER_AUTH_URL: z.url('BETTER_AUTH_URL precisa do endereço da aplicação, como http://localhost:3000.'),
    /** Sem chave, os e-mails são gravados em .dados/emails (só fora de produção). */
    RESEND_API_KEY: z.string().optional(),
    EMAIL_REMETENTE: z.string().min(3).optional(),
    /** Só no E2E: build de produção gravando os e-mails em arquivo. */
    EMAIL_EM_ARQUIVO_SO_PARA_TESTES: z.literal('sim').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== 'production') return;
    const problema = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    // Sem a chave, o cadastro pareceria funcionar e nenhum e-mail sairia.
    if (!v.RESEND_API_KEY && !v.EMAIL_EM_ARQUIVO_SO_PARA_TESTES) problema('RESEND_API_KEY', 'RESEND_API_KEY é obrigatória em produção.');
    if (v.RESEND_API_KEY) {
      const dominio = v.EMAIL_REMETENTE?.match(/@([^\s<>@]+)>?\s*$/)?.[1]?.toLowerCase();
      if (!dominio) problema('EMAIL_REMETENTE', 'Com RESEND_API_KEY em produção, defina EMAIL_REMETENTE, no formato "MiNetworth <nao-responda@seu.dominio>".');
      else if (REMETENTE_QUE_NAO_ENTREGA.test(dominio)) problema('EMAIL_REMETENTE', `A Resend não entrega e-mails de ${dominio}. Use um domínio próprio verificado na Resend.`);
    }
    // Os links dos e-mails levam tokens: sem HTTPS, eles passam em texto claro. (URL inválida já
    // tem o próprio erro: o Zod roda esta checagem mesmo assim.)
    const url = URL.parse(v.BETTER_AUTH_URL);
    if (url && url.protocol !== 'https:' && !LOCAIS.includes(url.hostname)) problema('BETTER_AUTH_URL', 'BETTER_AUTH_URL precisa começar com https:// em produção.');
  })
  .transform((v) => ({ ...v, EMAIL_REMETENTE: v.EMAIL_REMETENTE ?? 'MiNetworth <nao-responda@minetworth.localhost>' }));

export type Ambiente = z.infer<typeof esquema>;

/**
 * Valida as variáveis. Linha vazia (`RESEND_API_KEY=`, como no .env.exemplo) conta como
 * ausente: é assim que o dotenv entrega uma variável copiada sem valor.
 */
export function lerAmbiente(variaveis: Record<string, string | undefined>): Ambiente {
  const resultado = esquema.safeParse(Object.fromEntries(Object.entries(variaveis).filter(([, valor]) => valor !== '')));
  if (!resultado.success) {
    const problemas = resultado.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuração inválida:\n${problemas}`);
  }
  return resultado.data;
}

let validado: Ambiente | undefined;

/**
 * Variáveis de ambiente validadas na primeira leitura, não na importação: o `next build`
 * importa os módulos do servidor sem acesso aos segredos de produção.
 */
export function ambiente(): Ambiente {
  validado ??= lerAmbiente(process.env);
  return validado;
}
