import fs from 'fs';
import path from 'path';
import { resolveLocale } from './consent';
import { translateDoc } from './messages';

export const BRAND = 'Unicis.Tech';
export const SITE_URL = 'https://www.unicis.tech/';
export const PLATFORM_URL = 'https://www.unicis.tech/platform/';
export const LOGO_PUBLIC_PATH = '/unicis-platform-logo-hor-cropped.png';
export const LOGO_SIZE = { width: 783, height: 218 };

export type ExportBranding = {
  poweredBy: string;
  tagline: string;
  learnMore: string;
  brand: string;
  siteUrl: string;
  platformUrl: string;
  /** PNG bytes of the Unicis Platform logo; null if the file is unavailable. */
  logo: Buffer | null;
  logoSize: { width: number; height: number };
};

let logoCache: Buffer | null | undefined;
const loadLogo = () => {
  if (logoCache !== undefined) return logoCache;
  try {
    logoCache = fs.readFileSync(
      path.join(process.cwd(), 'public', LOGO_PUBLIC_PATH)
    );
  } catch {
    logoCache = null;
  }
  return logoCache;
};

/** "Powered by <logo> | tagline Learn more" for the footer of every export format. */
export const getExportBranding = (
  language: string | null | undefined
): ExportBranding => {
  const locale = resolveLocale(language);
  return {
    poweredBy: translateDoc(locale, 'branding.powered-by'),
    tagline: translateDoc(locale, 'branding.tagline'),
    learnMore: translateDoc(locale, 'branding.learn-more'),
    brand: BRAND,
    siteUrl: SITE_URL,
    platformUrl: PLATFORM_URL,
    logo: loadLogo(),
    logoSize: LOGO_SIZE,
  };
};
