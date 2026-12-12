import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import './globals.css';

const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-inter' });

export const metadata: Metadata = { metadataBase: new URL('https://usepostai.vercel.app'), title: 'postAI', robots: { index: false, follow: false },
  // O painel tem tema escuro próprio; a meta desliga o Dark Reader, que reescreve os <svg> e quebra a hidratação.
  other: { 'darkreader-lock': '' } };
export const viewport: Viewport = { themeColor: '#2F6BFF' };

// Tema escolhido vem do cookie já no HTML do servidor (sem script, sem piscar); sem cookie, o CSS segue o sistema.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const tema = (await cookies()).get('postai-tema')?.value;
  return (
    <html lang="pt-BR" className={inter.variable} data-theme={tema === 'dark' || tema === 'light' ? tema : undefined} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
