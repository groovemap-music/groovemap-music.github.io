// Dead audit exceptions must fail the gate. Every audit-ci allowlist entry needs a
// future expiry and must still match an advisory that `npm audit` reports.

export function allowlistId(entry) {
  return typeof entry === 'string' ? entry : Object.keys(entry)[0];
}

export function allowlistExpiry(entry) {
  return typeof entry === 'string'
    ? undefined
    : Object.values(entry)[0]?.expiry;
}

// Advisory ids (GHSA-...) and package names that `npm audit --json` reports.
export function reportedAdvisories(auditReport) {
  if (
    typeof auditReport?.vulnerabilities !== 'object' ||
    !auditReport.vulnerabilities
  ) {
    throw new Error(
      'npm audit output has no "vulnerabilities" object; the audit did not run',
    );
  }
  const reported = new Set();
  for (const [name, vulnerability] of Object.entries(
    auditReport.vulnerabilities,
  )) {
    reported.add(name);
    for (const via of vulnerability.via ?? []) {
      const match =
        typeof via === 'object' &&
        /GHSA(?:-[0-9a-z]{4}){3}/u.exec(via.url ?? '');
      if (match) reported.add(match[0]);
    }
  }
  return reported;
}

export function checkAllowlist(config, auditReport, now = new Date()) {
  const reported = reportedAdvisories(auditReport);
  const failures = [];
  for (const entry of config.allowlist ?? []) {
    const id = allowlistId(entry);
    const expiry = allowlistExpiry(entry);
    const expires = expiry === undefined ? Number.NaN : Date.parse(expiry);
    if (Number.isNaN(expires)) {
      failures.push(`${id}: needs an ISO-8601 "expiry"`);
    } else if (expires <= now.getTime()) {
      failures.push(
        `${id}: expired ${expiry}; fix the advisory or delete the entry`,
      );
    }
    if (!reported.has(id)) {
      failures.push(`${id}: no longer reported by npm audit; delete the entry`);
    }
  }
  return failures;
}
