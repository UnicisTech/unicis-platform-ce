import {
  buildConsentText,
  getPrivacyNotice,
  resolveLocale,
} from '@/lib/documentation/consent';
import { scrubTokenUrl, scrubSentryEvent } from '@/lib/documentation/scrub';
import { translateDoc } from '@/lib/documentation/messages';

describe('consent text (spec 7.2, 13)', () => {
  it('names the document and version in every locale', () => {
    for (const locale of ['en', 'fr', 'de', 'es', 'it', 'ja', 'pt']) {
      const text = buildConsentText(locale, 'Security Policy', 3);
      expect(text).toContain('Security Policy');
      expect(text).toContain('3');
      expect(getPrivacyNotice(locale).length).toBeGreaterThan(20);
    }
  });

  it('falls back to English for unknown locales', () => {
    expect(resolveLocale('xx')).toBe('en');
    expect(resolveLocale(undefined)).toBe('en');
    expect(buildConsentText('xx', 'P', 1)).toBe(buildConsentText('en', 'P', 1));
  });
});

describe('token scrubbing (spec 7.5)', () => {
  const token = 'A'.repeat(43);

  it('removes tokens from signer, confirm and file paths', () => {
    expect(scrubTokenUrl(`https://app.example/d/${token}`)).toBe(
      'https://app.example/d/[token]'
    );
    expect(scrubTokenUrl(`https://app.example/fr/d/confirm/${token}`)).toBe(
      'https://app.example/fr/d/confirm/[token]'
    );
    expect(scrubTokenUrl(`/api/public/documentation/file/${token}/abc`)).toBe(
      '/api/public/documentation/file/[token]/abc'
    );
    expect(scrubTokenUrl('/teams/x/documentation')).toBe(
      '/teams/x/documentation'
    );
  });

  it('scrubs error-tracking events', () => {
    const event = scrubSentryEvent({
      request: { url: `https://app.example/d/${token}` },
      transaction: `/d/${token}`,
      breadcrumbs: [{ data: { url: `/d/confirm/${token}` } }],
    });
    expect(JSON.stringify(event)).not.toContain(token);
  });
});

describe('server-side translation', () => {
  it('interpolates variables and falls back to English', () => {
    expect(
      translateDoc('en', 'notify.approved.body', {
        name: 'Ana',
        title: 'AUP',
        version: 2,
      })
    ).toBe('Ana approved "AUP" version 2.');
    expect(
      translateDoc('de', 'notify.approved.body', {
        name: 'Ana',
        title: 'AUP',
        version: 2,
      })
    ).toContain('Ana');
    expect(translateDoc('xx', 'notify.push-title')).toBe(
      'Policy Lifecycle Management'
    );
    expect(translateDoc('en', 'no.such.key')).toBe('no.such.key');
  });
});
