import Alpine from 'alpinejs';
import TomSelect from 'tom-select';
import Swal from 'sweetalert2';

window.Alpine = Alpine;
window.Swal = Swal;

/* ==========================================================================
   1. AppDialogs — Unified Light/Dark SweetAlert2, Toast Progress Bar, Confirm & Dirty Guard
   ========================================================================== */
const CLOSE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

function buildSwalBase(tone = 'primary') {
    const confirmClass = tone === 'danger'
        ? 'ui-swal-btn ui-swal-btn--danger'
        : 'ui-swal-btn ui-swal-btn--primary';

    return {
        buttonsStyling: false,
        showCloseButton: true,
        closeButtonHtml: CLOSE_SVG,
        reverseButtons: true,
        customClass: {
            popup: 'ui-swal-popup',
            title: 'ui-swal-title',
            htmlContainer: 'ui-swal-html',
            closeButton: 'ui-swal-close',
            actions: 'ui-swal-actions',
            confirmButton: confirmClass,
            denyButton: 'ui-swal-btn ui-swal-btn--secondary',
            cancelButton: 'ui-swal-btn ui-swal-btn--cancel',
        },
    };
}

window.AppDialogs = {
    async dialog(options = {}, tone = 'primary') {
        const base = buildSwalBase(tone);
        return Swal.fire({
            ...base,
            ...options,
            customClass: { ...base.customClass, ...(options.customClass || {}) },
        });
    },

    async confirm({ title = 'Konfirmasi Tindakan', text = '', html = '', confirmText = 'Ya, Lanjutkan', cancelText = 'Batal', tone = 'primary' } = {}) {
        const result = await this.dialog({
            title,
            ...(html ? { html } : { text: text || 'Apakah Anda yakin ingin melanjutkan?' }),
            icon: tone === 'danger' ? 'warning' : 'question',
            showCancelButton: true,
            confirmButtonText: confirmText,
            cancelButtonText: cancelText,
        }, tone);
        return Boolean(result.isConfirmed);
    },

    async info({ title = 'Informasi', text = '', html = '', confirmText = 'Mengerti', icon = 'info' } = {}) {
        return this.dialog({
            icon,
            title,
            ...(html ? { html } : { text }),
            confirmButtonText: confirmText,
        }, 'primary');
    },

    async error({ title = 'Terjadi Kesalahan', text = '', html = '', confirmText = 'Mengerti' } = {}) {
        return this.dialog({
            icon: 'error',
            title,
            ...(html ? { html } : { text }),
            confirmButtonText: confirmText,
        }, 'danger');
    },

    toast({ title = 'Berhasil', text = '', icon = 'success', timer = 3800 } = {}) {
        const toneClass = `ui-swal-toast--${icon}`;
        const toastIcons = {
            success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 13 4 4L19 7"/></svg>',
            warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18.2A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></svg>',
            error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15 9-6 6m0-6 6 6"/></svg>',
            info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4m0-4h.01"/></svg>',
        };
        return Swal.fire({
            toast: true,
            position: 'top-end',
            icon,
            iconHtml: toastIcons[icon] || toastIcons.info,
            title,
            ...(text ? { text } : {}),
            showConfirmButton: false,
            showCloseButton: true,
            closeButtonHtml: CLOSE_SVG,
            timer,
            timerProgressBar: true,
            customClass: {
                popup: `ui-swal-toast ${toneClass}`,
                closeButton: 'ui-swal-close',
            },
            didOpen: (toastEl) => {
                toastEl.addEventListener('mouseenter', Swal.stopTimer);
                toastEl.addEventListener('mouseleave', Swal.resumeTimer);
            },
        });
    },

    initFlashToasts() {
        document.querySelectorAll('[data-ui-flash-toast]').forEach((el) => {
            const title = el.getAttribute('data-toast-title') || 'Berhasil';
            const text = el.getAttribute('data-toast-text') || '';
            const icon = el.getAttribute('data-toast-icon') || 'success';
            this.toast({ title, text, icon });
        });
    },

    initConfirmForms() {
        document.addEventListener('submit', async (e) => {
            const form = e.target;
            if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-ui-confirm')) return;
            if (form.dataset.uiConfirmBypass === '1') {
                form.dataset.uiConfirmBypass = '0';
                return;
            }
            e.preventDefault();
            const ok = await window.AppDialogs.confirm({
                title: form.dataset.uiConfirmTitle || 'Konfirmasi',
                text: form.dataset.uiConfirm || 'Lanjutkan tindakan ini?',
                confirmText: form.dataset.uiConfirmOk || 'Ya, Lanjutkan',
                tone: form.dataset.uiConfirmTone || 'primary',
            });
            if (ok) {
                form.dataset.uiConfirmBypass = '1';
                form.submit();
            }
        });
    },

    initDirtyGuard() {
        document.querySelectorAll('form[data-ui-dirty-guard]').forEach((form) => {
            let dirty = false;
            const markDirty = () => { dirty = true; };
            form.addEventListener('input', markDirty);
            form.addEventListener('change', markDirty);
            form.addEventListener('submit', () => { dirty = false; });

            window.addEventListener('beforeunload', (e) => {
                if (!dirty) return;
                e.preventDefault();
                e.returnValue = '';
            });

            document.querySelectorAll('[data-ui-form-leave]').forEach((link) => {
                link.addEventListener('click', async (e) => {
                    if (!dirty) return;
                    e.preventDefault();
                    const ok = await window.AppDialogs.confirm({
                        title: 'Perubahan Belum Disimpan',
                        text: 'Anda memiliki perubahan yang belum disimpan. Yakin ingin meninggalkan halaman ini?',
                        confirmText: 'Tinggalkan',
                        cancelText: 'Tetap di Halaman',
                        tone: 'danger',
                    });
                    if (ok) {
                        dirty = false;
                        window.location.href = link.getAttribute('href');
                    }
                });
            });
        });
    },
};

