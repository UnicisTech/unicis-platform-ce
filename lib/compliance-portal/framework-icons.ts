/** Self-hosted Unicis framework icons (public/images/frameworks), keyed by CSC framework. */
const ICONS: Record<string, string> = {
  'iso-2013': 'iso27k',
  'iso-2022': 'iso27k',
  iso42001: 'iso42k',
  mvsp: 'mvsp',
  nistcsfv2: 'nist2',
  eunis2: 'nis2',
  eunis2_2024_2690: 'nis2-ir',
  ccb_cff_2023: 'cyfun',
  ccb_cff_2025: 'cyfun',
  gdpr: 'gdpr',
  cisv81: 'cis',
  soc2v2: 'soc2',
  c5_2020: 'c5',
  owasp_asvs_v5: 'owasp-asvs',
  pcidss_v401: 'pci-dss',
};

export const frameworkIcon = (key: string): string | null =>
  ICONS[key] ? `/images/frameworks/unicis-${ICONS[key]}.svg` : null;
