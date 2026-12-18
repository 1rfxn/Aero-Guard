import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AeroGuard — Winter Air & Health Monitor',
  description:
    'Clinical-grade winter air quality, visibility, and cold-wave health guidance powered by Open-Meteo and AWS Serverless.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F8FAFC] font-sans text-[#0F172A] antialiased">
        {children}
      </body>
    </html>
  );
}
