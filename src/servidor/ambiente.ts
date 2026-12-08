import 'server-only';
import { z } from 'zod';

const LOCAIS = ['localhost', '127.0.0.1', '[::1]'];

/** As chaves de teste publicadas pela Cloudflare para o Turnstile: 1x… aprova, 2x… recusa, 3x… diz que o token já foi usado. */
export const CHAVE_DE_TESTE_DO_TURNSTILE = /^[123]x0{20,}[A-F]{2}$/;

const esquema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // Mensagem própria também para a variável ausente: linha vazia vira ausente, e o Zod diria só "Invalid input".
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'DATABASE_URL precisa de uma URL postgres://, como a do .env.exemplo.' }),
    BETTER_AUTH_SECRET: z
      .string('BETTER_AUTH_SECRET é obrigatória: gere um valor com o comando do .env.exemplo.')
      .min(32, 'BETTER_AUTH_SECRET precisa de pelo menos 32 caracteres aleatórios.'),
    // Rotação do segredo pelo Better Auth: "2:novo,1:antigo". Ver docs/SEGURANCA.md, "Troca do segredo". O
    // primeiro assina as sessões e o cookie do navegador reconhecido, e o Better Auth só avisa no log se for curto.
    BETTER_AUTH_SECRETS: z
      .string()
      .optional()
      .refine(
        (valor) => !valor || valor.split(',').every((entrada) => /^\s*\d+\s*:\s*\S{32,}\s*$/.test(entrada)),
        'BETTER_AUTH_SECRETS precisa de entradas "versão:segredo", separadas por vírgula, cada segredo com pelo menos 32 caracteres.',
      ),
    BETTER_AUTH_URL: z.url('BETTER_AUTH_URL precisa do endereço da aplicação, como http://localhost:3000.'),
    RESPONSAVEL_PELOS_DADOS: z.string().trim().optional(),
    EMAIL_DE_PRIVACIDADE: z.email('EMAIL_DE_PRIVACIDADE precisa ser um endereço de e-mail.').optional(),
    // Verificação contra robôs (Cloudflare Turnstile, servidor/desafio.ts). Sem as duas, ninguém passa por ela
    // e todo pedido fica na parte do orçamento de hashes aberta a quem não a resolveu.
    TURNSTILE_SITE_KEY: z.string().trim().optional(),
    TURNSTILE_SECRET_KEY: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.TURNSTILE_SITE_KEY !== !v.TURNSTILE_SECRET_KEY) {
      ctx.addIssue({ code: 'custom', path: ['TURNSTILE_SECRET_KEY'], message: 'TURNSTILE_SITE_KEY e TURNSTILE_SECRET_KEY vão juntas: defina as duas ou nenhuma.' });
    }
    if (v.NODE_ENV !== 'production') return;
    // URL inválida já tem o próprio erro: o Zod roda esta checagem mesmo assim.
    const url = URL.parse(v.BETTER_AUTH_URL);
    if (!url || LOCAIS.includes(url.hostname)) return;
    // Em produção o cookie de sessão sai com Secure, e o navegador não o devolve sem HTTPS.
    if (url.protocol !== 'https:') {
      ctx.addIssue({ code: 'custom', path: ['BETTER_AUTH_URL'], message: 'BETTER_AUTH_URL precisa começar com https:// em produção.' });
    }
    // A LGPD (art. 9º) pede a identidade e o contato do controlador: publicado, o app não sobe sem eles.
    if (!v.RESPONSAVEL_PELOS_DADOS) {
      ctx.addIssue({ code: 'custom', path: ['RESPONSAVEL_PELOS_DADOS'], message: 'RESPONSAVEL_PELOS_DADOS é obrigatória em produção: o nome que a política de privacidade mostra.' });
    }
    if (!v.EMAIL_DE_PRIVACIDADE) {
      ctx.addIssue({ code: 'custom', path: ['EMAIL_DE_PRIVACIDADE'], message: 'EMAIL_DE_PRIVACIDADE é obrigatória em produção: o contato que a política de privacidade mostra.' });
    }
    // Sem a verificação, robôs com muitos IPs esgotam o orçamento de hashes e ninguém entra até a meia-noite.
    // As chaves de teste da Cloudflare aprovam qualquer um: publicadas, dariam a reserva inteira aos robôs.
    for (const nome of ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'] as const) {
      const valor = v[nome];
      if (!valor || CHAVE_DE_TESTE_DO_TURNSTILE.test(valor)) {
        ctx.addIssue({
          code: 'custom',
          path: [nome],
          message: `${nome} é obrigatória em produção e não pode ser uma chave de teste: crie o widget no painel da Cloudflare (docs/IMPLANTACAO.md, seção 3).`,
        });
      }
    }
  });

export type Ambiente = z.infer<typeof esquema>;

/**
 * Valida as variáveis. Linha vazia (`BETTER_AUTH_SECRET=`, como no .env.exemplo) conta como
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

/**
 * Segredo em uso: o primeiro de BETTER_AUTH_SECRETS, quando a rotação está ligada, ou o BETTER_AUTH_SECRET.
 * Os contadores de tentativas e o cookie do navegador reconhecido trocam de chave junto com a rotação; os
 * verificadores dos códigos de recuperação ficam no BETTER_AUTH_SECRET, para os códigos já entregues continuarem valendo.
 */
export function segredoAtual(): string {
  const primeiro = ambiente().BETTER_AUTH_SECRETS?.split(',')[0] ?? '';
  return primeiro.slice(primeiro.indexOf(':') + 1).trim() || ambiente().BETTER_AUTH_SECRET;
}
