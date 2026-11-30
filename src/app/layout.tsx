import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/atkinson-hyperlegible-next';
import './globals.css';
import RegisterSw from '@/components/RegisterSw/RegisterSw';

export const metadata: Metadata = {
  title: 'NearStop',
  description: 'Which bus stops near you also get you close to where you are going, and is it really coming?',
  applicationName: 'NearStop',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f1f3f6' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0e13' },
  ],
};

// Static, user-independent string: applies the saved theme before first paint so night mode never flashes white.
const THEME_SCRIPT = `try{var t=localStorage.getItem('nearstop.theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {children}
        <RegisterSw />
      </body>
    </html>
  );
}
