import { autenticacao } from '@/servidor/autenticacao';
import { registrarFalha } from '@/servidor/registro';

// Só GET: os links dos e-mails (confirmação e redefinição de senha). Os formulários usam
// Server Actions, que chamam a API do Better Auth direto e aplicam os limites por e-mail e
// as confirmações (senha, "EXCLUIR"). Um POST aqui abriria /delete-user, /sign-in/email e as
// demais rotas sem essas exigências.
// A instância é criada na primeira requisição para o build não exigir os segredos.

export async function GET(request: Request) {
  try {
    return await autenticacao().handler(request);
  } catch (erro) {
    registrarFalha('api-auth', erro);
    return new Response(null, { status: 500 });
  }
}
