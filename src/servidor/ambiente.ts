import 'server-only';
import { z } from 'zod';

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET precisa de pelo menos 32 caracteres aleatórios.'),
  BETTER_AUTH_URL: z.url(),
  /** Sem chave, os e-mails são gravados em .dados/emails (só fora de produção). */
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_REMETENTE: z.string().min(3).default('MiNetworth <nao-responda@minetworth.localhost>'),
});

export type Ambiente = z.infer<typeof esquema>;

let validado: Ambiente | undefined;

/**
 * Variáveis de ambiente validadas na primeira leitura, não na importação: o `next build`
 * importa os módulos do servidor sem acesso aos segredos de produção.
 */
export function ambiente(): Ambiente {
  if (!validado) {
    const resultado = esquema.safeParse(process.env);
    if (!resultado.success) {
      const problemas = resultado.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Configuração inválida:\n${problemas}`);
    }
    validado = resultado.data;
  }
  return validado;
}
