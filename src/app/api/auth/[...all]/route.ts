import { autenticacao } from '@/servidor/autenticacao';
import { registrarFalha } from '@/servidor/registro';

// Só os links dos e-mails, por GET: confirmação (/verify-email) e redefinição de senha
// (/reset-password/<token>). Os formulários usam Server Actions, que chamam a API do Better Auth
// direto e aplicam os limites por e-mail e as confirmações (senha, "EXCLUIR"). Um POST aqui abriria
// /delete-user, /sign-in/email e as demais rotas sem essas exigências; os outros GET, como
// /get-session e /list-sessions, entregariam o token da sessão ao JavaScript da página.
// A instância é criada na primeira requisição para o build não exigir os segredos.

export async function GET(request: Request) {
  const { pathname } = new URL(request.url);
  if (pathname !== '/api/auth/verify-email' && !pathname.startsWith('/api/auth/reset-password/')) return new Response(null, { status: 404 });
  try {
    return await autenticacao().handler(request);
  } catch (erro) {
    registrarFalha('api-auth', erro);
    return new Response(null, { status: 500 });
  }
}
