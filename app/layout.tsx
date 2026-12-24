import type { Metadata, Viewport } from 'next';
import { Geist, Mona_Sans } from 'next/font/google';
import './globals.css';

const body = Geist({ subsets: ['latin'], variable: '--font-body-face', display: 'swap' });
const heading = Mona_Sans({ subsets: ['latin'], variable: '--font-heading-face', display: 'swap' });

export const metadata: Metadata = {
  title: 'E.I.D Process Floor | From raw diamond to graded powder (concept)',
  description: 'An interactive 3D concept of the E.I.D Ltd process floor: crushing and tumbling, chemical cleaning, nickel coating, mesh sorting, micron and sub-micron grading, and quality control.',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${heading.variable}`} suppressHydrationWarning>
      <head>
        {/* ?embed=1: the tour runs inside the E.I.D site's overlay, which has its
            own bar and Close button, so the tour's own header is hidden. Set
            before first paint so the header never flashes. */}
        <script dangerouslySetInnerHTML={{ __html: "if(/[?&]embed=1\\b/.test(location.search))document.documentElement.classList.add('embed')" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