/* ==========================================================================
   1B. AppButtons — Loading State Morph & Tactile Feedback (Adapted from Basalt)
   ========================================================================== */
window.AppButtons = {
    setLoading(btn, loading = true) {
        if (!(btn instanceof HTMLElement)) return;
        if (loading) {
            btn.classList.add('is-loading');
            btn.setAttribute('aria-busy', 'true');
            if ('disabled' in btn) btn.disabled = true;
        } else {
            btn.classList.remove('is-loading');
            btn.removeAttribute('aria-busy');
            if ('disabled' in btn) btn.disabled = false;
        }
    },
    flashSuccess(btn) {
        if (!(btn instanceof HTMLElement)) return;
        this.setLoading(btn, false);
        btn.classList.remove('is-success-pop');
        void btn.offsetWidth;
        btn.classList.add('is-success-pop');
        setTimeout(() => btn.classList.remove('is-success-pop'), 320);
    },
    flashError(btn) {
        if (!(btn instanceof HTMLElement)) return;
        this.setLoading(btn, false);
        btn.classList.remove('is-error-shake');
        void btn.offsetWidth;
        btn.classList.add('is-error-shake');
        setTimeout(() => btn.classList.remove('is-error-shake'), 360);
    },
    initSubmitLoading() {
        document.addEventListener('submit', (e) => {
            const form = e.target;
            if (!(form instanceof HTMLFormElement) || e.defaultPrevented) return;
            if (form.hasAttribute('data-ui-confirm') && form.dataset.uiConfirmBypass !== '1') return;
            const submitter = e.submitter instanceof HTMLElement
                ? e.submitter
                : form.querySelector('.ui-btn[type="submit"]');
            if (submitter?.classList.contains('ui-btn') && !submitter.hasAttribute('data-no-loading')) {
                this.setLoading(submitter, true);
            }
        });
    },
};

/* ==========================================================================
   2. AppShell — Dark Sidebar Rail, Mobile Drawer, Ctrl+K, Theme/Palette, Back-to-Top
   ========================================================================== */
