import { test, expect } from '@playwright/test';

/**
 * Parse rgb()/rgba()/color(srgb r g b) computed CSS colors into { r, g, b, a } (0..255, alpha 0..1)
 */
function parseCssColor(raw) {
    if (!raw) return { r: 0, g: 0, b: 0, a: 0 };

    const srgb = raw.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/i);
    if (srgb) {
        return {
            r: parseFloat(srgb[1]) * 255,
            g: parseFloat(srgb[2]) * 255,
            b: parseFloat(srgb[3]) * 255,
            a: srgb[4] !== undefined ? parseFloat(srgb[4]) : 1,
        };
    }

    const rgb = raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/i);
    if (rgb) {
        return {
            r: parseFloat(rgb[1]),
            g: parseFloat(rgb[2]),
            b: parseFloat(rgb[3]),
            a: rgb[4] !== undefined ? parseFloat(rgb[4]) : 1,
        };
    }

    return { r: 0, g: 0, b: 0, a: 0 };
}

function relativeLuminance(color) {
    // Perceived brightness 0..255 weighted by alpha
    return (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) * color.a;
}

function parseTranslateY(transform) {
    if (!transform || transform === 'none') return 0;
    const m = transform.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*([-\d.]+)\)/);
    return m ? parseFloat(m[1]) : 0;
}

async function setAppearance(page, mode, palette = 'tolerant') {
    await page.addInitScript(({ m, p }) => {
        localStorage.setItem('ketoko_app_mode', m);
        localStorage.setItem('ketoko_app_palette', p);
    }, { m: mode, p: palette });
}

test.describe('Lapis 3 UI/UX: Smoke, Console, Overflow (Desktop & Mobile)', () => {
    const routes = [
        '/planning',
        '/planning?tab=non_group',
        '/planning/cart',
        '/imports',
        '/items',
        '/groups',
        '/groups/create',
        '/brands',
        '/brands/create',
        '/settings',
    ];

    test('seluruh halaman utama render bersih tanpa console/page error & tanpa overflow horizontal (Desktop 1440px)', async ({ page }) => {
        const consoleErrors = [];
        const pageErrors = [];
        const failedAssets = [];

        page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(`${page.url()}: ${msg.text()}`);
        });
        page.on('pageerror', (err) => pageErrors.push(`${page.url()}: ${err.message}`));
        page.on('response', (res) => {
            if (res.url().startsWith('http://127.0.0.1:8010') && res.status() >= 400) {
                failedAssets.push(`${res.status()} ${res.url()}`);
            }
        });

        for (const route of routes) {
            const resp = await page.goto(route, { waitUntil: 'networkidle' });
            expect(resp?.status(), `Route ${route} harus HTTP 200`).toBe(200);
            await expect(page.locator('[data-ui-page]')).toBeVisible();

            const overflow = await page.evaluate(() => ({
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
            }));
            expect(
                overflow.scrollWidth,
                `Route ${route} desktop tidak boleh overflow horizontal (${overflow.scrollWidth} > ${overflow.innerWidth})`
            ).toBeLessThanOrEqual(overflow.innerWidth + 1);
        }

        expect(consoleErrors, `Console errors ditemukan:\n${consoleErrors.join('\n')}`).toEqual([]);
        expect(pageErrors, `Page errors ditemukan:\n${pageErrors.join('\n')}`).toEqual([]);
        expect(failedAssets, `Asset/request gagal:\n${failedAssets.join('\n')}`).toEqual([]);
    });

    test('seluruh halaman utama bebas overflow horizontal pada viewport Mobile (390x844)', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });

        for (const route of ['/planning', '/planning/cart', '/items', '/groups', '/brands', '/settings']) {
            const resp = await page.goto(route, { waitUntil: 'networkidle' });
            expect(resp?.status()).toBe(200);

            const overflow = await page.evaluate(() => ({
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
            }));
            expect(
                overflow.scrollWidth,
                `Route ${route} mobile tidak boleh overflow horizontal (${overflow.scrollWidth} > ${overflow.innerWidth})`
            ).toBeLessThanOrEqual(overflow.innerWidth + 1);
        }
    });
});

