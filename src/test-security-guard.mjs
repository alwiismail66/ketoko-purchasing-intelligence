import assert from 'node:assert/strict';
import {
  evaluateNetworkRequest,
  isRouteAllowed,
  isButtonLabelSafe,
  verifyReadOnlyAccount,
} from './security-guard.mjs';

console.log('Running 3-Layer Security Guard Unit Tests...');

// --- Layer 1: Account Guard ---
assert.equal(verifyReadOnlyAccount('SVC_PURCHASING', 'SVC_PURCHASING').ok, true);
assert.equal(verifyReadOnlyAccount('S SVC_PURCHASING', 'SVC_PURCHASING').ok, true);
assert.equal(verifyReadOnlyAccount('A ALWI', 'SVC_PURCHASING').ok, false);
assert.equal(verifyReadOnlyAccount('', 'SVC_PURCHASING').ok, false);

// --- Layer 2: Network Guard ---
assert.equal(evaluateNetworkRequest('GET', 'https://pos.ketoko.co.id/home').allowed, true);
assert.equal(evaluateNetworkRequest('PUT', 'https://pos.ketoko.co.id/api/item/1').allowed, false);
assert.equal(evaluateNetworkRequest('PATCH', 'https://pos.ketoko.co.id/api/item/1').allowed, false);
assert.equal(evaluateNetworkRequest('DELETE', 'https://pos.ketoko.co.id/api/item/1').allowed, false);
assert.equal(
  evaluateNetworkRequest('POST', 'https://psx-svc-001.ketoko.id/repjs/previewrep.php').allowed,
  true
);
assert.equal(
  evaluateNetworkRequest('POST', 'https://pos.ketoko.co.id/api/kasir/simpan').allowed,
  false
);
assert.equal(
  evaluateNetworkRequest('POST', 'https://pos.ketoko.co.id/api/laporan/hapus').allowed,
  false
);
assert.equal(
  evaluateNetworkRequest('POST', 'https://pos.ketoko.co.id/api/unknown-endpoint').allowed,
  false
);

// --- Layer 3: Route & UI Action Guard ---
assert.equal(isRouteAllowed('https://pos.ketoko.co.id/menulapmutasiitem').allowed, true);
assert.equal(isRouteAllowed('https://pos.ketoko.co.id/menulapjualperitem').allowed, true);
assert.equal(isRouteAllowed('https://pos.ketoko.co.id/menulappesananpembelian').allowed, true);
assert.equal(isRouteAllowed('https://pos.ketoko.co.id/aksesuser').allowed, false);
assert.equal(isRouteAllowed('https://pos.ketoko.co.id/kasirlist').allowed, false);
assert.equal(isRouteAllowed('https://pos.ketoko.co.id/belilist').allowed, false);
assert.equal(isRouteAllowed('https://evil.example.com/menulaporan').allowed, false);

assert.equal(isButtonLabelSafe('Print', 'pos.ketoko.co.id').allowed, true);
assert.equal(isButtonLabelSafe('Disain', 'pos.ketoko.co.id').allowed, false);
assert.equal(isButtonLabelSafe('Baru', 'pos.ketoko.co.id').allowed, false);
assert.equal(isButtonLabelSafe('Hapus', 'pos.ketoko.co.id').allowed, false);
assert.equal(isButtonLabelSafe('Simpan', 'pos.ketoko.co.id').allowed, false);
assert.equal(isButtonLabelSafe('Save', 'pos.ketoko.co.id').allowed, false);
assert.equal(isButtonLabelSafe('Save', 'psx-svc-001.ketoko.id').allowed, true);
assert.equal(isButtonLabelSafe('', 'pos.ketoko.co.id').allowed, false);

console.log('ALL 3-LAYER SECURITY GUARD TESTS PASSED.');
