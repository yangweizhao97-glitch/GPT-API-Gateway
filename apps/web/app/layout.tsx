import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '多模型 API 中转站',
  description: 'OpenAI-Compatible multi-model API gateway',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}

