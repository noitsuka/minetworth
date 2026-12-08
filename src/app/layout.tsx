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
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f6f5' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1311' },
  ],
};

export default async function LayoutRaiz({ children }: { children: React.ReactNode }) {
  const tema = (await cookies()).get('tema')?.value;
  return (
    <html lang="pt-BR" className={manrope.variable} data-tema={tema === 'claro' || tema === 'escuro' ? tema : undefined}>
      <body>{children}</body>
    </html>
  );
}
