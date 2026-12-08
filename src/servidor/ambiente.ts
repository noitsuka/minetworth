import 'server-only';
import { z } from 'zod';

const LOCAIS = ['localhost', '127.0.0.1', '[::1]'];

const esquema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // Mensagem própria também para a variável ausente: linha vazia vira ausente, e o Zod diria só "Invalid input".
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'DATABASE_URL precisa de uma URL postgres://, como a do .env.exemplo.' }),
    BETTER_AUTH_SECRET: z
      .string('BETTER_AUTH_SECRET é obrigatória: gere um valor com o comando do .env.exemplo.')
      .min(32, 'BETTER_AUTH_SECRET precisa de pelo menos 32 caracteres aleatórios.'),
    BETTER_AUTH_URL: z.url('BETTER_AUTH_URL precisa do endereço da aplicação, como http://localhost:3000.'),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== 'production') return;
    // Em produção o cookie de sessão sai com Secure, e o navegador não o devolve sem HTTPS. (URL
    // inválida já tem o próprio erro: o Zod roda esta checagem mesmo assim.)
    const url = URL.parse(v.BETTER_AUTH_URL);
    if (url && url.protocol !== 'https:' && !LOCAIS.includes(url.hostname)) {
      ctx.addIssue({ code: 'custom', path: ['BETTER_AUTH_URL'], message: 'BETTER_AUTH_URL precisa começar com https:// em produção.' });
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
