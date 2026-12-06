import { test, expect } from "@playwright/test";

/**
 * Parse rgb()/rgba()/color(srgb r g b) computed CSS colors into { r, g, b, a } (0..255, alpha 0..1)
 */
function parseCssColor(raw) {
    if (!raw) return { r: 0, g: 0, b: 0, a: 0 };

    const srgb = raw.match(
        /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/i,
    );
    if (srgb) {
        return {
            r: parseFloat(srgb[1]) * 255,
            g: parseFloat(srgb[2]) * 255,
            b: parseFloat(srgb[3]) * 255,
            a: srgb[4] !== undefined ? parseFloat(srgb[4]) : 1,
        };
    }

    const oklab = raw.match(
        /oklab\(\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i,
    );
    if (oklab) {
        const l = Math.max(0, Math.min(1, parseFloat(oklab[1]))) * 255;
        return {
            r: l,
            g: l,
            b: l,
            a: oklab[4] !== undefined ? parseFloat(oklab[4]) : 1,
        };
    }

    const rgb = raw.match(
        /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/i,
    );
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
    if (!transform || transform === "none") return 0;
    const m = transform.match(
        /matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*([-\d.]+)\)/,
    );
    return m ? parseFloat(m[1]) : 0;
}

async function setAppearance(page, mode, palette = "tolerant") {
    await page.addInitScript(
        ({ m, p }) => {
            localStorage.setItem("ketoko_app_mode", m);
            localStorage.setItem("ketoko_app_palette", p);
        },
        { m: mode, p: palette },
    );
}

test.describe("Lapis 3 UI/UX: Smoke, Console, Overflow (Desktop & Mobile)", () => {
    const routes = [
        "/planning",
        "/planning?tab=non_group",
        "/planning/cart",
        "/imports",
        "/items",
        "/groups",
        "/groups/create",
        "/brands",
        "/brands/create",
        "/settings",
    ];

    test("seluruh halaman utama render bersih tanpa console/page error & tanpa overflow horizontal (Desktop 1440px)", async ({
        page,
    }) => {
        const consoleErrors = [];
        const pageErrors = [];
        const failedAssets = [];

        page.on("console", (msg) => {
            if (msg.type() === "error")
                consoleErrors.push(`${page.url()}: ${msg.text()}`);
        });
        page.on("pageerror", (err) =>
            pageErrors.push(`${page.url()}: ${err.message}`),
        );
        page.on("response", (res) => {
            if (
                res.url().startsWith("http://127.0.0.1:8010") &&
                res.status() >= 400
            ) {
                failedAssets.push(`${res.status()} ${res.url()}`);
            }
        });

        for (const route of routes) {
            const resp = await page.goto(route, { waitUntil: "networkidle" });
            expect(resp?.status(), `Route ${route} harus HTTP 200`).toBe(200);
            await expect(page.locator("[data-ui-page]")).toBeVisible();

            const overflow = await page.evaluate(() => ({
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
            }));
            expect(
                overflow.scrollWidth,
                `Route ${route} desktop tidak boleh overflow horizontal (${overflow.scrollWidth} > ${overflow.innerWidth})`,
            ).toBeLessThanOrEqual(overflow.innerWidth + 1);
        }

        expect(
            consoleErrors,
            `Console errors ditemukan:\n${consoleErrors.join("\n")}`,
        ).toEqual([]);
        expect(
            pageErrors,
            `Page errors ditemukan:\n${pageErrors.join("\n")}`,
        ).toEqual([]);
        expect(
            failedAssets,
            `Asset/request gagal:\n${failedAssets.join("\n")}`,
        ).toEqual([]);
    });

    test("seluruh halaman utama bebas overflow horizontal pada viewport Mobile (390x844)", async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 });

        for (const route of [
            "/planning",
            "/planning/cart",
            "/items",
            "/groups",
            "/brands",
            "/settings",
        ]) {
            const resp = await page.goto(route, { waitUntil: "networkidle" });
            expect(resp?.status()).toBe(200);

            const overflow = await page.evaluate(() => ({
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
            }));
            expect(
                overflow.scrollWidth,
                `Route ${route} mobile tidak boleh overflow horizontal (${overflow.scrollWidth} > ${overflow.innerWidth})`,
            ).toBeLessThanOrEqual(overflow.innerWidth + 1);
        }
    });
});

