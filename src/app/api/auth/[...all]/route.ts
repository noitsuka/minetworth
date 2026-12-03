import { autenticacao } from '@/servidor/autenticacao';

// Rotas do Better Auth: confirmação de e-mail, redefinição de senha, sessão.
// A instância é criada na primeira requisição para o build não exigir os segredos.

export function GET(request: Request) {
  return autenticacao().handler(request);
}

export function POST(request: Request) {
  return autenticacao().handler(request);
}
