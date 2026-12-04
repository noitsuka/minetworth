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
  /** Só no E2E: build de produção gravando os e-mails em arquivo. */
  EMAIL_EM_ARQUIVO_SO_PARA_TESTES: z.literal('sim').optional(),
}).refine((v) => v.NODE_ENV !== 'production' || v.RESEND_API_KEY || v.EMAIL_EM_ARQUIVO_SO_PARA_TESTES, {
  // O envio roda em segundo plano: sem a chave, o cadastro pareceria funcionar e nenhum e-mail sairia.
  message: 'RESEND_API_KEY é obrigatória em produção.',
  path: ['RESEND_API_KEY'],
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
