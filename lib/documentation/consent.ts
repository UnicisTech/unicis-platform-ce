import { DOCUMENTATION_LOCALES } from './constants';

/**
 * Consent wording is versioned. The exact text shown is stored with every
 * acknowledgement. DRAFT WORDING: needs sign-off by counsel or the founder
 * before release (spec 7.8). This is an acknowledgement, not a qualified
 * electronic signature under eIDAS.
 */
export const CONSENT_VERSION = '2026-10-v1';

const CONSENT: Record<string, string> = {
  en: 'I have read and agree to "{title}" version {version}. I understand this is an acknowledgement and not a qualified electronic signature.',
  fr: "J'ai lu et j'accepte « {title} » version {version}. Je comprends qu'il s'agit d'un accusé de réception et non d'une signature électronique qualifiée.",
  de: 'Ich habe „{title}" Version {version} gelesen und stimme zu. Mir ist bekannt, dass dies eine Bestätigung und keine qualifizierte elektronische Signatur ist.',
  es: 'He leído y acepto «{title}» versión {version}. Entiendo que se trata de un acuse de recibo y no de una firma electrónica cualificada.',
  it: 'Ho letto e accetto "{title}" versione {version}. Comprendo che si tratta di una presa visione e non di una firma elettronica qualificata.',
  ja: '「{title}」バージョン{version}を読み、同意します。これは確認であり、適格電子署名ではないことを理解しています。',
  pt: 'Li e concordo com "{title}" versão {version}. Compreendo que se trata de um reconhecimento e não de uma assinatura eletrónica qualificada.',
};

const PRIVACY: Record<string, string> = {
  en: 'We store your name, email address, IP address and browser details as evidence of this acknowledgement. Access is limited to the organisation that sent you this document.',
  fr: "Nous conservons votre nom, votre adresse e-mail, votre adresse IP et les informations de votre navigateur comme preuve de cet accusé. L'accès est limité à l'organisation qui vous a envoyé ce document.",
  de: 'Wir speichern Ihren Namen, Ihre E-Mail-Adresse, Ihre IP-Adresse und Browserdaten als Nachweis dieser Bestätigung. Der Zugriff ist auf die Organisation beschränkt, die Ihnen dieses Dokument gesendet hat.',
  es: 'Guardamos su nombre, correo electrónico, dirección IP y datos del navegador como prueba de este acuse. El acceso se limita a la organización que le envió este documento.',
  it: "Conserviamo il tuo nome, indirizzo email, indirizzo IP e dati del browser come prova di questa presa visione. L'accesso è limitato all'organizzazione che ti ha inviato il documento.",
  ja: 'この確認の証跡として、お名前、メールアドレス、IPアドレス、ブラウザ情報を保存します。アクセスは、この文書を送付した組織に限られます。',
  pt: 'Guardamos o seu nome, endereço de email, endereço IP e dados do navegador como prova deste reconhecimento. O acesso é limitado à organização que lhe enviou este documento.',
};

export const resolveLocale = (locale?: string | null) =>
  locale && (DOCUMENTATION_LOCALES as readonly string[]).includes(locale)
    ? locale
    : 'en';

export const buildConsentText = (
  locale: string | null | undefined,
  title: string,
  version: number
) =>
  CONSENT[resolveLocale(locale)]
    .replace('{title}', title)
    .replace('{version}', String(version));

export const getPrivacyNotice = (locale?: string | null) =>
  PRIVACY[resolveLocale(locale)];
