import type { Metadata, Viewport } from 'next';
import { Manrope } from 'next/font/google';
import { cookies } from 'next/headers';
import '@/estilos/tokens.css';
import '@/estilos/base.css';
import { AUTOR } from './autor';

const manrope = Manrope({ subsets: ['latin', 'latin-ext'], variable: '--fonte-manrope', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'MiNetworth', template: '%s · MiNetworth' },
  description:
    'Controle financeiro pessoal: contas, cartões e faturas, contas fixas e a projeção do seu saldo dia a dia.',
  applicationName: 'MiNetworth',
  authors: [{ name: AUTOR.nome, url: AUTOR.perfil }],
  formatDetection: { telephone: false, email: false, address: false },
  // Sem título e descrição: o Next copia os de cada página para og:title e og:description.
  openGraph: { type: 'website', locale: 'pt_BR', siteName: 'MiNetworth' },
};

/** O tema fixado em Configurações (cookie gravado por acoes-da-sessao.ts); sem ele, vale o do sistema. */
async function temaFixado() {
  const tema = (await cookies()).get('tema')?.value;
  return tema === 'claro' || tema === 'escuro' ? tema : undefined;
}

// A cor da barra do navegador é o --fundo (tokens.css) do tema que a página mostra.
const FUNDO = { claro: '#f4f6f5', escuro: '#0e1311' } as const;

// Lê o cookie, e não só a mídia: quem fixou o escuro com o sistema claro tinha a barra clara sobre a página escura.
export async function generateViewport(): Promise<Viewport> {
  const tema = await temaFixado();
  return {
    themeColor: tema
      ? FUNDO[tema]
      : [
          { media: '(prefers-color-scheme: light)', color: FUNDO.claro },
          { media: '(prefers-color-scheme: dark)', color: FUNDO.escuro },
        ],
  };
}

export default async function LayoutRaiz({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={manrope.variable} data-tema={await temaFixado()}>
      <body>{children}</body>
    </html>
  );
}
