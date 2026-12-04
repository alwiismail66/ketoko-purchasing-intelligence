/**
 * UI Pattern & Foundation Contract Auditor (Ketoko Companion App)
 * Auto-scans ALL Blade views under resources/views/ against docs/design/02-ui-foundation-contract.md.
 */
import fs from 'node:fs';
import path from 'node:path';

const viewsRoot = path.resolve('resources/views');
const ignoredRelPaths = new Set([
    'resources/views/welcome.blade.php',
    'resources/views/planning/coming-soon.blade.php',
]);

function walkBladeFiles(dir) {
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'ui' && path.basename(dir) === 'components') continue;
            results.push(...walkBladeFiles(full));
        } else if (entry.isFile() && entry.name.endsWith('.blade.php')) {
            const rel = path.relative(process.cwd(), full).replaceAll('\\', '/');
            if (!ignoredRelPaths.has(rel)) results.push(rel);
        }
    }
    return results.sort();
}

const adoptedViews = walkBladeFiles(viewsRoot);
const errors = [];

for (const rel of adoptedViews) {
    const abs = path.resolve(rel);
    const content = fs.readFileSync(abs, 'utf8');
    const isLayout = rel.includes('resources/views/layouts/');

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
    if (!isLayout && !/<x-ui\.page-workspace\b/.test(content)) {
        errors.push(`[MISSING_WORKSPACE] ${rel}: halaman owned wajib memakai <x-ui.page-workspace>.`);
    }

    // 4. Forbid emojis in navigation/buttons/views (use <x-ui.icon>)
    if (/[\u{1F300}-\u{1FAFF}]/u.test(content)) {
        errors.push(`[FORBIDDEN_EMOJI] ${rel}: gunakan katalog SVG <x-ui.icon>, dilarang emoji.`);
    }

    // 5. Forbid inline hardcoded hex colors in style attributes
    if (/style\s*=\s*["'][^"']*#[0-9a-fA-F]{3,8}/.test(content)) {
        errors.push(`[INLINE_HEX_COLOR] ${rel}: dilarang hardcode warna hex di atribut style, gunakan token CSS --ui-*.`);
    }
}

if (errors.length > 0) {
    console.error('UI Audit FAILED:');
    for (const err of errors) console.error(' - ' + err);
    process.exit(1);
}

console.log(`UI Audit PASSED (${adoptedViews.length} views auto-scanned & verified against docs/design/02-ui-foundation-contract.md).`);
