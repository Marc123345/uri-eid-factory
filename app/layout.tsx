import type { Metadata, Viewport } from 'next';
import { Geist, Mona_Sans } from 'next/font/google';
import './globals.css';
import { preload } from 'react-dom';
import { modelUrl, gzUrl } from '@/lib/models';

const body = Geist({ subsets: ['latin'], variable: '--font-body-face', display: 'swap' });
const heading = Mona_Sans({ subsets: ['latin'], variable: '--font-heading-face', display: 'swap' });

export const metadata: Metadata = {
  title: 'E.I.D Process Floor | From raw diamond to graded powder (concept)',
  description: 'An interactive 3D concept of the E.I.D Ltd process floor: crushing and tumbling, chemical cleaning, nickel coating, mesh sorting, micron and sub-micron grading, and quality control.',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Start the hall model downloading with the JavaScript instead of after it. Same URL and mode as
  // the loader's fetch(), so the loader is handed this response instead of downloading it again.
  preload(gzUrl(modelUrl('plant')), { as: 'fetch', crossOrigin: 'anonymous' });
  return (
    <html lang="en" className={`${body.variable} ${heading.variable}`}>
      <body>{children}</body>
    </html>
  );
}
