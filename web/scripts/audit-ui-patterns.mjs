/**
 * UI Pattern, Blade Component Prop & CSS Token Contract Auditor (Ketoko Companion App)
 * Auto-scans ALL Blade views, <x-ui.*> components, and resources/css/app.css
 * against docs/design/02-ui-foundation-contract.md and docs/design/03-ui-testing-and-regressions.md.
 */
import fs from 'node:fs';
import path from 'node:path';

const viewsRoot = path.resolve('resources/views');
const uiComponentsRoot = path.resolve('resources/views/components/ui');
const appCssPath = path.resolve('resources/css/app.css');

const ignoredRelPaths = new Set([
    'resources/views/welcome.blade.php',
    'resources/views/planning/coming-soon.blade.php',
]);

const allowedHtmlAttrs = new Set([
    'id', 'class', 'style', 'title', 'role', 'tabindex', 'hidden', 'disabled',
    'name', 'value', 'type', 'href', 'target', 'rel', 'form', 'method', 'action',
    'placeholder', 'required', 'readonly', 'checked', 'selected', 'multiple',
    'autocomplete', 'autofocus', 'download', 'for', 'min', 'max', 'step',
    'width', 'height', 'viewbox', 'fill', 'stroke', 'onclick', 'onchange', 'onsubmit',
]);

function toKebab(str) {
    return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function walkBladeFiles(dir, includeUiComponents = false) {
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!includeUiComponents && entry.name === 'ui' && path.basename(dir) === 'components') continue;
            results.push(...walkBladeFiles(full, includeUiComponents));
        } else if (entry.isFile() && entry.name.endsWith('.blade.php')) {
            const rel = path.relative(process.cwd(), full).replaceAll('\\', '/');
            if (!ignoredRelPaths.has(rel)) results.push(rel);
        }
    }
    return results.sort();
}

