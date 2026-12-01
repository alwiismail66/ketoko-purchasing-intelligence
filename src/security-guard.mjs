/**
 * 3-Layer Read-Only Security Guard for Ketoko POS (Production)
 *
 * Layer 1: Account Guard — verifies logged-in header user is a dedicated read-only account.
 * Layer 2: Network Guard — blocks PUT/PATCH/DELETE and enforces strict POST URL allowlist (default deny).
 * Layer 3: Route & UI Action Guard — enforces strict route allowlist and explicit button denylist.
 */

export const ALLOWED_KETOKO_HOSTS = new Set([
  'pos.ketoko.co.id',
  'psx-svc-001.ketoko.id',
]);

export const ALLOWED_ROUTE_PREFIXES = [
  '/',
  '/login',
  '/home',
  '/menulaporan',
  '/menulapmutasiitem',
  '/menulapjualperitem',
  '/menulappesananpembelian',
  '/menulappembelianperitem',
  '/menulapitemtidaklaku',
  '/menulapitemtransfer',
  '/menulapmasteritemfull',
  '/repjs/',
];

// Explicit POST URL path patterns allowed ONLY for authentication and read-only report rendering/export.
// Any other POST (transactions, master data save/update/delete, report designer save) is DENIED by default.
export const ALLOWED_POST_PATTERNS = [
  /^https:\/\/pos\.ketoko\.co\.id\/.*login/i,
  /^https:\/\/pos\.ketoko\.co\.id\/.*auth/i,
  /^https:\/\/pos\.ketoko\.co\.id\/.*laporan/i,
  /^https:\/\/pos\.ketoko\.co\.id\/.*report/i,
  /^https:\/\/pos\.ketoko\.co\.id\/.*lap/i,
  /^https:\/\/psx-svc-001\.ketoko\.id\/repjs\//i,
];

// Even if a URL looks report-related, NEVER allow mutation keywords in POST URLs.
export const FORBIDDEN_URL_KEYWORDS = [
  /save/i,
  /simpan/i,
  /insert/i,
  /update/i,
  /delete/i,
  /hapus/i,
  /remove/i,
  /create/i,
  /tambah/i,
  /disain/i,
  /design/i,
  /transaksi/i,
  /kasir/i,
  /opname/i,
  /transfer/i,
  /import/i,
  /aksesuser/i,
  /pengaturan/i,
];

// Explicit UI button label denylist on pos.ketoko.co.id
export const FORBIDDEN_BUTTON_LABELS = [
  /^tambah$/i,
  /^baru$/i,
  /^edit$/i,
  /^ubah$/i,
  /^hapus$/i,
  /^delete$/i,
  /^simpan$/i,
  /^save$/i,
  /^submit$/i,
  /^disain$/i,
  /^design$/i,
  /satuan salah/i,
  /tambah data marketplace/i,
  /buka transaksi/i,
  /proses transaksi/i,
];

export function evaluateNetworkRequest(method, url) {
  const upperMethod = String(method || 'GET').toUpperCase();

  // Always allow safe read-only HTTP methods
  if (upperMethod === 'GET' || upperMethod === 'HEAD' || upperMethod === 'OPTIONS') {
    return { allowed: true, reason: `Safe method ${upperMethod}` };
  }

  // Always block destructive HTTP methods
  if (upperMethod === 'PUT' || upperMethod === 'PATCH' || upperMethod === 'DELETE') {
    return { allowed: false, reason: `Blocked destructive HTTP method ${upperMethod}` };
  }

  // Default-deny for POST unless explicitly allowlisted AND free of forbidden keywords
  if (upperMethod === 'POST') {
    for (const bad of FORBIDDEN_URL_KEYWORDS) {
      if (bad.test(url)) {
        return { allowed: false, reason: `Blocked POST matching forbidden keyword ${bad}` };
      }
    }
    const matched = ALLOWED_POST_PATTERNS.some((pattern) => pattern.test(url));
    if (matched) {
      return { allowed: true, reason: 'Allowlisted read-only/auth POST endpoint' };
    }
    return { allowed: false, reason: 'Default-deny: POST endpoint not in read-only allowlist' };
  }

  return { allowed: false, reason: `Default-deny: unsupported HTTP method ${upperMethod}` };
}