function initAppShell() {
    const body = document.body;
    const toggleBtn = document.querySelector('[data-shell-toggle]');
    const backdrop = document.querySelector('[data-shell-backdrop]');
    const backTopBtn = document.querySelector('[data-shell-back-top]');

    // Restore desktop collapsed state
    if (window.innerWidth >= 992 && localStorage.getItem('kc_sidebar_collapsed') === '1') {
        body.classList.add('is-shell-collapsed');
    }

    toggleBtn?.addEventListener('click', () => {
        if (window.innerWidth < 992) {
            body.classList.toggle('is-shell-nav-open');
        } else {
            const collapsed = body.classList.toggle('is-shell-collapsed');
            localStorage.setItem('kc_sidebar_collapsed', collapsed ? '1' : '0');
        }
    });

    backdrop?.addEventListener('click', () => body.classList.remove('is-shell-nav-open'));

    // Back-to-top button
    if (backTopBtn) {
        const updateBackTop = () => { backTopBtn.hidden = window.scrollY <= 450; };
        window.addEventListener('scroll', updateBackTop, { passive: true });
        updateBackTop();
        backTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    }

    // Appearance controls (Light/Dark + Tolerant/Ocean)
    document.querySelectorAll('[data-set-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const mode = btn.getAttribute('data-set-mode');
            document.documentElement.setAttribute('data-app-mode', mode);
            localStorage.setItem('ketoko_app_mode', mode);
        });
    });

    document.querySelectorAll('[data-set-palette]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const palette = btn.getAttribute('data-set-palette');
            document.documentElement.setAttribute('data-app-palette', palette);
            localStorage.setItem('ketoko_app_palette', palette);
        });
    });

    // Ctrl+K Command Palette
    const cmdModal = document.getElementById('cmd-palette-modal');
    const cmdInput = document.getElementById('cmd-palette-input');
    const openCmd = () => {
        if (!cmdModal) return;
        cmdModal.classList.remove('hidden');
        cmdModal.classList.add('flex');
        setTimeout(() => cmdInput?.focus(), 30);
    };
    const closeCmd = () => {
        if (!cmdModal) return;
        cmdModal.classList.add('hidden');
        cmdModal.classList.remove('flex');
    };

    document.querySelectorAll('[data-open-cmd]').forEach((b) => b.addEventListener('click', openCmd));
    document.querySelectorAll('[data-close-cmd]').forEach((b) => b.addEventListener('click', closeCmd));
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            openCmd();
        } else if (e.key === 'Escape') {
            closeCmd();
        }
    });

    cmdInput?.addEventListener('input', () => {
        const q = cmdInput.value.trim().toLowerCase();
        document.querySelectorAll('[data-cmd-item]').forEach((el) => {
            const hay = (el.getAttribute('data-cmd-item') || '').toLowerCase();
            el.style.display = !q || hay.includes(q) ? 'flex' : 'none';
        });
    });
}

/* ==========================================================================
   3. AppDataTables — Dual-Mode Sticky, Pin Identity, Persistent Expand, Filter Drawer
   ========================================================================== */