test.describe("Lapis 3 UI/UX: Metric Card Computed-Style, Border & Hover (Light & Dark)", () => {
    for (const mode of ["light", "dark"]) {
        test(`4 KPI card termasuk card inti kanan (--feature) konsisten terangkat, border tegas & shadow/glow berubah saat hover (${mode} mode)`, async ({
            page,
        }) => {
            await setAppearance(page, mode, "tolerant");
            await page.goto("/planning", { waitUntil: "networkidle" });

            const htmlMode = await page
                .locator("html")
                .getAttribute("data-app-mode");
            expect(htmlMode).toBe(mode);

            const cards = page.locator(".ui-metrics-grid .ui-metric-card");
            await expect(cards).toHaveCount(4);

            // REG-UI-005: Tidak boleh ada card yang aktif (aria-current="true") pada load default
            await expect(
                page.locator(
                    '.ui-metrics-grid .ui-metric-card[aria-current="true"]',
                ),
            ).toHaveCount(0);

            // Verifikasi body background sesuai mode (Raven 950 di dark, subtle terang di light)
            const bodyBg = await page.evaluate(
                () => getComputedStyle(document.body).backgroundColor,
            );
            const bodyLum = relativeLuminance(parseCssColor(bodyBg));
            if (mode === "dark") {
                expect(
                    bodyLum,
                    "Dark mode body harus gelap (raven-950)",
                ).toBeLessThan(25);
            } else {
                expect(bodyLum, "Light mode body harus terang").toBeGreaterThan(
                    220,
                );
            }

            for (let i = 0; i < 4; i++) {
                const card = cards.nth(i);
                const label =
                    (
                        await card.locator(".ui-metric-label").textContent()
                    )?.trim() || `Card #${i + 1}`;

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
                        isFeature: el.classList.contains(
                            "ui-metric-card--feature",
                        ),
                    };
                });

                const restColor = parseCssColor(rest.borderTopColor);
                expect(
                    parseFloat(rest.borderTopWidth),
                    `${label} (${mode}): wajib punya border 1px`,
                ).toBeGreaterThanOrEqual(1);
                expect(
                    restColor.a,
                    `${label} (${mode}): border tidak boleh transparan (REG-UI-001)`,
                ).toBeGreaterThan(0.15);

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
                    `${label} (${mode}): wajib terangkat ke atas saat hover (restY=${restY}, hoverY=${hoverY})`,
                ).toBeLessThan(restY - 1);

                // 2. Border wajib berubah saat hover (tidak beku)
                expect(
                    hovered.borderTopColor,
                    `${label} (${mode}): warna border harus merespons saat hover`,
                ).not.toBe(rest.borderTopColor);

                // 3. Di Dark Mode, border saat hover WAJIB LEBIH TERANG, dilarang redup (REG-UI-006)!
                if (mode === "dark") {
                    const restLum = relativeLuminance(restColor);
                    const hoverLum = relativeLuminance(hoverColor);
                    expect(
                        hoverLum,
                        `${label} (dark): border saat hover HARUS lebih terang, tidak boleh redup (rest=${rest.borderTopColor} lum=${restLum.toFixed(1)}, hover=${hovered.borderTopColor} lum=${hoverLum.toFixed(1)})`,
                    ).toBeGreaterThan(restLum + 8);
                }

                // 4. Shadow / glow wajib berubah dan menguat saat hover
                expect(
                    hovered.boxShadow,
                    `${label} (${mode}): shadow/glow harus berubah saat hover`,
                ).not.toBe(rest.boxShadow);
                expect(
                    hovered.boxShadow,
                    `${label} (${mode}): boxShadow tidak boleh none`,
                ).not.toBe("none");
            }
        });
    }
});

