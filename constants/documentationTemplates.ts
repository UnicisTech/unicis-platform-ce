import type {
  ClassificationValue,
  DocumentationTypeValue,
  ReviewCycle,
} from '@/lib/documentation/constants';

export type DocumentationTemplate = {
  key: string;
  nameKey: string;
  name: string;
  type: DocumentationTypeValue;
  classification: ClassificationValue;
  reviewCycle: ReviewCycle | null;
  /** Recommended additions (v1.1) are flagged so the wizard can group them. */
  recommended?: boolean;
  body: string;
};

const policy = (title: string, sections: Record<string, string>) =>
  `# ${title}\n\n` +
  Object.entries(sections)
    .map(([heading, text]) => `## ${heading}\n\n${text}\n`)
    .join('\n');

export const DOCUMENTATION_TEMPLATES: DocumentationTemplate[] = [
  {
    key: 'empty',
    nameKey: 'templates.empty',
    name: 'Empty',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: null,
    body: '',
  },
  {
    key: 'information-security-policy',
    nameKey: 'templates.information-security-policy',
    name: 'Information Security Policy',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    body: policy('Information Security Policy', {
      Purpose:
        'This policy sets out how the organisation protects the confidentiality, integrity and availability of its information.',
      Scope:
        'It applies to all employees, contractors and third parties who access organisational information or systems.',
      'Roles and responsibilities':
        '- **Management:** approves this policy and provides resources.\n- **Information security lead:** maintains the policy and reports on its effectiveness.\n- **All personnel:** follow the policy and report incidents.',
      'Policy statements':
        '1. Information is classified and handled according to its classification.\n2. Access is granted on a need-to-know basis and reviewed regularly.\n3. Security incidents are reported immediately.\n4. Suppliers are assessed before they process organisational information.',
      'Review schedule':
        'This policy is reviewed at least annually and after any significant change.',
    }),
  },
  {
    key: 'incident-report',
    nameKey: 'templates.incident-report',
    name: 'Incident Report',
    type: 'REPORT',
    classification: 'CONFIDENTIAL',
    reviewCycle: null,
    body: policy('Incident Report', {
      'General information':
        '| Field | Value |\n| --- | --- |\n| Incident ID | |\n| Reported by | |\n| Date and time detected | |\n| Systems affected | |',
      Classification:
        'Severity (low / medium / high / critical):\n\nCategory (e.g. data breach, malware, outage):',
      Timeline:
        '| Time (UTC) | Event |\n| --- | --- |\n| | Detection |\n| | Containment |\n| | Recovery |',
      'Impact assessment':
        'Describe the impact on confidentiality, integrity, availability, customers and regulatory obligations.',
      'Corrective and preventive actions':
        '- [ ] Corrective action 1\n- [ ] Preventive action 1',
    }),
  },
  {
    key: 'vulnerability-report',
    nameKey: 'templates.vulnerability-report',
    name: 'Vulnerability Report',
    type: 'REPORT',
    classification: 'CONFIDENTIAL',
    reviewCycle: null,
    body: policy('Vulnerability Report', {
      'Vulnerability details':
        '| Field | Value |\n| --- | --- |\n| Identifier (CVE / internal) | |\n| Affected component and version | |\n| Discovered by | |\n| Date discovered | |',
      'CVSS scoring': 'Vector string:\n\nBase score:\n\nRationale:',
      'Remediation measures':
        'Describe the fix, workaround or mitigation, the owner and the target date.',
      Timeline:
        '| Date | Event |\n| --- | --- |\n| | Reported |\n| | Triaged |\n| | Fixed |\n| | Disclosed |',
    }),
  },
  {
    key: 'acceptable-use-policy',
    nameKey: 'templates.acceptable-use-policy',
    name: 'Acceptable Use Policy',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    body: policy('Acceptable Use Policy', {
      'Technology usage':
        'Organisational devices, accounts and networks are provided for business purposes. Limited personal use is allowed if it does not create risk or interfere with work.',
      'Data handling':
        '- Store organisational data only in approved systems.\n- Do not share credentials.\n- Lock devices when unattended.\n- Report lost devices immediately.',
      'Compliance requirements':
        'Breaches of this policy may lead to disciplinary action. Users must complete the required awareness training.',
    }),
  },
  // ─── Recommended additions (v1.1) ───────────────────────────────────────
  {
    key: 'access-control-policy',
    nameKey: 'templates.access-control-policy',
    name: 'Access Control Policy',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Access Control Policy', {
      Purpose:
        'Ensure only authorised people can access information and systems.',
      Principles:
        '- Least privilege and need-to-know.\n- Unique user accounts; no shared accounts.\n- Multi-factor authentication for remote and privileged access.',
      'Access lifecycle':
        'Access is requested, approved by the data owner, provisioned, reviewed at least every six months and removed on role change or exit.',
      'Privileged access':
        'Privileged accounts are separate, logged and reviewed quarterly.',
    }),
  },
  {
    key: 'backup-recovery-policy',
    nameKey: 'templates.backup-recovery-policy',
    name: 'Backup and Recovery Policy',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Backup and Recovery Policy', {
      Purpose: 'Define how data is backed up and restored.',
      'Backup scope and frequency':
        '| System | Frequency | Retention |\n| --- | --- | --- |\n| | | |',
      'Protection of backups':
        'Backups are encrypted, stored separately from production and access is restricted.',
      'Restore testing':
        'Restores are tested at least twice a year and results are recorded.',
    }),
  },
  {
    key: 'data-protection-policy',
    nameKey: 'templates.data-protection-policy',
    name: 'Data Protection Policy',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Data Protection Policy', {
      Purpose:
        'Describe how personal data is processed lawfully, fairly and securely.',
      Principles:
        'Lawfulness, purpose limitation, data minimisation, accuracy, storage limitation, integrity and confidentiality, accountability.',
      'Data subject rights':
        'Requests are logged, verified and answered within one month.',
      'Breach notification':
        'Personal data breaches are assessed immediately and reported to the supervisory authority within 72 hours where required.',
    }),
  },
  {
    key: 'incident-response-procedure',
    nameKey: 'templates.incident-response-procedure',
    name: 'Incident Response Procedure',
    type: 'PROCEDURE',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Incident Response Procedure', {
      Purpose: 'Provide a consistent response to security incidents.',
      Steps:
        '1. Detect and report.\n2. Triage and classify severity.\n3. Contain.\n4. Eradicate and recover.\n5. Notify (customers, authorities) where required.\n6. Review lessons learned.',
      Contacts: '| Role | Name | Contact |\n| --- | --- | --- |\n| | | |',
    }),
  },
  {
    key: 'business-continuity-plan',
    nameKey: 'templates.business-continuity-plan',
    name: 'Business Continuity Plan',
    type: 'PLAN',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Business Continuity Plan', {
      Purpose: 'Keep critical services running during and after a disruption.',
      'Critical services':
        '| Service | RTO | RPO | Owner |\n| --- | --- | --- | --- |\n| | | | |',
      'Activation and communication':
        'Describe who declares an incident, and how staff and customers are informed.',
      Testing: 'The plan is exercised at least annually.',
    }),
  },
  {
    key: 'supplier-security-policy',
    nameKey: 'templates.supplier-security-policy',
    name: 'Supplier Security Policy',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Supplier Security Policy', {
      Purpose: 'Manage information security risk in the supply chain.',
      'Due diligence':
        'Suppliers that process organisational information are assessed before onboarding and re-assessed annually.',
      'Contract requirements':
        'Contracts include confidentiality, security, incident notification and audit rights.',
      Offboarding: 'Access is removed and data returned or deleted at exit.',
    }),
  },
  {
    key: 'change-management-procedure',
    nameKey: 'templates.change-management-procedure',
    name: 'Change Management Procedure',
    type: 'PROCEDURE',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Change Management Procedure', {
      Purpose: 'Ensure changes are assessed, approved, tested and recorded.',
      Steps:
        '1. Raise a change request.\n2. Assess risk and impact.\n3. Approve.\n4. Test.\n5. Implement with a rollback plan.\n6. Review.',
      'Emergency changes':
        'Emergency changes are approved by the on-call lead and reviewed afterwards.',
    }),
  },
  {
    key: 'data-retention-policy',
    nameKey: 'templates.data-retention-policy',
    name: 'Data Retention Policy',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Data Retention Policy', {
      Purpose: 'Define how long information is kept and how it is disposed of.',
      'Retention schedule':
        '| Data category | Retention | Basis |\n| --- | --- | --- |\n| | | |',
      Disposal:
        'Data is securely deleted or anonymised at the end of its retention period.',
    }),
  },
  {
    key: 'cryptography-policy',
    nameKey: 'templates.cryptography-policy',
    name: 'Cryptography Policy',
    type: 'POLICY',
    classification: 'INTERNAL',
    reviewCycle: 'annual',
    recommended: true,
    body: policy('Cryptography Policy', {
      Purpose: 'Define the use of cryptographic controls.',
      Requirements:
        '- Data in transit uses TLS 1.2 or higher.\n- Data at rest is encrypted for confidential and restricted information.\n- Approved algorithms and key lengths are reviewed annually.',
      'Key management':
        'Keys are generated, stored, rotated and revoked under documented procedures.',
    }),
  },
];

export const BASE_TEMPLATE_KEYS = DOCUMENTATION_TEMPLATES.filter(
  (t) => !t.recommended
).map((t) => t.key);

export const getTemplate = (key?: string | null) =>
  DOCUMENTATION_TEMPLATES.find((t) => t.key === key) ??
  DOCUMENTATION_TEMPLATES[0];
