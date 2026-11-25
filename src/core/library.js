/**
 * Starter control library. These are common controls written in plain language
 * (our own wording, not framework text), each mapped to SOC 2 Trust Services
 * Criteria, ISO/IEC 27001:2022 (Annex A and clauses) and the HIPAA Security Rule
 * (45 CFR Part 164). Mappings are a starting point: review them with your auditor.
 *
 * Label conventions ("fw-access-review") make evidence collection automatic:
 * label the Jira work item and Fieldwork links it to the control.
 */

export const FRAMEWORKS = {
  soc2: { key: 'soc2', label: 'SOC 2', long: 'SOC 2 (Trust Services Criteria)' },
  iso27001: { key: 'iso27001', label: 'ISO 27001', long: 'ISO/IEC 27001:2022' },
  hipaa: { key: 'hipaa', label: 'HIPAA', long: 'HIPAA Security Rule (45 CFR 164)' },
};

export const FRAMEWORK_KEYS = Object.keys(FRAMEWORKS);

const done = (label) => `labels = "${label}" AND statusCategory = Done`;

const BASE_CONTROLS = [
  {
    id: 'GOV-01',
    name: 'Security policies approved and reviewed',
    domain: 'Governance',
    frequency: 'annual',
    description: 'Leadership approves the information security policies, and the policy owner reviews them at least once a year.',
    evidenceHint: 'The approved policy set with its review date, or the ticket where leadership signed off this year’s review.',
    mappings: { soc2: ['CC5.3', 'CC2.2'], iso27001: ['A.5.1'], hipaa: ['164.316(b)(2)(iii)'] },
    rule: done('fw-policy-review'),
  },
  {
    id: 'GOV-02',
    name: 'Management review of the security program',
    domain: 'Governance',
    frequency: 'annual',
    description: 'Management meets at least once a year to review security objectives, risks, incidents and audit results, and records decisions.',
    evidenceHint: 'Minutes or a ticket for the management review meeting, with attendees and decisions.',
    mappings: { soc2: ['CC1.2', 'CC4.2'], iso27001: ['Clause 9.3'] },
    rule: done('fw-management-review'),
  },
  {
    id: 'RSK-01',
    name: 'Annual risk assessment',
    domain: 'Risk management',
    frequency: 'annual',
    description: 'The security team identifies and rates risks to systems and data once a year, and assigns an owner and treatment to each high risk.',
    evidenceHint: 'The completed risk register for this year and the ticket that tracked the assessment.',
    mappings: { soc2: ['CC3.1', 'CC3.2'], iso27001: ['Clause 6.1.2', 'Clause 8.2'], hipaa: ['164.308(a)(1)(ii)(A)', '164.308(a)(1)(ii)(B)'] },
    rule: done('fw-risk-assessment'),
  },
  {
    id: 'RSK-02',
    name: 'Internal audit of controls',
    domain: 'Risk management',
    frequency: 'annual',
    description: 'Someone independent of each control checks once a year that it works as described, and findings are tracked to closure.',
    evidenceHint: 'The internal audit report and the tickets opened for its findings.',
    mappings: { soc2: ['CC4.1'], iso27001: ['Clause 9.2', 'A.5.35'], hipaa: ['164.308(a)(8)'] },
    rule: done('fw-internal-audit'),
  },
  {
    id: 'HR-01',
    name: 'Background checks before access',
    domain: 'People',
    frequency: 'event',
    description: 'Every new hire passes a background check before they receive access to production systems or customer data.',
    evidenceHint: 'Onboarding tickets with the background check result attached.',
    mappings: { soc2: ['CC1.4'], iso27001: ['A.6.1'], hipaa: ['164.308(a)(3)(ii)(B)'] },
    test: { jql: 'labels = "fw-onboarding" AND statusCategory = Done', attributes: ['documented'] },
  },
  {
    id: 'HR-02',
    name: 'Security awareness training',
    domain: 'People',
    frequency: 'annual',
    description: 'All staff complete security awareness training when they join and every year after, and completion is tracked.',
    evidenceHint: 'The training completion report for this year, attached to the training ticket.',
    mappings: { soc2: ['CC1.4', 'CC2.2'], iso27001: ['A.6.3'], hipaa: ['164.308(a)(5)(i)'] },
    rule: done('fw-training'),
  },
  {
    id: 'ACC-01',
    name: 'New access is approved',
    domain: 'Access control',
    frequency: 'event',
    description: 'Access to production systems is granted only after an approval from the system owner, who is not the person receiving the access.',
    evidenceHint: 'Access request tickets with an approval before the access was granted.',
    mappings: { soc2: ['CC6.2'], iso27001: ['A.5.15', 'A.5.18'], hipaa: ['164.308(a)(4)(ii)(B)'] },
    test: { jql: 'labels = "fw-access-request" AND statusCategory = Done', attributes: ['approvedBeforeDone', 'segregationOfDuties'] },
  },
  {
    id: 'ACC-02',
    name: 'Access removed when people leave',
    domain: 'Access control',
    frequency: 'event',
    description: 'When someone leaves, their access to all systems is removed within two days of their last day.',
    evidenceHint: 'Offboarding tickets resolved within two days, with the systems checked.',
    mappings: { soc2: ['CC6.2', 'CC6.3'], iso27001: ['A.5.18', 'A.6.5'], hipaa: ['164.308(a)(3)(ii)(C)'] },
    test: { jql: 'labels = "fw-offboarding"', attributes: ['withinSla'], slaDays: 2 },
  },
  {
    id: 'ACC-03',
    name: 'Quarterly user access review',
    domain: 'Access control',
    frequency: 'quarterly',
    description: 'System owners review every quarter who has access to production systems and remove access that is no longer needed.',
    evidenceHint: 'One completed access review ticket per quarter, with the reviewed account list attached.',
    mappings: { soc2: ['CC6.2', 'CC6.3'], iso27001: ['A.5.18'], hipaa: ['164.308(a)(4)(ii)(C)'] },
    rule: done('fw-access-review'),
  },
  {
    id: 'ACC-04',
    name: 'Privileged access review',
    domain: 'Access control',
    frequency: 'quarterly',
    description: 'Every quarter, the security team reviews admin and root-level accounts and confirms each one is still needed.',
    evidenceHint: 'One privileged access review ticket per quarter with the list of admin accounts.',
    mappings: { soc2: ['CC6.3'], iso27001: ['A.8.2'], hipaa: ['164.312(a)(1)'] },
    rule: done('fw-privileged-review'),
  },
  {
    id: 'ACC-05',
    name: 'Multi-factor authentication enforced',
    domain: 'Access control',
    frequency: 'annual',
    description: 'Multi-factor authentication is required for all workforce accounts on the identity provider and production systems.',
    evidenceHint: 'A dated screenshot or export of the identity provider MFA policy.',
    mappings: { soc2: ['CC6.1'], iso27001: ['A.8.5'], hipaa: ['164.312(d)'] },
    rule: done('fw-mfa-check'),
  },
  {
    id: 'CHG-01',
    name: 'Production changes are reviewed and approved',
    domain: 'Change management',
    frequency: 'event',
    description: 'Every change to production is approved by someone other than its author, peer reviewed in a pull request and deployed through the pipeline.',
    evidenceHint: 'Change tickets with an independent approval before release, a linked pull request and a linked deployment.',
    mappings: { soc2: ['CC8.1'], iso27001: ['A.8.32'] },
    test: {
      jql: 'labels = "fw-change" AND statusCategory = Done',
      attributes: ['approvedBeforeDone', 'segregationOfDuties', 'linkedPullRequest', 'linkedDeployment'],
    },
  },
  {
    id: 'VUL-01',
    name: 'Monthly vulnerability scanning',
    domain: 'Vulnerability management',
    frequency: 'monthly',
    description: 'Infrastructure and dependencies are scanned for vulnerabilities every month and the results are triaged.',
    evidenceHint: 'One scan report per month, attached to the scan ticket.',
    mappings: { soc2: ['CC7.1'], iso27001: ['A.8.8'], hipaa: ['164.308(a)(1)(ii)(B)'] },
    rule: done('fw-vuln-scan'),
  },
  {
    id: 'VUL-02',
    name: 'Critical vulnerabilities fixed within 30 days',
    domain: 'Vulnerability management',
    frequency: 'event',
    description: 'Critical and high vulnerabilities are fixed, or have an approved exception, within 30 days of discovery.',
    evidenceHint: 'Vulnerability tickets resolved within 30 days of creation.',
    mappings: { soc2: ['CC7.1'], iso27001: ['A.8.8'], hipaa: ['164.308(a)(1)(ii)(B)'] },
    test: { jql: 'labels = "fw-vulnerability" AND priority in (Highest, High)', attributes: ['withinSla'], slaDays: 30 },
  },
  {
    id: 'VUL-03',
    name: 'Annual penetration test',
    domain: 'Vulnerability management',
    frequency: 'annual',
    description: 'An independent firm tests the product and infrastructure once a year, and findings are tracked to remediation.',
    evidenceHint: 'The penetration test report and the remediation tickets for its findings.',
    mappings: { soc2: ['CC4.1', 'CC7.1'], iso27001: ['A.8.8'], hipaa: ['164.308(a)(8)'] },
    rule: done('fw-pentest'),
  },
  {
    id: 'INC-01',
    name: 'Security incidents handled and reviewed',
    domain: 'Incident response',
    frequency: 'event',
    description: 'Every security incident is triaged, resolved and followed by a written review with lessons learned.',
    evidenceHint: 'Incident tickets with a linked postmortem or an attached incident report.',
    mappings: { soc2: ['CC7.3', 'CC7.4', 'CC7.5'], iso27001: ['A.5.26', 'A.5.27'], hipaa: ['164.308(a)(6)(ii)'] },
    test: { jql: 'labels = "fw-security-incident"', attributes: ['documented'] },
  },
  {
    id: 'INC-02',
    name: 'Incident response plan exercised',
    domain: 'Incident response',
    frequency: 'annual',
    description: 'The incident response team runs a tabletop exercise once a year and updates the plan with what it learned.',
    evidenceHint: 'Notes from the tabletop exercise and the updated plan.',
    mappings: { soc2: ['CC7.4'], iso27001: ['A.5.24'], hipaa: ['164.308(a)(7)(ii)(D)'] },
    rule: done('fw-tabletop'),
  },
  {
    id: 'LOG-01',
    name: 'Security alerts monitored and triaged',
    domain: 'Monitoring',
    frequency: 'monthly',
    description: 'Security logs feed alerting, and the on-call team reviews and triages alerts; a monthly summary is recorded.',
    evidenceHint: 'One monthly alert review ticket with the summary of alerts and actions.',
    mappings: { soc2: ['CC7.2'], iso27001: ['A.8.15', 'A.8.16'], hipaa: ['164.308(a)(1)(ii)(D)', '164.312(b)'] },
    rule: done('fw-alert-review'),
  },
  {
    id: 'BCK-01',
    name: 'Backups restored in a test',
    domain: 'Business continuity',
    frequency: 'semiannual',
    description: 'Twice a year the team restores production backups into an isolated environment and checks the data is complete.',
    evidenceHint: 'A restore test ticket for each half of the year, with the result and duration.',
    mappings: { soc2: ['A1.2', 'A1.3'], iso27001: ['A.8.13'], hipaa: ['164.308(a)(7)(ii)(A)', '164.308(a)(7)(ii)(D)'] },
    rule: done('fw-restore-test'),
  },
  {
    id: 'BCK-02',
    name: 'Disaster recovery plan tested',
    domain: 'Business continuity',
    frequency: 'annual',
    description: 'The business continuity and disaster recovery plan is tested once a year and updated with the results.',
    evidenceHint: 'The DR test report with recovery times and follow-up tickets.',
    mappings: { soc2: ['CC9.1', 'A1.3'], iso27001: ['A.5.30'], hipaa: ['164.308(a)(7)(ii)(B)'] },
    rule: done('fw-dr-test'),
  },
  {
    id: 'VEN-01',
    name: 'Vendor security reviews',
    domain: 'Vendor management',
    frequency: 'annual',
    description: 'Vendors that handle customer data are reviewed before onboarding and once a year after, including their security reports.',
    evidenceHint: 'Vendor review tickets for this year with the vendor’s SOC 2 report or questionnaire attached.',
    mappings: { soc2: ['CC9.2'], iso27001: ['A.5.19', 'A.5.22'], hipaa: ['164.308(b)(1)'] },
    rule: done('fw-vendor-review'),
  },
  {
    id: 'AST-01',
    name: 'Asset inventory kept current',
    domain: 'Asset management',
    frequency: 'semiannual',
    description: 'The inventory of devices, systems and data stores is reviewed twice a year, with an owner for every asset.',
    evidenceHint: 'An inventory review ticket for each half of the year with the exported inventory attached.',
    mappings: { soc2: ['CC6.1'], iso27001: ['A.5.9'], hipaa: ['164.310(d)(1)'] },
    rule: done('fw-asset-review'),
  },
  {
    id: 'ENC-01',
    name: 'Data encrypted at rest and in transit',
    domain: 'Cryptography',
    frequency: 'annual',
    description: 'Customer data is encrypted at rest and in transit, and the configuration is verified once a year.',
    evidenceHint: 'Dated configuration exports showing storage encryption and TLS settings.',
    mappings: { soc2: ['CC6.1', 'CC6.7'], iso27001: ['A.8.24'], hipaa: ['164.312(a)(2)(iv)', '164.312(e)(1)'] },
    rule: done('fw-encryption-check'),
  },
];