function initDataTables() {
    const EXPAND_KEY = 'kc_expanded_table_panel';

    document.querySelectorAll('[data-ui-table-sticky]').forEach((scrollEl) => {
        const table = scrollEl.querySelector('table');
        if (!table) return;

        const updateLayout = () => {
            const fitsHorizontally = table.offsetWidth <= scrollEl.clientWidth + 2;
            scrollEl.classList.toggle('pt-page-sticky', fitsHorizontally);
            scrollEl.classList.toggle('pt-overflow-sticky', !fitsHorizontally);

            // Auto-release identity pin if viewport is too narrow (<45% budget)
            const hasIdentity = Boolean(table.querySelector('[data-table-column="identity"]'));
            if (hasIdentity && !fitsHorizontally && scrollEl.clientWidth >= 520) {
                scrollEl.setAttribute('data-table-pin', 'identity');
            } else {
                scrollEl.removeAttribute('data-table-pin');
            }
            scrollEl.classList.toggle('pt-is-scrolled', scrollEl.scrollLeft > 2);
        };

        const updateStickyShadow = () => {
            if (scrollEl.classList.contains('pt-overflow-sticky') || scrollEl.closest('.is-table-expanded')) {
                scrollEl.classList.toggle('pt-is-head-stuck', scrollEl.scrollTop > 2);
            } else {
                const rect = scrollEl.getBoundingClientRect();
                const headerH = parseFloat(getComputedStyle(document.body).getPropertyValue('--shell-header-height')) || 60;
                scrollEl.classList.toggle('pt-is-head-stuck', rect.top <= headerH + 2 && rect.bottom > headerH + 60);
            }
        };

        scrollEl.addEventListener('scroll', () => {
            scrollEl.classList.toggle('pt-is-scrolled', scrollEl.scrollLeft > 2);
            updateStickyShadow();
        }, { passive: true });

        window.addEventListener('scroll', updateStickyShadow, { passive: true });
        new ResizeObserver(updateLayout).observe(scrollEl);
        updateLayout();
        updateStickyShadow();
    });

    // Mode Expand (Persistent across pagination/per_page on same route via sessionStorage)
    const toggleExpand = (panelId, forceState = null) => {
        const panel = document.getElementById(panelId);
        if (!panel) return;
        const next = forceState !== null ? forceState : !panel.classList.contains('is-table-expanded');
        panel.classList.toggle('is-table-expanded', next);
        document.body.classList.toggle('is-ui-table-expanded', next);

        document.querySelectorAll(`[data-ui-table-expand="${panelId}"]`).forEach((btn) => {
            btn.setAttribute('aria-expanded', next ? 'true' : 'false');
            btn.querySelector('[data-expand-open]')?.toggleAttribute('hidden', next);
            btn.querySelector('[data-expand-close]')?.toggleAttribute('hidden', !next);
        });

        if (next) {
            sessionStorage.setItem(EXPAND_KEY, JSON.stringify({ path: window.location.pathname, panelId }));
        } else {
            sessionStorage.removeItem(EXPAND_KEY);
        }
        window.dispatchEvent(new Event('resize'));
    };

    document.querySelectorAll('[data-ui-table-expand]').forEach((btn) => {
        btn.addEventListener('click', () => toggleExpand(btn.getAttribute('data-ui-table-expand')));
    });

    // Restore expand mode if user just changed page / per_page on same route
    try {
        const saved = JSON.parse(sessionStorage.getItem(EXPAND_KEY) || 'null');
        if (saved && saved.path === window.location.pathname && document.getElementById(saved.panelId)) {
            toggleExpand(saved.panelId, true);
        } else {
            sessionStorage.removeItem(EXPAND_KEY);
        }
    } catch (_) {}

    // Filter Drawer (Desktop right slide / Mobile bottom sheet)
    const drawer = document.getElementById('ui-filter-drawer');
    const drawerBackdrop = document.getElementById('ui-filter-drawer-backdrop');
    const drawerBody = document.getElementById('ui-filter-drawer-body');
    let activeFilterHome = null;
    let activeFilterForm = null;

    const openDrawer = (formSelector) => {
        const form = document.querySelector(formSelector);
        if (!form || !drawer || !drawerBody) return;
        activeFilterHome = form.parentElement;
        activeFilterForm = form;
        drawerBody.appendChild(form);
        drawer.classList.add('open');
        drawerBackdrop?.classList.add('open');
    };

    const closeDrawer = () => {
        if (!drawer?.classList.contains('open')) return;
        drawer.classList.remove('open');
        drawerBackdrop?.classList.remove('open');
        if (activeFilterForm && activeFilterHome) {
            activeFilterHome.appendChild(activeFilterForm);
        }
        activeFilterForm = null;
        activeFilterHome = null;
    };

    document.querySelectorAll('[data-ui-open-filter-drawer]').forEach((btn) => {
        btn.addEventListener('click', () => openDrawer(btn.getAttribute('data-ui-open-filter-drawer')));
    });
    document.querySelectorAll('[data-ui-close-filter-drawer]').forEach((btn) => {
        btn.addEventListener('click', closeDrawer);
    });
    drawerBackdrop?.addEventListener('click', closeDrawer);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (drawer?.classList.contains('open')) {
                closeDrawer();
            } else {
                const openPanel = document.querySelector('.ui-table-panel.is-table-expanded');
                if (openPanel?.id) toggleExpand(openPanel.id, false);
            }
        }
    });
}

/* ==========================================================================
   4. AppFilters & Tom Select Combobox Multi-Chip (Draft Lifecycle)
   ========================================================================== */
