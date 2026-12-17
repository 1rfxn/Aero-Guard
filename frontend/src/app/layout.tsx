import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AeroGuard Winter — Winter Health & Air Quality Companion',
  description:
    'Reliability-first winter air quality, fog, and cold-wave safety companion powered by AWS Serverless & Open-Meteo.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060b16] font-sans text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