/** Words people (and agents) use for each control; they also drive the evidence search. */
const KEYWORDS = {
  'GOV-01': ['policy review', 'security policy', 'policies'],
  'GOV-02': ['management review', 'security steering', 'leadership review'],
  'RSK-01': ['risk assessment', 'risk register', 'risk analysis'],
  'RSK-02': ['internal audit', 'self-assessment', 'audit findings'],
  'HR-01': ['background check', 'onboarding', 'screening'],
  'HR-02': ['security training', 'awareness training', 'phishing training'],
  'ACC-01': ['access request', 'provisioning', 'grant access'],
  'ACC-02': ['offboarding', 'termination', 'deprovisioning', 'leaver'],
  'ACC-03': ['access review', 'user access review', 'recertification'],
  'ACC-04': ['privileged access', 'admin accounts', 'root access'],
  'ACC-05': ['mfa', 'multi-factor', '2fa', 'two-factor'],
  'CHG-01': ['change request', 'change management', 'deployment', 'pull request', 'code review'],
  'VUL-01': ['vulnerability scan', 'security scan', 'dependency scan'],
  'VUL-02': ['vulnerability', 'cve', 'security patch'],
  'VUL-03': ['penetration test', 'pentest', 'pen test'],
  'INC-01': ['security incident', 'postmortem', 'incident review'],
  'INC-02': ['tabletop', 'incident response plan', 'incident drill'],
  'LOG-01': ['alert review', 'siem', 'security monitoring', 'log review'],
  'BCK-01': ['restore test', 'backup restore', 'backup'],
  'BCK-02': ['disaster recovery', 'dr test', 'business continuity'],
  'VEN-01': ['vendor review', 'third-party risk', 'supplier review'],
  'AST-01': ['asset inventory', 'device inventory', 'cmdb'],
  'ENC-01': ['encryption', 'tls', 'encryption at rest'],
};

export const STARTER_CONTROLS = BASE_CONTROLS.map((c) => ({ ...c, keywords: KEYWORDS[c.id] ?? [] }));

/** Plain list of framework references ("SOC 2 CC6.2 · ISO 27001 A.5.18"). */
export function mappingLabel(mappings, frameworks = FRAMEWORK_KEYS) {
  return frameworks
    .filter((f) => mappings?.[f]?.length)
    .map((f) => `${FRAMEWORKS[f].label} ${mappings[f].join(', ')}`)
    .join(' · ');
}

/** Starter controls that map to at least one of the chosen frameworks. */
export function starterControlsFor(frameworks) {
  const chosen = FRAMEWORK_KEYS.filter((f) => frameworks.includes(f));
  return STARTER_CONTROLS.filter((c) => chosen.some((f) => c.mappings[f]?.length));
}