function initFiltersAndSelects() {
    // Initialize Tom Select on all [data-tom-select] (Searchable & Compact Non-Searchable)
    document.querySelectorAll('select[data-tom-select]').forEach((select) => {
        if (select.tomselect) return;
        const mode = select.getAttribute('data-tom-select');
        const isCompact = mode === 'compact';
        const isMulti = !isCompact && select.hasAttribute('multiple');
        new TomSelect(select, {
            plugins: isCompact ? [] : (isMulti ? ['remove_button'] : ['dropdown_input']),
            controlInput: isCompact ? null : undefined,
            create: false,
            allowEmptyOption: !isMulti,
            wrapperClass: 'ts-wrapper ui-tom-select' + (isCompact ? ' single is-compact' : (isMulti ? ' multi' : ' single')),
            placeholder: select.getAttribute('data-placeholder') || 'Pilih...',
            onChange: () => select.dispatchEvent(new Event('change', { bubbles: true })),
        });
    });

    // Draft badge & Cancel restore inside [data-ui-filter-panel]
    document.querySelectorAll('[data-ui-filter-panel]').forEach((panel) => {
        const form = panel.querySelector('form');
        const draftBadge = panel.querySelector('[data-ui-filter-draft]');
        if (!form) return;

        // Default open on desktop, closed on mobile (<768px)
        if (window.innerWidth >= 768 && !panel.hasAttribute('data-start-closed')) {
            panel.setAttribute('open', '');
        }

        const markDraft = () => { if (draftBadge) draftBadge.hidden = false; };
        form.addEventListener('input', markDraft);
        form.addEventListener('change', markDraft);

        panel.querySelectorAll('[data-ui-filter-cancel]').forEach((btn) => {
            btn.addEventListener('click', () => {
                form.reset();
                form.querySelectorAll('select[data-tom-select]').forEach((s) => s.tomselect?.sync());
                form.querySelectorAll('[data-ui-chip-picker]').forEach((p) => p.dispatchEvent(new CustomEvent('ui-chip-sync')));
                form.querySelectorAll('[data-ui-fms]').forEach((p) => p.dispatchEvent(new CustomEvent('ui-fms-sync')));
                if (draftBadge) draftBadge.hidden = true;
                panel.removeAttribute('open');
            });
        });
    });
}

/* ==========================================================================
   5. AppChipPickers — Exact HRD Hak Akses (Role) Multi-Chip Combobox
   ========================================================================== */
