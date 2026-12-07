import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Diamond Kinetics Telemetry Hub',
  description: 'Next.js dashboard and server integration for Diamond Kinetics batting and pitching sessions.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
