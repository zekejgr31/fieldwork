# Security policy

This policy covers Fieldwork, the Forge app for Jira in this repository. Only the latest published
version is supported; Forge delivers it to every site.

## Report a vulnerability

Email **zekejgr31@gmail.com** with "Fieldwork security" in the subject. Please do not open a public
issue. Say what you found, how to reproduce it and what it could expose. We aim to confirm that we
received it within 5 business days.

## How long fixes take

We follow Atlassian's [security bug fix policy](https://developer.atlassian.com/platform/marketplace/security-bugfix-policy/)
for Marketplace cloud apps, counted from the day the vulnerability is reported:

| Severity (CVSS) | Fixed within |
|---|---|
| Critical (9.0 or more) | 10 days |
| High (7.0 to 8.9) | 4 weeks |
| Medium (4.0 to 6.9) | 12 weeks |
| Low (under 4.0) | 25 weeks |

## Incident response plan

If end-user data may have been exposed, or the app may be compromised:

1. **Investigate.** Use the Forge logs, the code and its history to find the cause, when it started,
   and which sites and data are affected.
2. **Tell Atlassian** within 24 hours, with a P1 ticket in
   [Atlassian Ecosystem support](https://ecosystem.atlassian.net/servicedesk/customer/portal/34).
3. **Contain it.** Ship a fix. If that takes time, stop sharing the app or hide its listing.
4. **Tell the affected customers** what happened, what data was involved and what to do.
5. **Learn from it.** Add a test for the cause and write down what changed.

Contact and owner of this plan: the email above.

## How Fieldwork protects data

- It runs entirely on Atlassian Forge. It has no servers of its own, declares no external egress and
  holds no secrets.
- Searches, sample tests and evidence links that a person starts run with that person's Jira
  permissions. Evidence they cannot open is shown without its title.
- Only Jira administrators can change controls and settings, unless an administrator lets everyone
  edit.
- Logs never carry error messages, work item text or names.
- Every push runs the tests, a dependency audit and a CodeQL scan.

See also the [privacy policy](PRIVACY.md).