function initChipPickers() {
    document.querySelectorAll('[data-ui-chip-picker]').forEach((picker) => {
        const combobox = picker.querySelector('[data-ui-chip-combobox]');
        const box = picker.querySelector('[data-ui-chip-box]');
        const list = picker.querySelector('[data-ui-chip-list]');
        const search = picker.querySelector('[data-ui-chip-search]');
        const dropdown = picker.querySelector('[data-ui-chip-dropdown]');
        const emptyMsg = picker.querySelector('[data-ui-chip-empty]');
        const clearBtn = picker.querySelector('[data-ui-chip-clear]');
        const items = [...picker.querySelectorAll('[data-ui-chip-item]')];
        if (!combobox || !box || !list || !dropdown) return;

        const renderChips = () => {
            list.innerHTML = '';
            let checkedCount = 0;
            items.forEach((item) => {
                const cb = item.querySelector('input[type="checkbox"]');
                if (!cb || !cb.checked) return;
                checkedCount++;
                const labelText = cb.getAttribute('data-chip-label') || item.textContent.trim();
                const chip = document.createElement('span');
                chip.className = 'ui-chip';
                chip.innerHTML = `<span>${labelText}</span><button type="button" aria-label="Hapus ${labelText}"><svg viewBox="0 0 12 12" fill="none"><path d="M3 3l6 6M9 3l-6 6"/></svg></button>`;
                chip.querySelector('button').addEventListener('click', (e) => {
                    e.stopPropagation();
                    cb.checked = false;
                    cb.dispatchEvent(new Event('change', { bubbles: true }));
                    renderChips();
                    filterOptions();
                });
                list.appendChild(chip);
            });
            if (clearBtn) clearBtn.hidden = checkedCount === 0;
        };

        const filterOptions = () => {
            const q = (search?.value || '').trim().toLowerCase();
            let visibleCount = 0;
            items.forEach((item) => {
                const cb = item.querySelector('input[type="checkbox"]');
                const hay = (item.getAttribute('data-label') || '').toLowerCase();
                const show = !cb?.checked && (!q || hay.includes(q));
                item.hidden = !show;
                if (show) visibleCount++;
            });
            if (emptyMsg) emptyMsg.hidden = visibleCount > 0;
        };

        const open = () => {
            combobox.classList.add('is-open');
            dropdown.hidden = false;
            search?.setAttribute('aria-expanded', 'true');
            filterOptions();
        };

        const close = () => {
            combobox.classList.remove('is-open');
            dropdown.hidden = true;
            search?.setAttribute('aria-expanded', 'false');
        };

        box.addEventListener('click', () => { search?.focus(); open(); });
        search?.addEventListener('focus', open);
        search?.addEventListener('input', () => { open(); filterOptions(); });
        search?.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { close(); search.blur(); }
        });

        items.forEach((item) => {
            const cb = item.querySelector('input[type="checkbox"]');
            cb?.addEventListener('change', () => {
                if (search) search.value = '';
                renderChips();
                filterOptions();
            });
        });

        clearBtn?.addEventListener('click', () => {
            items.forEach((item) => {
                const cb = item.querySelector('input[type="checkbox"]');
                if (cb && cb.checked) {
                    cb.checked = false;
                    cb.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
            renderChips();
            filterOptions();
        });

        picker.addEventListener('ui-chip-sync', () => { renderChips(); filterOptions(); });

        document.addEventListener('click', (e) => {
            if (!picker.contains(e.target)) close();
        });

        renderChips();
        filterOptions();
    });
}

/* ==========================================================================
   6. AppRowActions — Exact HRD 3-Dot Action Menu (Native Popover + Mobile Dialog)
   ========================================================================== */
function initRowActions() {
    let active = null;

    const close = (restore = false) => {
        if (!active) return;
        const state = active;
        active = null;
        const finish = () => {
            if (state.parent) state.parent.insertBefore(state.panel, state.next?.parentNode === state.parent ? state.next : null);
            state.panel.hidden = true;
            state.panel.removeAttribute('style');
            state.panel.removeAttribute('popover');
            state.details.open = false;
            state.trigger.setAttribute('aria-expanded', 'false');
        };
        if (state.dialog) {
            state.dialog.close();
            finish();
            state.dialog.remove();
            if (restore) state.trigger.focus({ preventScroll: true });
        } else {
            try { if (state.panel.matches(':popover-open')) state.panel.hidePopover(); } catch (_) {}
            finish();
            if (restore) state.trigger.focus({ preventScroll: true });
        }
    };

    document.querySelectorAll('[data-ui-actions]').forEach((details) => {
        const trigger = details.querySelector('summary');
        const panel = details.querySelector('[data-ui-action-menu]');
        if (!trigger || !panel) return;
        panel.hidden = true;

        trigger.addEventListener('click', (e) => {
            e.preventDefault();
            if (active?.trigger === trigger) { close(true); return; }
            close();

            const rect = trigger.getBoundingClientRect();
            const state = { details, trigger, panel, parent: panel.parentNode, next: panel.nextSibling, dialog: null };
            active = state;
            panel.hidden = false;
            trigger.setAttribute('aria-expanded', 'true');

            const isMobile = window.innerWidth < 768 || typeof panel.showPopover !== 'function';
            if (isMobile) {
                const dialog = document.createElement('dialog');
                dialog.className = 'ui-menu-sheet-dialog';
                state.dialog = dialog;
                dialog.appendChild(panel);
                document.body.appendChild(dialog);
                dialog.showModal();
                dialog.addEventListener('click', (ev) => { if (ev.target === dialog) close(true); });
                dialog.addEventListener('cancel', (ev) => { ev.preventDefault(); close(true); });
            } else {
                document.body.appendChild(panel);
                panel.setAttribute('popover', 'manual');
                panel.showPopover();
                panel.style.position = 'fixed';
                panel.style.inset = 'auto';
                panel.style.margin = '0';
                const topEdge = 68;
                const below = window.innerHeight - rect.bottom - 12;
                const above = rect.top - topEdge;
                const down = below >= panel.scrollHeight + 6 || below >= above;
                panel.style.maxHeight = `${Math.max(90, (down ? below : above) - 6)}px`;
                panel.style.overflowY = 'auto';
                const box = panel.getBoundingClientRect();
                panel.style.left = `${Math.max(12, Math.min(rect.right - box.width, window.innerWidth - box.width - 12))}px`;
                panel.style.top = `${Math.max(topEdge, down ? rect.bottom + 6 : rect.top - box.height - 6)}px`;
            }

            panel.querySelector('[data-close-row-actions]')?.addEventListener('click', () => close(true), { once: true });
        });
    });

    document.addEventListener('pointerdown', (e) => {
        if (active && !active.dialog && !active.panel.contains(e.target) && !active.trigger.contains(e.target)) close();
    }, true);
    document.addEventListener('keydown', (e) => {
        if (active && e.key === 'Escape') { e.preventDefault(); close(true); }
    });
    document.addEventListener('scroll', (e) => {
        if (active && !active.dialog && !active.panel.contains(e.target)) close();
    }, { capture: true, passive: true });
    window.addEventListener('resize', () => close(false), { passive: true });
}

/* ==========================================================================
   7. AppInfoHelp — Clickable (?) Help Dialog (<x-ui.info-help>)
   ========================================================================== */
function initInfoHelp() {
    document.querySelectorAll('[data-ui-help-open]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const dialog = document.getElementById(btn.getAttribute('data-ui-help-open'));
            if (dialog instanceof HTMLDialogElement) dialog.showModal();
        });
    });
    document.querySelectorAll('dialog.ui-help-dialog').forEach((dialog) => {
        dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
        dialog.querySelectorAll('[data-ui-help-close]').forEach((btn) => btn.addEventListener('click', () => dialog.close()));
    });
}