test.describe("Lapis 3 UI/UX: Interaksi Komponen Fondasi Nyata", () => {
    test("Sidebar right border, Topbar tanpa duplikasi solid CTA, Filter default collapsed, Ctrl+K, Table Expand & Micro-Pill Info Dialog berfungsi", async ({
        page,
    }) => {
        await page.goto("/planning", { waitUntil: "networkidle" });

        // 1. REG-UI-011: Sidebar wajib memiliki border kanan tegas (>= 1px, non-transparan)
        const sidebarBorder = await page
            .locator(".app-shell-sidebar")
            .evaluate((el) => {
                const cs = getComputedStyle(el);
                return {
                    width: parseFloat(cs.borderRightWidth),
                    color: cs.borderRightColor,
                };
            });
        expect(
            sidebarBorder.width,
            "Sidebar wajib punya border-right >= 1px",
        ).toBeGreaterThanOrEqual(1);
        expect(
            parseCssColor(sidebarBorder.color).a,
            "Sidebar border-right tidak boleh transparan",
        ).toBeGreaterThan(0.5);

        // 2. REG-UI-012: Topbar tidak boleh memuat tombol solid primary kembar dengan header halaman
        await expect(
            page.locator('.app-shell-header [data-ui-action="solid"]'),
        ).toHaveCount(0);

        // 3. REG-UI-013: Filter Panel /planning default collapsed sehingga baris tabel langsung tampil above-the-fold
        const filterPanel = page.locator("[data-ui-filter-panel]").first();
        const isInitiallyOpen = await filterPanel.evaluate((el) =>
            el.hasAttribute("open"),
        );
        expect(
            isInitiallyOpen,
            "Filter Panel /planning harus default collapsed agar tabel terlihat above-the-fold",
        ).toBe(false);
        const firstRowBox = await page
            .locator(".ui-data-table tbody tr")
            .first()
            .boundingBox();
        expect(
            firstRowBox?.y || 9999,
            "Baris pertama tabel harus terlihat above-the-fold pada viewport 900px",
        ).toBeLessThan(860);

        // 4. REG-UI-014: Klik micro-pill penjelas (+sub / Timpang) membuka dialog <x-ui.info-help> & tidak mepet horizontal dengan angka
        const subCell = page
            .locator(".ui-data-table td.ui-col-num:has(.ui-micro-pill-btn)")
            .first();
        if (await subCell.count()) {
            const numBox = await subCell
                .locator("strong")
                .first()
                .boundingBox();
            const pill = subCell.locator(".ui-micro-pill-btn").first();
            const pillBox = await pill.boundingBox();
            expect(
                pillBox.y,
                "Pill substitusi harus berada di baris ke-2 di bawah angka, tidak mepet horizontal (REG-UI-014)",
            ).toBeGreaterThanOrEqual(numBox.y + numBox.height - 2);

            await pill.click();
            const openDialog = page.locator("dialog.ui-help-dialog[open]");
            await expect(openDialog).toBeVisible();

            // REG-UI-015: Dialog di dalam <td class="ui-col-num"> dilarang mewarisi nowrap/right-align atau memunculkan horizontal scrollbar
            const dialogMetrics = await openDialog.evaluate((el) => {
                const cs = getComputedStyle(el);
                return {
                    scrollWidth: el.scrollWidth,
                    clientWidth: el.clientWidth,
                    whiteSpace: cs.whiteSpace,
                    textAlign: cs.textAlign,
                };
            });
            expect(
                dialogMetrics.whiteSpace,
                "Dialog info wajib white-space: normal (REG-UI-015)",
            ).toBe("normal");
            expect(
                dialogMetrics.textAlign,
                "Dialog info wajib text-align: left (REG-UI-015)",
            ).toBe("left");
            expect(
                dialogMetrics.scrollWidth,
                `Dialog info tidak boleh punya scrollbar horizontal (${dialogMetrics.scrollWidth} > ${dialogMetrics.clientWidth})`,
            ).toBeLessThanOrEqual(dialogMetrics.clientWidth + 1);
            await expect(
                openDialog.locator(".ui-dialog-icon-badge"),
            ).toBeVisible();
            await expect(
                openDialog.locator(".ui-dialog-list li").first(),
            ).toBeVisible();
            await expect(openDialog.locator(".ui-dialog-note")).toBeVisible();

            // REG-UI-018: Tombol close X memakai SVG presisi tepat di tengah kotak 32x32
            const closeBtn = openDialog.locator(".ui-dialog-close");
            const closeBox = await closeBtn.boundingBox();
            const closeSvgBox = await closeBtn.locator("svg").boundingBox();
            expect(
                closeSvgBox,
                "Tombol close modal wajib memakai ikon SVG (bukan &times;)",
            ).not.toBeNull();
            const dx = Math.abs(
                closeBox.x +
                    closeBox.width / 2 -
                    (closeSvgBox.x + closeSvgBox.width / 2),
            );
            const dy = Math.abs(
                closeBox.y +
                    closeBox.height / 2 -
                    (closeSvgBox.y + closeSvgBox.height / 2),
            );
            expect(
                dx,
                `Ikon X close harus rata tengah horizontal (dx=${dx})`,
            ).toBeLessThanOrEqual(1.5);
            expect(
                dy,
                `Ikon X close harus rata tengah vertikal (dy=${dy})`,
            ).toBeLessThanOrEqual(1.5);

            await openDialog.locator("[data-ui-help-close]").first().click();
            await expect(openDialog).toHaveCount(0);
        }

        // 5. Ctrl+K Command Palette
        await page.keyboard.press("Control+k");
        const cmdDialog = page.locator("#cmd-palette-modal");
        await expect(cmdDialog).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(cmdDialog).toBeHidden();

        // 6. Table Expand Mode toggle
        const expandBtn = page.locator("[data-ui-table-expand]").first();
        await expandBtn.click();
        await expect(page.locator("body")).toHaveClass(/is-ui-table-expanded/);
        await expandBtn.click();
        await expect(page.locator("body")).not.toHaveClass(
            /is-ui-table-expanded/,
        );
    });

    test("REG-UI-010: Filter Drawer 440px merender form 1 kolom rapi tanpa overlap/clipping & Filter Multi-Select 38px berfungsi", async ({
        page,
    }) => {
        await page.goto("/planning", { waitUntil: "networkidle" });

        // Buka Filter Drawer dari tombol toolbar tabel
        await page.locator("[data-ui-open-filter-drawer]").first().click();
        const drawer = page.locator("#ui-filter-drawer.open");
        await expect(drawer).toBeVisible();
        await page.waitForTimeout(240);

        const drawerBox = await drawer.boundingBox();
        expect(drawerBox?.width || 0).toBeGreaterThan(320);

        // Semua field kontrol di dalam grid drawer wajib 1 kolom vertikal (tidak saling tabrak & tidak keluar batas drawer)
        const controlLocators = drawer.locator(
            "#planning-filter-form .grid [data-ui-fms-trigger], #planning-filter-form .grid .ui-control, #planning-filter-form .grid .ts-wrapper.ui-tom-select .ts-control",
        );
        const count = await controlLocators.count();
        expect(count).toBeGreaterThanOrEqual(5);

        let prevBottom = -1;
        for (let i = 0; i < count; i++) {
            const box = await controlLocators.nth(i).boundingBox();
            expect(
                box,
                `Kontrol filter #${i} harus terlihat di drawer`,
            ).not.toBeNull();
            expect(
                box.x,
                `Kontrol #${i} tidak boleh melewati sisi kiri drawer`,
            ).toBeGreaterThanOrEqual(drawerBox.x);
            expect(
                box.x + box.width,
                `Kontrol #${i} tidak boleh terpotong di sisi kanan drawer`,
            ).toBeLessThanOrEqual(drawerBox.x + drawerBox.width + 1);
            expect(
                box.height,
                `Kontrol #${i} tinggi minimal seragam 36-42px`,
            ).toBeGreaterThanOrEqual(36);
            if (prevBottom >= 0) {
                expect(
                    box.y,
                    `Kontrol #${i} di Filter Drawer harus bertumpuk 1 kolom tanpa overlap vertikal (y=${box.y}, prevBottom=${prevBottom})`,
                ).toBeGreaterThanOrEqual(prevBottom - 1);
            }
            prevBottom = box.y + box.height;
        }

        // Buka Filter Multi-Select (Scope Cabang) di dalam drawer -> popover harus opaque & muat di dalam drawer
        const fms = drawer.locator("[data-ui-fms]").first();
        await fms.locator("[data-ui-fms-trigger]").click();
        const fmsPopover = fms.locator("[data-ui-fms-popover]");
        await expect(fmsPopover).toBeVisible();
        const popBg = await fmsPopover.evaluate(
            (el) => getComputedStyle(el).backgroundColor,
        );
        expect(
            parseCssColor(popBg).a,
            "Popover filter-multi-select wajib opaque (alpha = 1)",
        ).toBe(1);
        const popBox = await fmsPopover.boundingBox();
        expect(popBox.x + popBox.width).toBeLessThanOrEqual(
            drawerBox.x + drawerBox.width + 1,
        );

        // Tutup drawer
        await drawer.locator("[data-ui-close-filter-drawer]").click();
        await expect(page.locator("#ui-filter-drawer.open")).toHaveCount(0);
    });

    test("Chip-Select form (/groups/create) dropdown opaque & Row Action Menu 3-titik (/items) membuka popover tidak terpotong", async ({
        page,
    }) => {
        // 1. Multi-Chip Combobox di Form Master tetap utuh & opaque
        await page.goto("/groups/create", { waitUntil: "networkidle" });
        const chipPicker = page.locator("[data-ui-chip-picker]").first();
        await expect(chipPicker).toBeVisible();
        await chipPicker.locator(".ui-chip-input").click();
        const chipDropdown = chipPicker.locator(".ui-chip-dropdown");
        await expect(chipDropdown).toBeVisible();
        const dropdownBg = await chipDropdown.evaluate(
            (el) => getComputedStyle(el).backgroundColor,
        );
        expect(
            parseCssColor(dropdownBg).a,
            "Dropdown chip-select form wajib opaque (alpha = 1)",
        ).toBe(1);
        await page.keyboard.press("Escape");

        // 2. Row Action Menu 3-titik (⋮) di tabel
        await page.goto("/items", { waitUntil: "networkidle" });
        const actionMenu = page.locator("[data-ui-actions]").first();
        if (await actionMenu.count()) {
            await actionMenu.locator("summary").click();
            const popover = page.locator("[data-ui-action-menu]:popover-open");
            await expect(popover).toBeVisible();
            const box = await popover.boundingBox();
            expect(box?.width || 0).toBeGreaterThan(100);
            expect(box?.height || 0).toBeGreaterThan(40);
            await popover.locator("[data-close-row-actions]").click();
            await expect(
                page.locator("[data-ui-action-menu]:popover-open"),
            ).toHaveCount(0);
        }
    });

    test("REG-UI-016 & REG-UI-017: SweetAlert2 Dark Mode, Toast Timer Progress Bar & Tab Tanpa Group tanpa tombol solid berulang", async ({
        page,
    }) => {
        await setAppearance(page, "dark", "tolerant");
        await page.goto("/planning?tab=non_group", {
            waitUntil: "networkidle",
        });

        // REG-UI-017: Baris tabel Tanpa Group wajib memakai soft primary (bukan solid primary berulang)
        await expect(
            page.locator('.ui-data-table tbody [data-ui-action="solid"]'),
        ).toHaveCount(0);

        // REG-UI-016a: AppDialogs.info di Dark Mode wajib memakai surface gelap (bukan popup putih bawaan SweetAlert2)
        await page.evaluate(() => {
            window.AppDialogs.info({
                title: "Verifikasi Modal Dark Mode",
                text: "Memastikan tema SweetAlert2 otomatis gelap & konsisten.",
            });
        });
        const swalPopup = page.locator(".swal2-popup.ui-swal-popup");
        await expect(swalPopup).toBeVisible();
        const swalBg = await swalPopup.evaluate(
            (el) => getComputedStyle(el).backgroundColor,
        );
        expect(
            relativeLuminance(parseCssColor(swalBg)),
            `SweetAlert2 popup di Dark Mode harus gelap (bukan putih): ${swalBg}`,
        ).toBeLessThan(45);
        await swalPopup.locator(".ui-swal-close").click();
        await expect(swalPopup).toBeHidden();

        // REG-UI-016b: AppDialogs.toast wajib menampilkan progress bar menyusut & background gelap di Dark Mode
        await page.evaluate(() => {
            window.AppDialogs.toast({
                title: "Berhasil Disimpan",
                text: "Item ditambahkan ke Cart.",
                icon: "success",
                timer: 3500,
            });
        });
        const toastPopup = page.locator(".swal2-popup.ui-swal-toast");
        await expect(toastPopup).toBeVisible();
        const toastBg = await toastPopup.evaluate(
            (el) => getComputedStyle(el).backgroundColor,
        );
        expect(
            relativeLuminance(parseCssColor(toastBg)),
            "Toast Dark Mode harus gelap",
        ).toBeLessThan(45);
        const progressBar = toastPopup.locator(".swal2-timer-progress-bar");
        await expect(progressBar).toBeVisible();
        const barBox = await progressBar.boundingBox();
        expect(
            barBox?.height || 0,
            "Toast wajib menampilkan timer progress bar terlihat",
        ).toBeGreaterThanOrEqual(2);

        // REG-UI-022 & REG-UI-023: Toast memakai custom SVG iconHtml (tidak pecah) dengan warna --ui-success yang sama dengan progress bar
        const toastColors = await toastPopup.evaluate((el) => {
            const iconBox = el.querySelector(".swal2-icon");
            const svg = el.querySelector(".swal2-icon svg");
            const bar = el.querySelector(".swal2-timer-progress-bar");
            return {
                hasSvg: Boolean(svg),
                iconColor: iconBox ? getComputedStyle(iconBox).color : null,
                progressBarBg: bar
                    ? getComputedStyle(bar).backgroundColor
                    : null,
            };
        });
        expect(
            toastColors.hasSvg,
            "Toast wajib memakai custom SVG iconHtml agar tidak melenceng (REG-UI-023)",
        ).toBe(true);
        expect(
            toastColors.iconColor,
            "Warna ikon sukses Toast wajib sama dengan progress bar (--ui-success)",
        ).toBe(toastColors.progressBarBg);
    });

    test("REG-UI-019, REG-UI-020 & REG-UI-021: Compact Dropdown selected vs hover terpisah, Topbar Cart lega, Checkbox 18px, Ikon Button stroke 2 & Loading width stabil", async ({
        page,
    }) => {
        await setAppearance(page, "dark", "tolerant");
        await page.goto("/planning", { waitUntil: "networkidle" });

        // REG-UI-021b: Topbar Cart pill memiliki jarak lega (>= 6px) dari teks "Cart"
        const cartInner = page.locator(".app-topbar-cart-inner");
        const cartLabelBox = await cartInner
            .locator("> span")
            .first()
            .boundingBox();
        const cartBadgeBox = await cartInner
            .locator(".app-topbar-cart-badge")
            .boundingBox();
        expect(
            cartBadgeBox.x - (cartLabelBox.x + cartLabelBox.width),
            "Badge Cart di Topbar wajib punya gap >= 6px dari teks Cart (REG-UI-021)",
        ).toBeGreaterThanOrEqual(6);

        // Buka Filter Panel inline
        await page.locator("[data-ui-filter-panel] summary").first().click();

        // REG-UI-019 & REG-UI-021a: Custom compact Tom Select di filter membuka dropdown bertema gelap + memutar chevron + selected vs hover berbeda warna
        const compactTs = page
            .locator(".ts-wrapper.ui-tom-select.is-compact")
            .first();
        await expect(compactTs).toBeVisible();
        await compactTs.locator(".ts-control").click();
        await expect(compactTs).toHaveClass(/dropdown-active/);
        const tsDropdown = compactTs.locator(".ts-dropdown");
        await expect(tsDropdown).toBeVisible();
        const ddBg = await tsDropdown.evaluate(
            (el) => getComputedStyle(el).backgroundColor,
        );
        expect(
            relativeLuminance(parseCssColor(ddBg)),
            "Dropdown filter Dark Mode harus bertema gelap, bukan OS native",
        ).toBeLessThan(45);

        const nonSelectedOpt = tsDropdown
            .locator(".option:not(.selected)")
            .first();
        await nonSelectedOpt.hover();
        await page.waitForTimeout(160);
        const optStyles = await tsDropdown.evaluate((el) => {
            const sel = el.querySelector(".option.selected");
            const hov = el.querySelector(".option.active:not(.selected)");
            return {
                selBg: sel ? getComputedStyle(sel).backgroundColor : null,
                selBorder: sel ? getComputedStyle(sel).borderTopColor : null,
                hovBg: hov ? getComputedStyle(hov).backgroundColor : null,
            };
        });
        expect(
            optStyles.hovBg,
            "Warna hover opsi dropdown harus berbeda dari warna opsi terpilih agar tidak menyatu (REG-UI-021)",
        ).not.toBe(optStyles.selBg);
        expect(
            parseCssColor(optStyles.selBorder).a,
            `Opsi terpilih wajib punya border pemisah halus (got selBorder=${optStyles.selBorder}, selBg=${optStyles.selBg}, hovBg=${optStyles.hovBg})`,
        ).toBeGreaterThan(0.1);
        await page.keyboard.press("Escape");

        // REG-UI-020a: Checkbox .ui-checkbox ukuran 18x18px (bukan 13px native)
        const cbBox = await page
            .locator("#planning-filter-form input.ui-checkbox")
            .first()
            .boundingBox();
        expect(
            cbBox?.width || 0,
            "Checkbox .ui-checkbox minimal 18px",
        ).toBeGreaterThanOrEqual(17);
        expect(
            cbBox?.height || 0,
            "Checkbox .ui-checkbox minimal 18px",
        ).toBeGreaterThanOrEqual(17);

        // REG-UI-020b: Ikon di dalam .ui-btn stroke-width = 2 & AppButtons.setLoading menjaga lebar tombol
        const applyBtn = page.locator(
            '#planning-filter-form button[type="submit"].ui-btn',
        );
        const iconStroke = await applyBtn
            .locator("svg")
            .evaluate((el) => getComputedStyle(el).strokeWidth);
        expect(
            parseFloat(iconStroke),
            "Ikon button harus tegas (stroke-width >= 2)",
        ).toBeGreaterThanOrEqual(2);

        const beforeBox = await applyBtn.boundingBox();
        await applyBtn.evaluate((el) => window.AppButtons.setLoading(el, true));
        await expect(applyBtn).toHaveClass(/is-loading/);
        const duringBox = await applyBtn.boundingBox();
        expect(
            Math.abs(beforeBox.width - duringBox.width),
            "Lebar tombol tidak boleh bergeser saat loading",
        ).toBeLessThanOrEqual(1);
        await applyBtn.evaluate((el) =>
            window.AppButtons.setLoading(el, false),
        );
    });

    test("Halaman Impor 3 Tab (/imports) memakai dropzone fondasi, compact dropdown, & tabel riwayat ber-filter", async ({
        page,
    }) => {
        await page.goto("/imports", { waitUntil: "networkidle" });

        // Stok Mutasi memiliki 1 dropzone fokus
        await expect(page.locator("[data-ui-dropzone]")).toHaveCount(1);

        // Penjualan Cabang memiliki 1 dropzone & compact dropdown cabang
        await page.goto("/imports?tab=sales", { waitUntil: "networkidle" });
        await expect(page.locator("[data-ui-dropzone]")).toHaveCount(1);
        await expect(
            page.locator(
                "#sales-branch + .ts-wrapper.ui-tom-select.is-compact",
            ),
        ).toBeVisible();

        // Datasheet Item memiliki 1 dropzone fokus
        await page.goto("/imports?tab=datasheet", { waitUntil: "networkidle" });
        await expect(
            page.getByText("Upload Datasheet Item Ketoko (.xlsx)"),
        ).toBeVisible();

        // Riwayat & Backup
        await page.goto("/imports?tab=history", { waitUntil: "networkidle" });
        await expect(page.locator("#imports-history-panel")).toBeVisible();
        await expect(page.locator(".ui-table-footer")).toBeVisible();
    });

    test("Sidebar 7 Menu, Master Referensi 6 Tab & Pengaturan 3 Tab tampil bersih tanpa overflow", async ({
        page,
    }) => {
        await page.goto("/brands", { waitUntil: "networkidle" });

        // Sidebar memiliki tepat 7 menu utama yang ramping
        await expect(
            page.locator(".app-shell-sidebar .app-shell-navigation a"),
        ).toHaveCount(11);

        // Guard REG-UI: semua ikon SVG di sidebar wajib terkunci <= 24px dan label grup terlihat
        const sidebarAudit = await page.evaluate(() => {
            const svgs = Array.from(document.querySelectorAll('.app-shell-sidebar .app-shell-navigation svg'));
            const oversized = svgs.filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 24 || r.height > 24;
            }).length;
            const groupLabels = Array.from(document.querySelectorAll('.app-shell-sidebar .app-nav-group-toggle .app-nav-label'));
            const hiddenLabels = groupLabels.filter((el) => el.getBoundingClientRect().width <= 20).length;
            return { svgCount: svgs.length, oversized, groupCount: groupLabels.length, hiddenLabels };
        });
        expect(sidebarAudit.oversized).toBe(0);
        expect(sidebarAudit.groupCount).toBe(3);
        expect(sidebarAudit.hiddenLabels).toBe(0);

        // Master Referensi memiliki 6 Tab
        await expect(page.locator(".ui-section-nav a")).toHaveCount(6);

        // Cek render & 0 overflow di seluruh tab Master Referensi & Pengaturan
        for (const url of [
            "/masters/categories",
            "/masters/device-models",
            "/masters/grades",
            "/masters/variants",
            "/masters/suppliers",
            "/settings?tab=planning",
            "/settings?tab=movement",
            "/settings?tab=branches",
        ]) {
            await page.goto(url, { waitUntil: "networkidle" });
            const hasOverflow = await page.evaluate(
                () =>
                    document.documentElement.scrollWidth >
                    window.innerWidth + 2,
            );
            expect(
                hasOverflow,
                `Halaman ${url} tidak boleh memiliki overflow horizontal`,
            ).toBe(false);
        }
    });

    test("Edit Item 3 Tab (saran nama otomatis) & Master Group (/groups) tanpa Safety Days berfungsi rapi", async ({
        page,
    }) => {
        await page.goto("/items", { waitUntil: "networkidle" });
        await expect(page.locator("#i-hygiene + .ts-wrapper")).toBeVisible();
        await expect(page.locator(".ui-table-footer")).toBeVisible();

        // Buka halaman edit item pertama -> cek 3 Tab & saran nama otomatis
        await page.locator('.ui-data-table a:has-text("Edit")').first().click();
        await page.waitForLoadState("networkidle");
        await expect(page.locator(".ui-section-nav a")).toHaveCount(3);
        await expect(page.locator("#suggested-full-name")).toBeVisible();
        await expect(page.locator("#suggested-display-name")).toBeVisible();

        // Cek /groups punya filter panel & /groups/create tidak punya input Safety Days (LT-03)
        await page.goto("/groups", { waitUntil: "networkidle" });
        await expect(page.locator("[data-ui-filter-panel]")).toBeVisible();
        await page.goto("/groups/create", { waitUntil: "networkidle" });
        await expect(
            page.locator('input[name="safety_days_override"]'),
        ).toHaveCount(0);
    });

    test("Batch 4: Worklist Gabungan /planning (8 kolom, 4 Quick Filter), Detail Non-Group Mandiri & Cart Filter/Pagination", async ({
        page,
    }) => {
        await page.goto("/planning", { waitUntil: "networkidle" });

        // 3 tab filter jenis kebutuhan (Semua / Product Group / SKU Non-Group)
        await expect(page.locator(".ui-section-nav a")).toHaveCount(3);

        // Buka filter panel -> 4 Quick Filter terlihat
        await page.locator("[data-ui-filter-panel] summary").first().click();
        const filterForm = page.locator("#planning-filter-form");
        await expect(
            filterForm.getByRole("link", { name: /Risiko Tinggi/i }),
        ).toBeVisible();
        await expect(
            filterForm.getByRole("link", { name: "Perlu Review", exact: true }),
        ).toBeVisible();

        // Filter Non-Group lalu buka halaman Detail SKU Mandiri
        await page.goto("/planning?needs_type=non_group", {
            waitUntil: "networkidle",
        });
        await page
            .locator('.ui-data-table a:has-text("Detail SKU")')
            .first()
            .click();
        await page.waitForLoadState("networkidle");
        await expect(
            page.getByText("Kebutuhan SKU Mandiri (Non-Group)"),
        ).toBeVisible();
        await expect(page.getByText(/Dasar Hitungan/i)).toBeVisible();

        // Cek /planning/cart punya filter panel & table footer
        await page.goto("/planning/cart", { waitUntil: "networkidle" });
        await expect(page.locator("[data-ui-filter-panel]")).toBeVisible();
        await expect(page.locator(".ui-table-footer")).toBeVisible();
        // Pastikan halaman Katalog Ketoko memakai fondasi wide sticky table, expand & column picker (REG-UI-025)
        await page.goto("/items/ketoko", { waitUntil: "networkidle" });
        await expect(page.locator('#ketoko-table-panel table[data-table-variant="wide"]')).toHaveCount(1);
        await expect(page.locator('#ketoko-table-panel th[data-table-column="identity"]')).toHaveCount(1);
        await expect(page.locator('#ketoko-table-panel [data-ui-table-expand="ketoko-table-panel"]')).toBeVisible();
        await page.locator('#ketoko-table-panel').getByRole('button', { name: 'Kolom', exact: true }).click();
        await expect(page.locator('#ketoko-table-panel .ui-column-picker-panel')).toBeVisible();
    });

    test("REG-UI-027: Sticky Header & Sticky Kolom Kiri (Normal + Mode Expand) serta Active Parent Sidebar di semua state", async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto("/items/ketoko?per_page=50", { waitUntil: "networkidle" });

        // 1. Normal Mode: scroll vertikal & horizontal pada .ui-data-scroll
        const normalAudit = await page.evaluate(() => {
            const scrollEl = document.querySelector("#ketoko-table-panel .ui-data-scroll");
            const thId = scrollEl?.querySelector('thead th[data-table-column="identity"]');
            const thNext = thId?.nextElementSibling;
            const tdId = scrollEl?.querySelector('tbody td[data-table-column="identity"]');
            if (!scrollEl || !thId || !thNext || !tdId) return null;

            scrollEl.scrollTop = 180;
            scrollEl.scrollLeft = 240;

            const sRect = scrollEl.getBoundingClientRect();
            const thRect = thId.getBoundingClientRect();
            const tdRect = tdId.getBoundingClientRect();
            const thStyle = getComputedStyle(thId);
            const nextStyle = getComputedStyle(thNext);

            return {
                hasOverflowSticky: scrollEl.classList.contains("pt-overflow-sticky"),
                scrollTop: scrollEl.scrollTop,
                scrollLeft: scrollEl.scrollLeft,
                thTopDelta: Math.abs(thRect.top - sRect.top),
                thLeftDelta: Math.abs(thRect.left - sRect.left),
                tdLeftDelta: Math.abs(tdRect.left - sRect.left),
                thZ: Number(thStyle.zIndex) || 0,
                nextZ: Number(nextStyle.zIndex) || 0,
            };
        });

        expect(normalAudit, "Normal table audit harus tersedia").not.toBeNull();
        expect(normalAudit.hasOverflowSticky, "Tabel lebar harus masuk mode pt-overflow-sticky").toBe(true);
        expect(normalAudit.scrollTop, "Tabel normal harus bisa discroll vertikal").toBeGreaterThan(50);
        expect(normalAudit.scrollLeft, "Tabel normal harus bisa discroll horizontal").toBeGreaterThan(50);
        expect(normalAudit.thTopDelta, "Header tabel normal wajib sticky di atas saat scroll vertikal").toBeLessThanOrEqual(3);
        expect(normalAudit.thLeftDelta, "Header kolom identity wajib sticky di kiri saat scroll horizontal").toBeLessThanOrEqual(3);
        expect(normalAudit.tdLeftDelta, "Sel kolom identity wajib sticky di kiri saat scroll horizontal").toBeLessThanOrEqual(3);
        expect(normalAudit.thZ, "Header kolom identity harus di atas kolom lain (z-index)").toBeGreaterThan(normalAudit.nextZ);

        // 2. Mode Expand: scroll vertikal & horizontal
        await page.locator('#ketoko-table-panel [data-ui-table-expand="ketoko-table-panel"]').click();
        await expect(page.locator("#ketoko-table-panel.is-table-expanded")).toBeVisible();

        const expandAudit = await page.evaluate(() => {
            const scrollEl = document.querySelector("#ketoko-table-panel .ui-data-scroll");
            const thId = scrollEl?.querySelector('thead th[data-table-column="identity"]');
            const thNext = thId?.nextElementSibling;
            const tdId = scrollEl?.querySelector('tbody td[data-table-column="identity"]');
            if (!scrollEl || !thId || !thNext || !tdId) return null;

            scrollEl.scrollTop = 200;
            scrollEl.scrollLeft = 260;

            const sRect = scrollEl.getBoundingClientRect();
            const thRect = thId.getBoundingClientRect();
            const tdRect = tdId.getBoundingClientRect();
            const thStyle = getComputedStyle(thId);
            const nextStyle = getComputedStyle(thNext);

            return {
                scrollTop: scrollEl.scrollTop,
                scrollLeft: scrollEl.scrollLeft,
                thTopDelta: Math.abs(thRect.top - sRect.top),
                thLeftDelta: Math.abs(thRect.left - sRect.left),
                tdLeftDelta: Math.abs(tdRect.left - sRect.left),
                thZ: Number(thStyle.zIndex) || 0,
                nextZ: Number(nextStyle.zIndex) || 0,
            };
        });

        expect(expandAudit.thTopDelta, "Header Mode Expand wajib sticky di atas").toBeLessThanOrEqual(3);
        expect(expandAudit.thLeftDelta, "Header kolom identity Mode Expand wajib sticky di kiri").toBeLessThanOrEqual(3);
        expect(expandAudit.tdLeftDelta, "Sel kolom identity Mode Expand wajib sticky di kiri").toBeLessThanOrEqual(3);
        expect(expandAudit.thZ, "Header kolom identity Mode Expand wajib z-index lebih tinggi dari kolom sebelah").toBeGreaterThan(expandAudit.nextZ);

        // Tutup Mode Expand
        await page.keyboard.press("Escape");
        await expect(page.locator("#ketoko-table-panel.is-table-expanded")).toHaveCount(0);

        // 3. Sidebar Active Parent: (a) Expanded sidebar + submenu ditutup
        const activeParentBtn = page.locator(".app-nav-group-toggle.is-active-group").first();
        await expect(activeParentBtn).toBeVisible();
        await activeParentBtn.click(); // tutup accordion submenu
        await expect(activeParentBtn).toHaveAttribute("aria-expanded", "false");

        const closedSubmenuStyle = await activeParentBtn.evaluate((el) => {
            const s = getComputedStyle(el);
            return { bg: s.backgroundColor, shadow: s.boxShadow };
        });
        expect(closedSubmenuStyle.bg, "Parent aktif saat submenu ditutup wajib punya background highlight").not.toBe("rgba(0, 0, 0, 0)");
        expect(closedSubmenuStyle.shadow, "Parent aktif saat submenu ditutup wajib punya aksen garis kiri").not.toBe("none");

        // 4. Sidebar Active Parent: (b) Collapsed rail mode (.is-shell-collapsed)
        await page.locator("[data-shell-toggle]").click();
        const railAudit = await page.evaluate(() => {
            const collapsed = document.documentElement.classList.contains("is-shell-collapsed") || document.body.classList.contains("is-shell-collapsed");
            const activeBtn = document.querySelector(".app-nav-group-toggle.is-active-group");
            const submenu = document.querySelector(".app-nav-submenu");
            const chevron = document.querySelector(".app-nav-chevron");
            return {
                collapsed,
                bg: activeBtn ? getComputedStyle(activeBtn).backgroundColor : "",
                shadow: activeBtn ? getComputedStyle(activeBtn).boxShadow : "",
                submenuDisplay: submenu ? getComputedStyle(submenu).display : "none",
                chevronDisplay: chevron ? getComputedStyle(chevron).display : "none",
            };
        });
        expect(railAudit.collapsed, "Sidebar harus masuk state .is-shell-collapsed").toBe(true);
        expect(railAudit.submenuDisplay, "Submenu harus tersembunyi di rail collapsed").toBe("none");
        expect(railAudit.chevronDisplay, "Chevron harus tersembunyi di rail collapsed").toBe("none");
        expect(railAudit.bg, "Parent aktif di rail collapsed wajib punya background highlight").not.toBe("rgba(0, 0, 0, 0)");
        expect(railAudit.shadow, "Parent aktif di rail collapsed wajib punya aksen garis kiri").not.toBe("none");
    });
});