test.describe('Lapis 3 UI/UX: Metric Card Computed-Style, Border & Hover (Light & Dark)', () => {
    for (const mode of ['light', 'dark']) {
        test(`4 KPI card termasuk card inti kanan (--feature) konsisten terangkat, border tegas & shadow/glow berubah saat hover (${mode} mode)`, async ({ page }) => {
            await setAppearance(page, mode, 'tolerant');
            await page.goto('/planning', { waitUntil: 'networkidle' });

            const htmlMode = await page.locator('html').getAttribute('data-app-mode');
            expect(htmlMode).toBe(mode);

            const cards = page.locator('.ui-metrics-grid .ui-metric-card');
            await expect(cards).toHaveCount(4);

            // REG-UI-005: Tidak boleh ada card yang aktif (aria-current="true") pada load default
            await expect(page.locator('.ui-metrics-grid .ui-metric-card[aria-current="true"]')).toHaveCount(0);

            // Verifikasi body background sesuai mode (Raven 950 di dark, subtle terang di light)
            const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
            const bodyLum = relativeLuminance(parseCssColor(bodyBg));
            if (mode === 'dark') {
                expect(bodyLum, 'Dark mode body harus gelap (raven-950)').toBeLessThan(25);
            } else {
                expect(bodyLum, 'Light mode body harus terang').toBeGreaterThan(220);
            }

            for (let i = 0; i < 4; i++) {
                const card = cards.nth(i);
                const label = (await card.locator('.ui-metric-label').textContent())?.trim() || `Card #${i + 1}`;

                // Move mouse away first to guarantee resting state
                await page.mouse.move(0, 0);
                await page.waitForTimeout(260);

                const rest = await card.evaluate((el) => {
                    const cs = getComputedStyle(el);
                    return {
                        borderTopColor: cs.borderTopColor,
                        borderTopWidth: cs.borderTopWidth,
                        boxShadow: cs.boxShadow,
                        transform: cs.transform,
                        isFeature: el.classList.contains('ui-metric-card--feature'),
                    };
                });

                const restColor = parseCssColor(rest.borderTopColor);
                expect(parseFloat(rest.borderTopWidth), `${label} (${mode}): wajib punya border 1px`).toBeGreaterThanOrEqual(1);
                expect(restColor.a, `${label} (${mode}): border tidak boleh transparan (REG-UI-001)`).toBeGreaterThan(0.15);

                // Hover card and wait for 200ms CSS transition to settle
                await card.hover();
                await page.waitForTimeout(280);

                const hovered = await card.evaluate((el) => {
                    const cs = getComputedStyle(el);
                    return {
                        borderTopColor: cs.borderTopColor,
                        boxShadow: cs.boxShadow,
                        transform: cs.transform,
                    };
                });

                const hoverColor = parseCssColor(hovered.borderTopColor);

                // 1. Wajib terangkat (translateY(-2px)) — termasuk card inti sebelah kanan!
                const restY = parseTranslateY(rest.transform);
                const hoverY = parseTranslateY(hovered.transform);
                expect(
                    hoverY,
                    `${label} (${mode}): wajib terangkat ke atas saat hover (restY=${restY}, hoverY=${hoverY})`
                ).toBeLessThan(restY - 1);

                // 2. Border wajib berubah saat hover (tidak beku)
                expect(
                    hovered.borderTopColor,
                    `${label} (${mode}): warna border harus merespons saat hover`
                ).not.toBe(rest.borderTopColor);

                // 3. Di Dark Mode, border saat hover WAJIB LEBIH TERANG, dilarang redup (REG-UI-006)!
                if (mode === 'dark') {
                    const restLum = relativeLuminance(restColor);
                    const hoverLum = relativeLuminance(hoverColor);
                    expect(
                        hoverLum,
                        `${label} (dark): border saat hover HARUS lebih terang, tidak boleh redup (rest=${rest.borderTopColor} lum=${restLum.toFixed(1)}, hover=${hovered.borderTopColor} lum=${hoverLum.toFixed(1)})`
                    ).toBeGreaterThan(restLum + 8);
                }

                // 4. Shadow / glow wajib berubah dan menguat saat hover
                expect(
                    hovered.boxShadow,
                    `${label} (${mode}): shadow/glow harus berubah saat hover`
                ).not.toBe(rest.boxShadow);
                expect(hovered.boxShadow, `${label} (${mode}): boxShadow tidak boleh none`).not.toBe('none');
            }
        });
    }
});

test.describe('Lapis 3 UI/UX: Interaksi Komponen Fondasi Nyata', () => {
    test('Ctrl+K Command Palette, Filter Panel, Chip-Select opaque dropdown, Tom Select, dan Table Expand berfungsi', async ({ page }) => {
        await page.goto('/planning', { waitUntil: 'networkidle' });

        // 1. Ctrl+K Command Palette
        await page.keyboard.press('Control+k');
        const cmdDialog = page.locator('#cmd-palette-modal');
        await expect(cmdDialog).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(cmdDialog).toBeHidden();

        // 2. Filter panel open & Chip-Select dropdown background solid/opaque (tidak tembus)
        const filterPanel = page.locator('[data-ui-filter-panel]').first();
        const isOpen = await filterPanel.evaluate((el) => el.hasAttribute('open'));
        if (!isOpen) {
            await filterPanel.locator('summary').click();
        }
        const chipPicker = page.locator('[data-ui-chip-picker]').first();
        await chipPicker.locator('.ui-chip-input').click();
        const chipDropdown = chipPicker.locator('.ui-chip-dropdown');
        await expect(chipDropdown).toBeVisible();
        const dropdownBg = await chipDropdown.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(parseCssColor(dropdownBg).a, 'Dropdown chip-select wajib opaque (alpha = 1)').toBe(1);
        await page.keyboard.press('Escape');

        // 3. Tom Select single searchable dropdown terinisialisasi & punya kotak search popup
        const tsWrapper = page.locator('.ts-wrapper.ui-tom-select').first();
        if (await tsWrapper.count()) {
            await tsWrapper.locator('.ts-control').click();
            await expect(tsWrapper.locator('.ts-dropdown .dropdown-input')).toBeVisible();
            await page.keyboard.press('Escape');
        }

        // 4. Table Expand Mode toggle
        const expandBtn = page.locator('[data-ui-table-expand]').first();
        await expandBtn.click();
        await expect(page.locator('body')).toHaveClass(/is-ui-table-expanded/);
        await expandBtn.click();
        await expect(page.locator('body')).not.toHaveClass(/is-ui-table-expanded/);
    });

    test('Row Action Menu 3-titik (⋮) membuka popover tidak terpotong & bisa ditutup', async ({ page }) => {
        await page.goto('/items', { waitUntil: 'networkidle' });
        const actionMenu = page.locator('[data-ui-actions]').first();
        if (await actionMenu.count()) {
            await actionMenu.locator('summary').click();
            const popover = page.locator('[data-ui-action-menu]:popover-open');
            await expect(popover).toBeVisible();
            const box = await popover.boundingBox();
            expect(box?.width || 0).toBeGreaterThan(100);
            expect(box?.height || 0).toBeGreaterThan(40);
            await popover.locator('[data-close-row-actions]').click();
            await expect(page.locator('[data-ui-action-menu]:popover-open')).toHaveCount(0);
        }
    });
});