/* ==========================================================================
   8. AppFilterMultiSelect — Compact 38px Multi-Select Dropdown for Filters
   ========================================================================== */
function initFilterMultiSelects() {
    document.querySelectorAll('[data-ui-fms]').forEach((root) => {
        const trigger = root.querySelector('[data-ui-fms-trigger]');
        const summaryEl = root.querySelector('[data-ui-fms-summary]');
        const countEl = root.querySelector('[data-ui-fms-count]');
        const popover = root.querySelector('[data-ui-fms-popover]');
        const search = root.querySelector('[data-ui-fms-search]');
        const emptyMsg = root.querySelector('[data-ui-fms-empty]');
        const selectAllBtn = root.querySelector('[data-ui-fms-select-all]');
        const clearBtn = root.querySelector('[data-ui-fms-clear]');
        const items = [...root.querySelectorAll('[data-ui-fms-item]')];
        const placeholder = root.getAttribute('data-placeholder') || 'Semua opsi...';
        if (!trigger || !popover) return;

        const syncSummary = () => {
            const labels = [];
            items.forEach((item) => {
                const cb = item.querySelector('input[type="checkbox"]');
                if (cb?.checked) labels.push(cb.getAttribute('data-short-label') || cb.value);
            });
            const n = labels.length;
            if (summaryEl) {
                if (n === 0) {
                    summaryEl.textContent = placeholder;
                    summaryEl.classList.add('is-placeholder');
                } else {
                    summaryEl.textContent = n <= 3
                        ? labels.join(', ')
                        : `${labels.slice(0, 2).join(', ')} +${n - 2}`;
                    summaryEl.classList.remove('is-placeholder');
                }
            }
            if (countEl) {
                countEl.textContent = String(n);
                countEl.hidden = n === 0;
            }
        };

        const filterOptions = () => {
            const q = (search?.value || '').trim().toLowerCase();
            let visible = 0;
            items.forEach((item) => {
                const hay = (item.getAttribute('data-label') || '').toLowerCase();
                const show = !q || hay.includes(q);
                item.hidden = !show;
                if (show) visible++;
            });
            if (emptyMsg) emptyMsg.hidden = visible > 0;
        };

        const open = () => {
            root.classList.add('is-open');
            popover.hidden = false;
            trigger.setAttribute('aria-expanded', 'true');
            filterOptions();
            search?.focus({ preventScroll: true });
        };

        const close = () => {
            root.classList.remove('is-open');
            popover.hidden = true;
            trigger.setAttribute('aria-expanded', 'false');
        };

        trigger.addEventListener('click', (e) => {
            e.preventDefault();
            if (root.classList.contains('is-open')) close();
            else open();
        });

        search?.addEventListener('input', filterOptions);
        search?.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { e.stopPropagation(); close(); trigger.focus(); }
        });

        items.forEach((item) => {
            item.querySelector('input[type="checkbox"]')?.addEventListener('change', syncSummary);
        });

        selectAllBtn?.addEventListener('click', () => {
            items.forEach((item) => {
                const cb = item.querySelector('input[type="checkbox"]');
                if (cb && !item.hidden) cb.checked = true;
            });
            syncSummary();
            root.dispatchEvent(new Event('change', { bubbles: true }));
        });

        clearBtn?.addEventListener('click', () => {
            items.forEach((item) => {
                const cb = item.querySelector('input[type="checkbox"]');
                if (cb) cb.checked = false;
            });
            syncSummary();
            root.dispatchEvent(new Event('change', { bubbles: true }));
        });

        document.addEventListener('pointerdown', (e) => {
            if (root.classList.contains('is-open') && !root.contains(e.target)) close();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && root.classList.contains('is-open')) close();
        });

        root.addEventListener('ui-fms-sync', () => setTimeout(syncSummary, 0));
        syncSummary();
    });
}