export function isRouteAllowed(urlString) {
  try {
    const parsed = new URL(urlString);
    if (!ALLOWED_KETOKO_HOSTS.has(parsed.hostname)) {
      return { allowed: false, reason: `Host ${parsed.hostname} not in allowlist` };
    }
    const pathname = parsed.pathname || '/';
    if (pathname === '/') return { allowed: true, reason: 'Root path' };
    const ok = ALLOWED_ROUTE_PREFIXES.some(
      (prefix) => prefix !== '/' && pathname.toLowerCase().startsWith(prefix.toLowerCase())
    );
    return ok
      ? { allowed: true, reason: `Allowlisted route ${pathname}` }
      : { allowed: false, reason: `Blocked route ${pathname} (not in read-only allowlist)` };
  } catch {
    return { allowed: false, reason: `Invalid URL: ${urlString}` };
  }
}

export function isButtonLabelSafe(label, hostname = 'pos.ketoko.co.id') {
  const clean = String(label || '').trim();
  if (!clean) return { allowed: false, reason: 'Refusing blind click on unlabeled element' };

  // Inside Stimulsoft viewer host, "Save" is the read-only Export menu
  if (hostname === 'psx-svc-001.ketoko.id' && /^save$/i.test(clean)) {
    return { allowed: true, reason: 'Allowlisted Stimulsoft Save/Export menu' };
  }

  for (const pattern of FORBIDDEN_BUTTON_LABELS) {
    if (pattern.test(clean)) {
      return { allowed: false, reason: `Blocked forbidden button label "${clean}" (${pattern})` };
    }
  }
  return { allowed: true, reason: `Button "${clean}" passed denylist check` };
}

export function verifyReadOnlyAccount(observedUser, expectedReadOnlyUser) {
  const obs = String(observedUser || '').trim().toUpperCase();
  const exp = String(expectedReadOnlyUser || '').trim().toUpperCase();
  if (!obs) {
    return { ok: false, reason: 'Could not detect logged-in username in header (fail-closed)' };
  }
  if (exp && !obs.includes(exp)) {
    return {
      ok: false,
      reason: `Logged-in user "${obs}" does not match expected read-only account "${exp}" (fail-closed)`,
    };
  }
  return { ok: true, reason: `Verified read-only account "${obs}"` };
}

/**
 * Attaches Layer 2 (Network Guard) to a Playwright BrowserContext.
 */
export async function attachNetworkGuard(context, auditStats) {
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    const decision = evaluateNetworkRequest(method, url);

    if (decision.allowed) {
      if (method.toUpperCase() === 'POST') auditStats.allowedPosts += 1;
      else auditStats.allowedGets += 1;
      await route.continue();
    } else {
      auditStats.blockedRequests.push({
        timestamp: new Date().toISOString(),
        method,
        url: url.split('?')[0],
        reason: decision.reason,
      });
      console.warn(`[SECURITY GUARD BLOCKED] ${method} ${url.split('?')[0]} — ${decision.reason}`);
      await route.abort('blockedbyclient');
    }
  });
}

/**
 * Layer 3 safe navigation wrapper.
 */
export async function safeGoto(page, url) {
  const check = isRouteAllowed(url);
  if (!check.allowed) {
    throw new Error(`[LAYER 3 ROUTE GUARD] ${check.reason}`);
  }
  await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
}

/**
 * Layer 3 safe click wrapper — checks button label before clicking.
 */
export async function safeClick(page, locator, expectedLabel) {
  const hostname = new URL(page.url()).hostname;
  const check = isButtonLabelSafe(expectedLabel, hostname);
  if (!check.allowed) {
    throw new Error(`[LAYER 3 UI GUARD] ${check.reason}`);
  }
  await locator.waitFor({ state: 'visible', timeout: 20000 });
  await locator.click();
}
