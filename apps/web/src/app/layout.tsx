import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'Twiggy Genie — AI-Native Food Commerce',
  description:
    'Safety-verified AI food ordering powered by a deterministic policy engine, Commerce API, and remote MCP server.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} dark`}>
      <body className="min-h-screen bg-surface-950 font-sans text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