function parseUiComponentSchemas() {
    const schemas = new Map();
    if (!fs.existsSync(uiComponentsRoot)) return schemas;

    for (const file of fs.readdirSync(uiComponentsRoot)) {
        if (!file.endsWith('.blade.php')) continue;
        const name = file.replace(/\.blade\.php$/, '');
        const content = fs.readFileSync(path.join(uiComponentsRoot, file), 'utf8');
        const required = new Set();
        const optional = new Set();

        const propsMatch = content.match(/@props\s*\(\s*\[([\s\S]*?)\]\s*\)/);
        if (propsMatch) {
            const body = propsMatch[1].replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
            let depth = 0;
            let token = '';
            const entries = [];
            for (const ch of body) {
                if (ch === '[' || ch === '(') depth++;
                else if (ch === ']' || ch === ')') depth--;
                if (ch === ',' && depth === 0) {
                    if (token.trim()) entries.push(token.trim());
                    token = '';
                } else {
                    token += ch;
                }
            }
            if (token.trim()) entries.push(token.trim());

            for (const entry of entries) {
                const kv = entry.match(/^['"]([A-Za-z0-9_]+)['"]\s*=>/);
                if (kv) {
                    optional.add(kv[1]);
                } else {
                    const req = entry.match(/^['"]([A-Za-z0-9_]+)['"]$/);
                    if (req) required.add(req[1]);
                }
            }
        }

        const acceptedKeys = new Set();
        for (const p of [...required, ...optional]) {
            acceptedKeys.add(p.toLowerCase());
            acceptedKeys.add(toKebab(p));
        }
        schemas.set(name, { required, optional, acceptedKeys });
    }
    return schemas;
}

function parseValidIcons() {
    const iconFile = path.join(uiComponentsRoot, 'icon.blade.php');
    const icons = new Set();
    if (!fs.existsSync(iconFile)) return icons;
    const content = fs.readFileSync(iconFile, 'utf8');
    for (const m of content.matchAll(/@case\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
        icons.add(m[1]);
    }
    return icons;
}

function auditBladeComponentUsages(rel, content, schemas, validIcons, errors) {
    // Match <x-ui.component-name ...> (handling multiline attributes)
    const tagRegex = /<x-ui\.([a-z0-9-]+)\b((?:[^>"']|"[^"]*"|'[^']*')*?)\/?>/gi;
    for (const match of content.matchAll(tagRegex)) {
        const compName = match[1];
        const attrChunk = match[2] || '';
        const schema = schemas.get(compName);

        if (!schema) {
            errors.push(`[UNKNOWN_UI_COMPONENT] ${rel}: komponen <x-ui.${compName}> tidak ditemukan di resources/views/components/ui/.`);
            continue;
        }

        // Strip Blade directives inside tag (e.g. @if(...) ... @endif) before reading attrs
        const cleanedChunk = attrChunk
            .replace(/@[a-z]+\s*\([^)]*\)/gi, ' ')
            .replace(/@end[a-z]+/gi, ' ')
            .replace(/\{\{[\s\S]*?\}\}/g, ' ');

        const providedNormalized = new Set();
        const attrRegex = /(?:\s|^)(:?:?[@a-zA-Z_][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;

        for (const am of cleanedChunk.matchAll(attrRegex)) {
            const rawAttr = am[1];
            const val = am[2] ?? am[3] ?? '';
            const isBound = rawAttr.startsWith(':');
            const attrName = rawAttr.replace(/^:+/, '');
            const lower = attrName.toLowerCase();

            // Skip Alpine/Livewire/HTML data & aria attrs
            if (
                lower.startsWith('data-') ||
                lower.startsWith('aria-') ||
                lower.startsWith('x-') ||
                lower.startsWith('@') ||
                lower.startsWith('wire:')
            ) {
                continue;
            }

            providedNormalized.add(lower);

            // Validate known component prop OR standard HTML attribute
            if (!schema.acceptedKeys.has(lower) && !allowedHtmlAttrs.has(lower)) {
                errors.push(
                    `[UNKNOWN_UI_PROP] ${rel}: prop "${attrName}" tidak dikenali pada <x-ui.${compName}> (cek @props komponen).`
                );
            }

            // Validate static icon names on <x-ui.icon name="..."> or icon="..." props
            if (!isBound && val && !val.includes('{{') && ((compName === 'icon' && lower === 'name') || lower === 'icon')) {
                if (validIcons.size > 0 && !validIcons.has(val)) {
                    errors.push(
                        `[UNKNOWN_ICON_NAME] ${rel}: ikon "${val}" pada <x-ui.${compName}> tidak ada di components/ui/icon.blade.php.`
                    );
                }
            }
        }

        // Check required props
        for (const reqProp of schema.required) {
            if (!providedNormalized.has(reqProp.toLowerCase()) && !providedNormalized.has(toKebab(reqProp))) {
                errors.push(
                    `[MISSING_REQUIRED_PROP] ${rel}: <x-ui.${compName}> wajib menyertakan prop "${reqProp}" / "${toKebab(reqProp)}".`
                );
            }
        }
    }
}

function auditCssTokensAndRules(errors) {
    if (!fs.existsSync(appCssPath)) {
        errors.push('[MISSING_APP_CSS] resources/css/app.css tidak ditemukan.');
        return { definedCount: 0, checkedRefCount: 0 };
    }

    const css = fs.readFileSync(appCssPath, 'utf8');
    // Strip CSS comments
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');

    // 1. Collect all defined CSS custom properties (--name: ...)
    const definedTokens = new Set();
    for (const m of stripped.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
        definedTokens.add(m[1]);
    }

    // 2. Check all var(--name) references without fallback value
    const checkedPrefixes = ['--palette-', '--brand-', '--ui-', '--metric-', '--shell-', '--pt-'];
    let checkedRefCount = 0;
    const reportedUndefined = new Set();

    for (const m of stripped.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(,)?/g)) {
        const token = m[1];
        const hasFallback = Boolean(m[2]);
        if (!checkedPrefixes.some((p) => token.startsWith(p))) continue;
        checkedRefCount++;
        if (!definedTokens.has(token) && !hasFallback && !reportedUndefined.has(token)) {
            reportedUndefined.add(token);
            errors.push(
                `[UNDEFINED_CSS_TOKEN] resources/css/app.css: token "${token}" dipakai di var() tetapi tidak pernah didefinisikan (risiko color-mix/border transparan diam-diam).`
            );
        }
    }

    // 3. Guard against Dark Mode base metric card overriding hover or feature variant (REG-UI-004 / REG-UI-006)
    const darkBaseIdx = stripped.indexOf('html[data-app-mode="dark"] .ui-metric-card:not(.ui-metric-card--feature)');
    const darkHoverIdx = stripped.indexOf('html[data-app-mode="dark"] .ui-metric-card.ui-metric-card--interactive');
    if (darkBaseIdx === -1) {
        errors.push('[CSS_CARD_GUARD] resources/css/app.css: rule dark mode .ui-metric-card harus mengecualikan --feature agar tidak menimpa gradient spotlight.');
    }
    if (darkHoverIdx === -1 || (darkBaseIdx !== -1 && darkHoverIdx < darkBaseIdx)) {
        errors.push('[CSS_CARD_GUARD] resources/css/app.css: rule hover Dark Mode .ui-metric-card--interactive harus berada setelah rule base Dark Mode.');
    }
    if (!stripped.includes('.ui-metric-card.ui-metric-card--feature.ui-metric-card--interactive:hover')) {
        errors.push('[CSS_CARD_GUARD] resources/css/app.css: .ui-metric-card--feature wajib punya rule hover interaktif eksplisit (Light & Dark).');
    }

    return { definedCount: definedTokens.size, checkedRefCount };
}

const errors = [];
const schemas = parseUiComponentSchemas();
const validIcons = parseValidIcons();
const adoptedViews = walkBladeFiles(viewsRoot, false);
const uiComponentViews = walkBladeFiles(uiComponentsRoot, true);

for (const rel of adoptedViews) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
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

    // 6. Validate <x-ui.*> props & icon names
    auditBladeComponentUsages(rel, content, schemas, validIcons, errors);
}

// Also audit <x-ui.*> components themselves for emoji, confirm/alert, and nested component usages
for (const rel of uiComponentViews) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    if (/\bconfirm\s*\(/.test(content) || /\balert\s*\(/.test(content)) {
        errors.push(`[FORBIDDEN_NATIVE_DIALOG] ${rel}: komponen fondasi dilarang memakai confirm()/alert().`);
    }
    if (/[\u{1F300}-\u{1FAFF}]/u.test(content)) {
        errors.push(`[FORBIDDEN_EMOJI] ${rel}: komponen fondasi dilarang memakai emoji.`);
    }
    auditBladeComponentUsages(rel, content, schemas, validIcons, errors);
}

const cssStats = auditCssTokensAndRules(errors);

if (errors.length > 0) {
    console.error('UI Audit FAILED:');
    for (const err of errors) console.error(' - ' + err);
    process.exit(1);
}

console.log(
    `UI Audit PASSED (${adoptedViews.length} views, ${uiComponentViews.length} UI components, ${cssStats.definedCount} CSS tokens / ${cssStats.checkedRefCount} var() refs verified).`
);
