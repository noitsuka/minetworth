import { getSessionCookie } from 'better-auth/cookies';
import { type NextRequest, NextResponse } from 'next/server';

const AREA_LOGADA = [
  '/painel',
  '/lancamentos',
  '/contas',
  '/cartoes',
  '/contas-fixas',
  '/planejamento',
  '/calendario',
  '/projecao',
  '/relatorios',
  '/configuracoes',
  '/boas-vindas',
];

// A verificação contra robôs (Cloudflare Turnstile) carrega o api.js e abre um iframe deste domínio. Vale em
// todas as páginas: quem chega a Entrar pela navegação do próprio app continua com a CSP da primeira página.
const TURNSTILE = 'https://challenges.cloudflare.com';

function politicaDeConteudo(nonce: string): string {
  const desenvolvimento = process.env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    // O domínio só conta em navegadores sem 'strict-dynamic'; nos outros, o api.js entra pelo nonce.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${TURNSTILE}${desenvolvimento ? " 'unsafe-eval'" : ''}`,
    `frame-src ${TURNSTILE}`,
    // Atributos style carregam variáveis CSS calculadas (largura de barra, cor de categoria).
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(desenvolvimento ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/**
 * Duas tarefas, nenhuma de autorização:
 * 1. gerar o nonce da CSP de cada página;
 * 2. mandar para a entrada quem chega à área logada sem cookie de sessão, antes de
 *    renderizar à toa. A checagem que vale é a de cada página e Server Action
 *    (obterContexto), porque o cookie pode existir e estar expirado ou revogado.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (AREA_LOGADA.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !getSessionCookie(request, { cookiePrefix: 'minetworth' })) {
    const entrar = new URL('/entrar', request.url);
    entrar.searchParams.set('para', `${pathname}${search}`);
    return NextResponse.redirect(entrar);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const politica = politicaDeConteudo(nonce);
  const cabecalhos = new Headers(request.headers);
  cabecalhos.set('x-nonce', nonce);
  cabecalhos.set('Content-Security-Policy', politica);

  const resposta = NextResponse.next({ request: { headers: cabecalhos } });
  resposta.headers.set('Content-Security-Policy', politica);
  return resposta;
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|favicon.ico|icone|capturas|robots.txt).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