function initFileDropzones() {
    const formatSize = (bytes) => {
        if (!bytes || bytes < 1024) return `${bytes || 0} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    };

    document.querySelectorAll('[data-ui-dropzone]').forEach((zone) => {
        if (zone.dataset.uiDropzoneReady === '1') return;
        zone.dataset.uiDropzoneReady = '1';

        const input = zone.querySelector('[data-ui-dropzone-input]');
        const titleEl = zone.querySelector('[data-ui-dropzone-title]');
        const metaEl = zone.querySelector('[data-ui-dropzone-meta]');
        const badgeEl = zone.querySelector('[data-ui-dropzone-badge]');
        if (!input || !titleEl || !metaEl) return;

        const defaultTitle = titleEl.textContent.trim();
        const defaultMeta = metaEl.textContent.trim();
        const defaultBadge = badgeEl ? badgeEl.textContent.trim() : 'Pilih File';

        const maxBytes = Number(zone.dataset.maxBytes || 0);
        const update = () => {
            const file = input.files?.[0];
            if (file) {
                zone.classList.add('has-file');
                titleEl.textContent = file.name;
                if (maxBytes > 0 && file.size > maxBytes) {
                    metaEl.textContent = `${formatSize(file.size)} · Melebihi batas server (${formatSize(maxBytes)})`;
                    window.AppDialogs?.toast({
                        icon: 'warning',
                        title: 'Ukuran File Terlalu Besar',
                        text: `File ${formatSize(file.size)} melebihi batas upload server (${formatSize(maxBytes)}).`,
                    });
                } else {
                    metaEl.textContent = `${formatSize(file.size)} · Siap diunggah & divalidasi SHA-256`;
                }
                if (badgeEl) badgeEl.textContent = 'Ganti File';
            } else {
                zone.classList.remove('has-file');
                titleEl.textContent = defaultTitle;
                metaEl.textContent = defaultMeta;
                if (badgeEl) badgeEl.textContent = defaultBadge;
            }
        };

        input.addEventListener('change', update);
        ['dragenter', 'dragover'].forEach((ev) => {
            zone.addEventListener(ev, () => zone.classList.add('is-dragover'));
        });
        ['dragleave', 'drop'].forEach((ev) => {
            zone.addEventListener(ev, () => zone.classList.remove('is-dragover'));
        });
        update();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    window.AppDialogs.initConfirmForms();
    window.AppDialogs.initDirtyGuard();
    window.AppDialogs.initFlashToasts();
    window.AppButtons.initSubmitLoading();
    initAppShell();
    initDataTables();
    initFiltersAndSelects();
    initChipPickers();
    initFilterMultiSelects();
    initFileDropzones();
    initRowActions();
    initInfoHelp();
    Alpine.start();
});
