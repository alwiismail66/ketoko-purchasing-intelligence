/**
 * UI Pattern & Foundation Contract Auditor (Ketoko Companion App)
 * Enforces docs/design/02-ui-foundation-contract.md on adopted Blade views.
 */
import fs from 'node:fs';
import path from 'node:path';

const adoptedViews = [
    'resources/views/layouts/app.blade.php',
    'resources/views/planning/index.blade.php',
    'resources/views/planning/group-detail.blade.php',
    'resources/views/planning/cart.blade.php',
];

const errors = [];

for (const rel of adoptedViews) {
    const abs = path.resolve(rel);
    if (!fs.existsSync(abs)) {
        errors.push(`[MISSING] ${rel}`);
        continue;
    }
    const content = fs.readFileSync(abs, 'utf8');

    // 1. Forbid native confirm() / alert()
    if (/\bconfirm\s*\(/.test(content)) {
        errors.push(`[FORBIDDEN_CONFIRM] ${rel}: gunakan data-ui-confirm / AppDialogs, dilarang confirm() bawaan.`);
    }
    if (/\balert\s*\(/.test(content)) {
        errors.push(`[FORBIDDEN_ALERT] ${rel}: gunakan Swal / AppDialogs, dilarang alert() bawaan.`);
    }

    // 2. Forbid raw <table> outside <x-ui.table>
    if (/<table\b/i.test(content)) {
        errors.push(`[RAW_TABLE] ${rel}: gunakan komponen <x-ui.table> (wajib data-ui-table).`);
    }

    // 3. Adopted page views (non-layout) must use <x-ui.page-workspace>
    if (!rel.includes('layouts/') && !/<x-ui\.page-workspace\b/.test(content)) {
        errors.push(`[MISSING_WORKSPACE] ${rel}: halaman owned wajib memakai <x-ui.page-workspace>.`);
    }

    // 4. Forbid emojis in navigation/buttons (use <x-ui.icon>)
    if (/[\u{1F300}-\u{1FAFF}]/u.test(content)) {
        errors.push(`[FORBIDDEN_EMOJI] ${rel}: gunakan katalog SVG <x-ui.icon>, dilarang emoji.`);
    }
}

if (errors.length > 0) {
    console.error('UI Audit FAILED:');
    for (const err of errors) console.error(' - ' + err);
    process.exit(1);
}

console.log(`UI Audit PASSED (${adoptedViews.length} adopted views verified against docs/design/02-ui-foundation-contract.md).`);
