import {
  getAllYarns,
  saveYarn,
  deleteYarn,
  replaceAllYarns,
  mergeYarns,
  getAllSwatches,
  saveSwatch,
  deleteSwatch,
  replaceAllSwatches,
  mergeSwatches,
  getYarnLineKey,
  serializeYarnsToJson,
  parseBackupFromJson,
  serializeYarnsToCsv,
  generateId
} from './db.js';
import { calcTotalMeters, calcInventoryStats } from './calculations.js';
import { extractMaterials, extractNeedleSizes, filterYarns } from './filters.js';
import { matchSwatchesForProject } from './swatches.js';
import { startEanScanner } from './scanner.js';

const state = {
  activeTab: 'inventory', // 'inventory' | 'swatches'
  yarns: [],
  swatches: [],
  filters: {
    query: '',
    inStockOnly: false,
    material: '',
    needleSize: '',
    sortBy: 'updatedAt'
  },
  swatchFilters: {
    stitches: '',
    rows: '',
    minMeters: '',
    tolerance: 0
  },
  scannerCleanup: null,
  scannerTarget: 'global' // 'global' | 'form'
};

// DOM elements
const els = {
  inventoryHeader: document.getElementById('inventory-header'),
  headerStats: document.getElementById('header-stats'),
  searchInput: document.getElementById('search-input'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  chipInStock: document.getElementById('chip-instock'),
  filterMaterial: document.getElementById('filter-material'),
  filterNeedle: document.getElementById('filter-needle'),
  sortSelect: document.getElementById('sort-select'),
  yarnList: document.getElementById('yarn-list'),

  swatchesView: document.getElementById('swatches-view'),
  swatchesStats: document.getElementById('swatches-stats'),
  swatchesList: document.getElementById('swatches-list'),
  btnNewSwatch: document.getElementById('btn-new-swatch'),
  swatchFilterStitches: document.getElementById('swatch-filter-stitches'),
  swatchFilterRows: document.getElementById('swatch-filter-rows'),
  swatchFilterMeters: document.getElementById('swatch-filter-meters'),
  btnResetSwatchFilters: document.getElementById('btn-reset-swatch-filters'),

  btnOpenScan: document.getElementById('btn-open-scan'),
  navInventory: document.getElementById('nav-inventory'),
  navSwatches: document.getElementById('nav-swatches'),
  navAdd: document.getElementById('nav-add'),
  navBackup: document.getElementById('nav-backup'),

  yarnModal: document.getElementById('yarn-modal'),
  yarnModalTitle: document.getElementById('yarn-modal-title'),
  yarnForm: document.getElementById('yarn-form'),
  btnDeleteYarn: document.getElementById('btn-delete-yarn'),
  btnScanInForm: document.getElementById('btn-scan-in-form'),
  yarnModalSwatchesSection: document.getElementById('yarn-modal-swatches-section'),
  yarnModalSwatchesList: document.getElementById('yarn-modal-swatches-list'),
  btnAddSwatchFromYarn: document.getElementById('btn-add-swatch-from-yarn'),

  fieldId: document.getElementById('field-id'),
  fieldBrand: document.getElementById('field-brand'),
  fieldName: document.getElementById('field-name'),
  fieldColorName: document.getElementById('field-color-name'),
  fieldColorCode: document.getElementById('field-color-code'),
  fieldColorHex: document.getElementById('field-color-hex'),
  fieldDyeLot: document.getElementById('field-dye-lot'),
  fieldNeedle: document.getElementById('field-needle'),
  fieldComposition: document.getElementById('field-composition'),
  fieldWeight: document.getElementById('field-weight'),
  fieldLength: document.getElementById('field-length'),
  fieldQuantity: document.getElementById('field-quantity'),
  fieldRemaining: document.getElementById('field-remaining'),
  fieldEan: document.getElementById('field-ean'),
  fieldNotes: document.getElementById('field-notes'),

  swatchModal: document.getElementById('swatch-modal'),
  swatchModalTitle: document.getElementById('swatch-modal-title'),
  swatchForm: document.getElementById('swatch-form'),
  swatchId: document.getElementById('swatch-id'),
  swatchBrand: document.getElementById('swatch-brand'),
  swatchName: document.getElementById('swatch-name'),
  swatchStitches: document.getElementById('swatch-stitches'),
  swatchRows: document.getElementById('swatch-rows'),
  swatchNeedle: document.getElementById('swatch-needle'),
  swatchNotes: document.getElementById('swatch-notes'),
  btnDeleteSwatch: document.getElementById('btn-delete-swatch'),
  brandsDatalist: document.getElementById('brands-datalist'),
  namesDatalist: document.getElementById('names-datalist'),

  scannerModal: document.getElementById('scanner-modal'),
  scannerVideo: document.getElementById('scanner-video'),
  scannerStatus: document.getElementById('scanner-status'),
  btnCloseScanner: document.getElementById('btn-close-scanner'),
  manualEanInput: document.getElementById('manual-ean-input'),
  btnManualEan: document.getElementById('btn-manual-ean'),

  backupModal: document.getElementById('backup-modal'),
  backupLastDate: document.getElementById('backup-last-date'),
  btnExportJson: document.getElementById('btn-export-json'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  importFileInput: document.getElementById('import-file-input'),

  swUpdateBanner: document.getElementById('sw-update-banner'),
  btnSwUpdate: document.getElementById('btn-sw-update'),

  toast: document.getElementById('toast')
};

const LAST_BACKUP_STORAGE_KEY = 'atelier-laine-last-backup';
const HOLD_DELETE_DURATION_MS = 1000;
const HOLD_DELETE_LABEL = 'Maintenir pour supprimer';
const HOLD_DELETE_ARMED_LABEL = 'Appuyer encore pour confirmer';

const modalStack = [];
let waitingServiceWorker = null;

function sanitizeHexColor(hex, fallback = '#C26D4A') {
  const value = String(hex ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function recordBackupTimestamp() {
  try {
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, new Date().toISOString());
  } catch (_) {}
  updateBackupLastDateUI();
}

function updateBackupLastDateUI() {
  if (!els.backupLastDate) return;
  let raw = null;
  try {
    raw = localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
  } catch (_) {}

  if (!raw) {
    els.backupLastDate.textContent = 'Aucune sauvegarde récente enregistrée sur cet appareil.';
    return;
  }

  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    els.backupLastDate.textContent = 'Aucune sauvegarde récente enregistrée sur cet appareil.';
    return;
  }

  const formatted = date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  els.backupLastDate.textContent = `Dernière sauvegarde : ${formatted}`;
}

function showModal(modalEl) {
  if (!modalEl || !modalEl.classList.contains('hidden')) return;
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  modalStack.push({ modalEl, trigger });
  modalEl.classList.remove('hidden');
  document.body.classList.add('modal-open');
}

function syncModalBodyLock() {
  const anyOpen = modalStack.some(({ modalEl }) => !modalEl.classList.contains('hidden'));
  document.body.classList.toggle('modal-open', anyOpen);
}

function bindHoldToDelete(buttonEl, onConfirm, durationMs = HOLD_DELETE_DURATION_MS) {
  if (!buttonEl) return () => {};

  const labelEl = buttonEl.querySelector('.hold-label');
  buttonEl.style.setProperty('--hold-duration', `${durationMs}ms`);

  let holdTimer = null;
  let armTimer = null;
  let isHolding = false;
  let isArmed = false;

  const setLabel = (text) => {
    if (labelEl) labelEl.textContent = text;
    else buttonEl.textContent = text;
  };

  const resetHold = () => {
    clearTimeout(holdTimer);
    holdTimer = null;
    isHolding = false;
    buttonEl.classList.remove('is-holding');
  };

  const resetAll = () => {
    resetHold();
    clearTimeout(armTimer);
    armTimer = null;
    isArmed = false;
    buttonEl.classList.remove('is-armed');
    setLabel(HOLD_DELETE_LABEL);
  };

  const triggerConfirm = () => {
    resetAll();
    navigator.vibrate?.(15);
    onConfirm();
  };

  buttonEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    resetHold();
    isHolding = true;
    buttonEl.classList.add('is-holding');
    holdTimer = setTimeout(() => {
      if (!isHolding) return;
      triggerConfirm();
    }, durationMs);
  });

  ['pointerup', 'pointerleave', 'pointercancel'].forEach((evt) => {
    buttonEl.addEventListener(evt, () => {
      if (isHolding) resetHold();
    });
  });

  buttonEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  buttonEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (isArmed) {
      triggerConfirm();
      return;
    }
    resetHold();
    isArmed = true;
    buttonEl.classList.add('is-armed');
    setLabel(HOLD_DELETE_ARMED_LABEL);
    clearTimeout(armTimer);
    armTimer = setTimeout(() => {
      resetAll();
    }, 3000);
  });

  buttonEl.addEventListener('blur', () => {
    resetAll();
  });

  return resetAll;
}

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2600);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function switchTab(tab) {
  state.activeTab = tab;
  const isInv = tab === 'inventory';
  els.inventoryHeader.classList.toggle('hidden', !isInv);
  els.yarnList.classList.toggle('hidden', !isInv);
  els.swatchesView.classList.toggle('hidden', isInv);

  els.navInventory.classList.toggle('active', isInv);
  els.navSwatches.classList.toggle('active', !isInv);
  if (!isInv) renderSwatches();
}

function updateFilterOptions() {
  const materials = extractMaterials(state.yarns);
  const currentMat = state.filters.material;
  els.filterMaterial.innerHTML =
    '<option value="">Toutes matières</option>' +
    materials.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
  els.filterMaterial.value = materials.includes(currentMat) ? currentMat : '';

  const needles = extractNeedleSizes(state.yarns);
  const currentNeedle = state.filters.needleSize;
  els.filterNeedle.innerHTML =
    '<option value="">Toutes aiguilles</option>' +
    needles.map((n) => `<option value="${escapeHtml(n)}">Aig. ${escapeHtml(n)} mm</option>`).join('');
  els.filterNeedle.value = needles.includes(currentNeedle) ? currentNeedle : '';

  // Autocomplete pour le formulaire d'échantillon
  const brands = Array.from(new Set(state.yarns.map((y) => y.brand).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'fr')
  );
  const names = Array.from(new Set(state.yarns.map((y) => y.name).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'fr')
  );
  els.brandsDatalist.innerHTML = brands.map((b) => `<option value="${escapeHtml(b)}"></option>`).join('');
  els.namesDatalist.innerHTML = names.map((n) => `<option value="${escapeHtml(n)}"></option>`).join('');
}

function renderInventory() {
  const filtered = filterYarns(state.yarns, state.filters);
  const stats = calcInventoryStats(filtered);

  const ballLabel = stats.totalBalls > 1 ? 'pelotes' : 'pelote';
  els.headerStats.textContent = `${stats.totalBalls} ${ballLabel} · ${stats.totalMeters.toLocaleString('fr-FR')} m (${stats.references} réf.)`;

  if (state.yarns.length === 0) {
    els.yarnList.innerHTML = `
      <div class="empty-state">
        <h2>Votre atelier est vide</h2>
        <p>Ajoutez votre première pelote de laine ou chargez des exemples pour découvrir l'interface et les échantillons.</p>
        <div class="empty-actions">
          <button id="btn-empty-add" type="button" class="btn-primary">+ Ajouter une pelote</button>
          <button id="btn-load-samples" type="button" class="btn-secondary">Charger des exemples</button>
        </div>
      </div>
    `;
    document.getElementById('btn-empty-add')?.addEventListener('click', () => openYarnModal());
    document.getElementById('btn-load-samples')?.addEventListener('click', loadSampleYarns);
    return;
  }

  if (filtered.length === 0) {
    els.yarnList.innerHTML = `
      <div class="empty-state">
        <h2>Aucun résultat</h2>
        <p>Aucune pelote ne correspond à vos filtres actuels.</p>
      </div>
    `;
    return;
  }

  els.yarnList.innerHTML = filtered
    .map((y) => {
      const meters = calcTotalMeters(y);
      const colorCodePart = y.colorCode ? ` (${escapeHtml(y.colorCode)})` : '';
      const lotPart = y.dyeLot ? ` · Lot ${escapeHtml(y.dyeLot)}` : '';
      const metaParts = [y.composition, y.needleSizeMm ? `Aig. ${y.needleSizeMm} mm` : '']
        .filter(Boolean)
        .map(escapeHtml)
        .join(' · ');
      const remainingHtml =
        y.remainingGrams && Number(y.remainingGrams) > 0
          ? `<span class="remaining-tag">+${escapeHtml(y.remainingGrams)}g</span>`
          : '';

      return `
        <article class="yarn-card" data-id="${escapeHtml(y.id)}">
          <div class="yarn-stripe" style="background-color: ${sanitizeHexColor(y.colorHex)}"></div>
          <div class="yarn-card-body">
            <div class="yarn-card-top">
              <div class="yarn-title-group">
                <h2 class="yarn-title">${escapeHtml(y.brand)} — ${escapeHtml(y.name)}</h2>
                <p class="yarn-subtitle">${escapeHtml(y.colorName)}${colorCodePart}${lotPart}</p>
              </div>
              <span class="yarn-meters-badge">${meters.toLocaleString('fr-FR')} m</span>
            </div>
            ${metaParts ? `<p class="yarn-meta">${metaParts}</p>` : ''}
            <div class="yarn-card-bottom">
              <span class="yarn-unit-info">${escapeHtml(y.weightGrams)}g / ${escapeHtml(y.lengthMeters)}m ${remainingHtml}</span>
              <div class="qty-controls">
                <button class="qty-btn minus" type="button" data-action="minus" data-id="${escapeHtml(y.id)}" aria-label="Retirer une pelote">-</button>
                <span class="qty-value">${escapeHtml(y.quantity)}</span>
                <button class="qty-btn plus" type="button" data-action="plus" data-id="${escapeHtml(y.id)}" aria-label="Ajouter une pelote">+</button>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderSwatches() {
  const targetStitches = state.swatchFilters.stitches ? Number(state.swatchFilters.stitches) : null;
  const targetRows = state.swatchFilters.rows ? Number(state.swatchFilters.rows) : null;
  const minMeters = state.swatchFilters.minMeters ? Number(state.swatchFilters.minMeters) : null;
  const hasAnyFilter = Boolean(targetStitches || targetRows || minMeters);

  els.btnResetSwatchFilters.classList.toggle('hidden', !hasAnyFilter);

  const matches = matchSwatchesForProject({
    swatches: state.swatches,
    yarns: state.yarns,
    targetStitches,
    targetRows,
    toleranceStitches: state.swatchFilters.tolerance,
    minMeters
  });

  const countLabel = matches.length > 1 ? 'échantillons' : 'échantillon';
  els.swatchesStats.textContent = hasAnyFilter
    ? `${matches.length} ${countLabel} compatible${matches.length > 1 ? 's' : ''}`
    : `${state.swatches.length} ${state.swatches.length > 1 ? 'échantillons enregistrés' : 'échantillon enregistré'}`;

  if (state.swatches.length === 0) {
    els.swatchesList.innerHTML = `
      <div class="empty-state">
        <h2>Aucun échantillon enregistré</h2>
        <p>Enregistrez vos échantillons 10×10 cm (mailles, rangs, aiguille) pour retrouver instantanément quel fil convient à un futur patron.</p>
        <div class="empty-actions">
          <button id="btn-empty-swatch" type="button" class="btn-primary">+ Ajouter un échantillon</button>
        </div>
      </div>
    `;
    document.getElementById('btn-empty-swatch')?.addEventListener('click', () => openSwatchModal());
    return;
  }

  if (matches.length === 0) {
    els.swatchesList.innerHTML = `
      <div class="empty-state">
        <h2>Aucun fil correspondant</h2>
        <p>Essayez d'élargir la tolérance (±1 ou ±2 mailles) ou de réduire le métrage minimum.</p>
      </div>
    `;
    return;
  }

  els.swatchesList.innerHTML = matches
    .map(({ swatch, stitchDiff, matchingLots }) => {
      const gaugeText = swatch.rows
        ? `${escapeHtml(swatch.stitches)} m. × ${escapeHtml(swatch.rows)} r.`
        : `${escapeHtml(swatch.stitches)} m.`;

      let matchBadgeHtml = '';
      if (targetStitches) {
        if (stitchDiff === 0) {
          matchBadgeHtml = '<span class="match-badge exact">Mailles exactes</span>';
        } else {
          matchBadgeHtml = `<span class="match-badge close">±${stitchDiff} maille${stitchDiff > 1 ? 's' : ''}</span>`;
        }
      }

      const lotsHtml =
        matchingLots.length > 0
          ? matchingLots
              .map(
                ({ yarn, meters }) => `
              <span class="stock-lot-pill">
                <span class="stock-lot-dot" style="background:${sanitizeHexColor(yarn.colorHex)}"></span>
                <span>${escapeHtml(yarn.colorName)} : <strong>${meters.toLocaleString('fr-FR')} m</strong></span>
              </span>
            `
              )
              .join('')
          : '<span class="stock-empty-note">Pas de pelote en stock pour ce modèle</span>';

      return `
        <article class="swatch-card" data-swatch-id="${escapeHtml(swatch.id)}">
          <div class="swatch-card-top">
            <div class="yarn-title-group">
              <h2 class="yarn-title">${escapeHtml(swatch.brand)} — ${escapeHtml(swatch.name)}</h2>
              <div class="swatch-badges-row" style="margin-top: 4px;">
                <span class="needle-badge">Aig. ${escapeHtml(swatch.needleSizeMm)} mm</span>
                ${matchBadgeHtml}
              </div>
            </div>
            <span class="swatch-gauge-badge">${gaugeText}</span>
          </div>
          ${swatch.notes ? `<p class="yarn-meta">${escapeHtml(swatch.notes)}</p>` : ''}
          <div class="stock-lots-row">${lotsHtml}</div>
        </article>
      `;
    })
    .join('');
}

async function refreshData() {
  try {
    const [yarns, swatches] = await Promise.all([getAllYarns(), getAllSwatches()]);
    state.yarns = yarns;
    state.swatches = swatches;
    updateFilterOptions();
    renderInventory();
    if (state.activeTab === 'swatches') renderSwatches();
  } catch (err) {
    console.error('Erreur IndexedDB :', err);
    els.yarnList.innerHTML = `
      <div class="empty-state" role="alert">
        <h2>Impossible d'accéder à vos données</h2>
        <p>Le stockage local (IndexedDB) a rencontré une erreur. Vérifiez que l'espace de stockage de l'appareil n'est pas saturé puis réessayez.</p>
        <div class="empty-actions">
          <button id="btn-retry-load" type="button" class="btn-primary">Réessayer</button>
        </div>
      </div>
    `;
    document.getElementById('btn-retry-load')?.addEventListener('click', refreshData);
  }
}

async function adjustQuantity(id, delta) {
  const yarn = state.yarns.find((y) => y.id === id);
  if (!yarn) return;
  const nextQty = Math.max(0, (Number(yarn.quantity) || 0) + delta);
  if (nextQty === yarn.quantity) return;
  await saveYarn({ ...yarn, quantity: nextQty });
  await refreshData();
}

function renderYarnModalSwatches(brand, name) {
  const key = getYarnLineKey(brand, name);
  if (!brand || !name) {
    els.yarnModalSwatchesSection.classList.add('hidden');
    return;
  }
  els.yarnModalSwatchesSection.classList.remove('hidden');
  const related = state.swatches.filter((s) => (s.yarnKey || getYarnLineKey(s.brand, s.name)) === key);
  if (related.length === 0) {
    els.yarnModalSwatchesList.innerHTML =
      '<span class="stock-empty-note">Aucun échantillon enregistré pour ce fil.</span>';
    return;
  }
  els.yarnModalSwatchesList.innerHTML = related
    .map(
      (s) => `
      <div class="yarn-swatch-mini" data-edit-swatch-id="${escapeHtml(s.id)}">
        <span><strong>${escapeHtml(s.stitches)} m.${s.rows ? ` × ${escapeHtml(s.rows)} r.` : ''}</strong> · Aig. ${escapeHtml(s.needleSizeMm)} mm</span>
        <span style="color:var(--text-light)">${escapeHtml(s.notes || 'Modifier')}</span>
      </div>
    `
    )
    .join('');
}

function openYarnModal(yarn = null, prefillEan = '') {
  resetDeleteYarnHold();
  els.yarnForm.reset();
  if (yarn) {
    els.yarnModalTitle.textContent = 'Modifier la pelote';
    els.fieldId.value = yarn.id;
    els.fieldBrand.value = yarn.brand || '';
    els.fieldName.value = yarn.name || '';
    els.fieldColorName.value = yarn.colorName || '';
    els.fieldColorCode.value = yarn.colorCode || '';
    els.fieldColorHex.value = sanitizeHexColor(yarn.colorHex);
    els.fieldDyeLot.value = yarn.dyeLot || '';
    els.fieldNeedle.value = yarn.needleSizeMm || '';
    els.fieldComposition.value = yarn.composition || '';
    els.fieldWeight.value = yarn.weightGrams ?? 50;
    els.fieldLength.value = yarn.lengthMeters ?? 105;
    els.fieldQuantity.value = yarn.quantity ?? 1;
    els.fieldRemaining.value = yarn.remainingGrams ?? '';
    els.fieldEan.value = yarn.ean || '';
    els.fieldNotes.value = yarn.notes || '';
    els.btnDeleteYarn.classList.remove('hidden');
    renderYarnModalSwatches(yarn.brand, yarn.name);
  } else {
    els.yarnModalTitle.textContent = 'Nouvelle pelote';
    els.fieldId.value = '';
    els.fieldColorHex.value = '#C26D4A';
    els.fieldWeight.value = 50;
    els.fieldLength.value = 105;
    els.fieldQuantity.value = 1;
    els.fieldEan.value = prefillEan || '';
    els.btnDeleteYarn.classList.add('hidden');
    els.yarnModalSwatchesSection.classList.add('hidden');
  }
  showModal(els.yarnModal);
}

function openSwatchModal(swatch = null, prefill = {}) {
  resetDeleteSwatchHold();
  els.swatchForm.reset();
  if (swatch) {
    els.swatchModalTitle.textContent = 'Modifier l’échantillon';
    els.swatchId.value = swatch.id;
    els.swatchBrand.value = swatch.brand || '';
    els.swatchName.value = swatch.name || '';
    els.swatchStitches.value = swatch.stitches ?? '';
    els.swatchRows.value = swatch.rows ?? '';
    els.swatchNeedle.value = swatch.needleSizeMm || '';
    els.swatchNotes.value = swatch.notes || '';
    els.btnDeleteSwatch.classList.remove('hidden');
  } else {
    els.swatchModalTitle.textContent = 'Nouvel échantillon (10×10 cm)';
    els.swatchId.value = '';
    els.swatchBrand.value = prefill.brand || '';
    els.swatchName.value = prefill.name || '';
    els.swatchNeedle.value = prefill.needleSizeMm || '';
    els.btnDeleteSwatch.classList.add('hidden');
  }
  showModal(els.swatchModal);
}

function closeModal(modalEl) {
  if (!modalEl || modalEl.classList.contains('hidden')) return;
  modalEl.classList.add('hidden');
  if (modalEl === els.yarnModal) resetDeleteYarnHold();
  if (modalEl === els.swatchModal) resetDeleteSwatchHold();

  const idx = modalStack.findIndex((entry) => entry.modalEl === modalEl);
  let trigger = null;
  if (idx !== -1) {
    trigger = modalStack[idx].trigger;
    modalStack.splice(idx, 1);
  }
  syncModalBodyLock();
  if (trigger && trigger.isConnected) {
    trigger.focus();
  }
}

async function openScanner(target = 'global') {
  state.scannerTarget = target;
  els.manualEanInput.value = '';
  els.scannerStatus.textContent = 'Activation de la caméra...';
  showModal(els.scannerModal);

  if (state.scannerCleanup) {
    state.scannerCleanup();
    state.scannerCleanup = null;
  }

  state.scannerCleanup = await startEanScanner(
    els.scannerVideo,
    (code) => handleScannedCode(code),
    (err) => {
      els.scannerStatus.textContent = err.message;
    }
  );
  if (els.scannerStatus.textContent === 'Activation de la caméra...') {
    els.scannerStatus.textContent = 'Placez le code-barres de l’étiquette dans le cadre.';
  }
}

function closeScanner() {
  if (state.scannerCleanup) {
    state.scannerCleanup();
    state.scannerCleanup = null;
  }
  closeModal(els.scannerModal);
}

function handleScannedCode(rawCode) {
  const code = String(rawCode || '').trim();
  if (!code) return;
  closeScanner();

  if (state.scannerTarget === 'form') {
    els.fieldEan.value = code;
    showToast(`EAN scanné : ${code}`);
    return;
  }

  const existing = state.yarns.find((y) => (y.ean || '').trim() === code);
  if (existing) {
    showToast(`Pelote trouvée (${existing.brand} — ${existing.colorName})`);
    openYarnModal(existing);
  } else {
    showToast(`Nouvel EAN : ${code}`);
    openYarnModal(null, code);
  }
}

async function downloadFile(content, filename, mimeType) {
  const file = new File([content], filename, { type: mimeType });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return { ok: true, shared: true };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { ok: false, cancelled: true };
      }
      // Fallback vers le téléchargement classique si le partage échoue
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { ok: true, shared: false };
}

async function loadSampleYarns() {
  const samples = [
    {
      id: generateId('yarn'),
      brand: 'Drops',
      name: 'Baby Merino',
      colorName: 'Sauge',
      colorCode: '48',
      colorHex: '#7D9B84',
      dyeLot: '84210',
      composition: '100% Laine Mérinos',
      weightGrams: 50,
      lengthMeters: 175,
      needleSizeMm: '3',
      quantity: 8,
      remainingGrams: 25,
      ean: '7071723000488',
      notes: 'Pour pull A'
    },
    {
      id: generateId('yarn'),
      brand: 'Phildar',
      name: 'Phil Partner 3.5',
      colorName: 'Terracotta',
      colorCode: '112',
      colorHex: '#C86D51',
      dyeLot: 'A304',
      composition: '50% Polyamide, 25% Laine, 25% Acrylique',
      weightGrams: 50,
      lengthMeters: 125,
      needleSizeMm: '3.5',
      quantity: 5,
      remainingGrams: null,
      ean: '',
      notes: ''
    },
    {
      id: generateId('yarn'),
      brand: 'Lang Yarns',
      name: 'Jawoll',
      colorName: 'Écru',
      colorCode: '0094',
      colorHex: '#EDE6D6',
      dyeLot: '2219',
      composition: '75% Laine, 25% Polyamide',
      weightGrams: 50,
      lengthMeters: 210,
      needleSizeMm: '2.5 - 3.5',
      quantity: 3,
      remainingGrams: null,
      ean: '',
      notes: 'Chaussettes'
    }
  ];

  const sampleSwatches = [
    {
      id: generateId('swatch'),
      brand: 'Drops',
      name: 'Baby Merino',
      stitches: 23,
      rows: 32,
      needleSizeMm: '3',
      notes: 'Jersey endroit, lavé et bloqué'
    },
    {
      id: generateId('swatch'),
      brand: 'Phildar',
      name: 'Phil Partner 3.5',
      stitches: 21,
      rows: 28,
      needleSizeMm: '3.5',
      notes: 'Jersey endroit'
    }
  ];

  await mergeYarns(samples);
  await mergeSwatches(sampleSwatches);
  await refreshData();
  showToast('3 pelotes et 2 échantillons ajoutés');
}

// --- Event Listeners ---

els.navInventory.addEventListener('click', () => switchTab('inventory'));
els.navSwatches.addEventListener('click', () => switchTab('swatches'));

els.searchInput.addEventListener('input', (e) => {
  state.filters.query = e.target.value;
  els.btnClearSearch.classList.toggle('hidden', !e.target.value);
  renderInventory();
});

els.btnClearSearch.addEventListener('click', () => {
  els.searchInput.value = '';
  state.filters.query = '';
  els.btnClearSearch.classList.add('hidden');
  renderInventory();
});

els.chipInStock.addEventListener('click', () => {
  state.filters.inStockOnly = !state.filters.inStockOnly;
  els.chipInStock.classList.toggle('active', state.filters.inStockOnly);
  renderInventory();
});

els.filterMaterial.addEventListener('change', (e) => {
  state.filters.material = e.target.value;
  renderInventory();
});

els.filterNeedle.addEventListener('change', (e) => {
  state.filters.needleSize = e.target.value;
  renderInventory();
});

els.sortSelect.addEventListener('change', (e) => {
  state.filters.sortBy = e.target.value;
  renderInventory();
});

els.yarnList.addEventListener('click', (e) => {
  const qtyBtn = e.target.closest('[data-action]');
  if (qtyBtn) {
    e.stopPropagation();
    const id = qtyBtn.dataset.id;
    const action = qtyBtn.dataset.action;
    adjustQuantity(id, action === 'plus' ? 1 : -1);
    return;
  }

  const card = e.target.closest('.yarn-card');
  if (card) {
    const yarn = state.yarns.find((y) => y.id === card.dataset.id);
    if (yarn) openYarnModal(yarn);
  }
});

// Filtres Échantillons
els.swatchFilterStitches.addEventListener('input', (e) => {
  state.swatchFilters.stitches = e.target.value;
  renderSwatches();
});

els.swatchFilterRows.addEventListener('input', (e) => {
  state.swatchFilters.rows = e.target.value;
  renderSwatches();
});

els.swatchFilterMeters.addEventListener('input', (e) => {
  state.swatchFilters.minMeters = e.target.value;
  renderSwatches();
});

document.querySelectorAll('[data-tolerance]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.swatchFilters.tolerance = Number(btn.dataset.tolerance) || 0;
    document.querySelectorAll('[data-tolerance]').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderSwatches();
  });
});

els.btnResetSwatchFilters.addEventListener('click', () => {
  state.swatchFilters = { stitches: '', rows: '', minMeters: '', tolerance: 0 };
  els.swatchFilterStitches.value = '';
  els.swatchFilterRows.value = '';
  els.swatchFilterMeters.value = '';
  document.querySelectorAll('[data-tolerance]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tolerance === '0');
  });
  renderSwatches();
});

els.swatchesList.addEventListener('click', (e) => {
  const card = e.target.closest('.swatch-card');
  if (!card) return;
  const swatch = state.swatches.find((s) => s.id === card.dataset.swatchId);
  if (swatch) openSwatchModal(swatch);
});

els.btnNewSwatch.addEventListener('click', () => openSwatchModal());

els.btnAddSwatchFromYarn.addEventListener('click', () => {
  openSwatchModal(null, {
    brand: els.fieldBrand.value.trim(),
    name: els.fieldName.value.trim(),
    needleSizeMm: els.fieldNeedle.value.trim()
  });
});

els.yarnModalSwatchesList.addEventListener('click', (e) => {
  const item = e.target.closest('[data-edit-swatch-id]');
  if (!item) return;
  const swatch = state.swatches.find((s) => s.id === item.dataset.editSwatchId);
  if (swatch) openSwatchModal(swatch);
});

els.navAdd.addEventListener('click', () => openYarnModal());
els.btnOpenScan.addEventListener('click', () => openScanner('global'));
els.btnScanInForm.addEventListener('click', () => openScanner('form'));
els.btnCloseScanner.addEventListener('click', closeScanner);

els.btnManualEan.addEventListener('click', () => {
  handleScannedCode(els.manualEanInput.value);
});

els.navBackup.addEventListener('click', () => {
  updateBackupLastDateUI();
  showModal(els.backupModal);
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || modalStack.length === 0) return;
  const top = modalStack[modalStack.length - 1];
  if (top.modalEl === els.scannerModal) {
    closeScanner();
  } else {
    closeModal(top.modalEl);
  }
});

document.querySelectorAll('[data-close]').forEach((el) => {
  el.addEventListener('click', () => {
    const targetId = el.getAttribute('data-close');
    const modal = document.getElementById(targetId);
    if (modal) closeModal(modal);
  });
});

els.yarnForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = els.fieldId.value;
  const existing = id ? state.yarns.find((y) => y.id === id) : null;
  const remainingRaw = els.fieldRemaining.value.trim();

  const payload = {
    ...(existing || {}),
    id: id || generateId('yarn'),
    brand: els.fieldBrand.value.trim(),
    name: els.fieldName.value.trim(),
    colorName: els.fieldColorName.value.trim(),
    colorCode: els.fieldColorCode.value.trim(),
    colorHex: sanitizeHexColor(els.fieldColorHex.value),
    dyeLot: els.fieldDyeLot.value.trim(),
    needleSizeMm: els.fieldNeedle.value.trim(),
    composition: els.fieldComposition.value.trim(),
    weightGrams: Number(els.fieldWeight.value) || 0,
    lengthMeters: Number(els.fieldLength.value) || 0,
    quantity: Math.max(0, Number(els.fieldQuantity.value) || 0),
    remainingGrams: remainingRaw === '' ? null : Math.max(0, Number(remainingRaw) || 0),
    ean: els.fieldEan.value.trim(),
    notes: els.fieldNotes.value.trim()
  };

  await saveYarn(payload);
  closeModal(els.yarnModal);
  await refreshData();
  showToast(existing ? 'Pelote mise à jour' : 'Pelote ajoutée');
});

const resetDeleteYarnHold = bindHoldToDelete(els.btnDeleteYarn, async () => {
  const id = els.fieldId.value;
  if (!id) return;
  await deleteYarn(id);
  closeModal(els.yarnModal);
  await refreshData();
  showToast('Pelote supprimée');
});

els.swatchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = els.swatchId.value;
  const existing = id ? state.swatches.find((s) => s.id === id) : null;
  const rowsRaw = els.swatchRows.value.trim();

  const payload = {
    ...(existing || {}),
    id: id || generateId('swatch'),
    brand: els.swatchBrand.value.trim(),
    name: els.swatchName.value.trim(),
    stitches: Number(els.swatchStitches.value) || 0,
    rows: rowsRaw === '' ? null : Number(rowsRaw),
    needleSizeMm: els.swatchNeedle.value.trim(),
    notes: els.swatchNotes.value.trim()
  };

  await saveSwatch(payload);
  closeModal(els.swatchModal);
  await refreshData();
  if (!els.yarnModal.classList.contains('hidden')) {
    renderYarnModalSwatches(els.fieldBrand.value, els.fieldName.value);
  }
  showToast(existing ? 'Échantillon mis à jour' : 'Échantillon enregistré');
});

const resetDeleteSwatchHold = bindHoldToDelete(els.btnDeleteSwatch, async () => {
  const id = els.swatchId.value;
  if (!id) return;
  await deleteSwatch(id);
  closeModal(els.swatchModal);
  await refreshData();
  if (!els.yarnModal.classList.contains('hidden')) {
    renderYarnModalSwatches(els.fieldBrand.value, els.fieldName.value);
  }
  showToast('Échantillon supprimé');
});

els.btnExportJson.addEventListener('click', async () => {
  const dateStr = new Date().toISOString().slice(0, 10);
  const result = await downloadFile(
    serializeYarnsToJson(state.yarns, state.swatches),
    `inventaire-laines-${dateStr}.json`,
    'application/json'
  );
  if (result.ok) {
    recordBackupTimestamp();
    showToast(result.shared ? 'Sauvegarde JSON partagée' : 'Sauvegarde JSON téléchargée');
  }
});

els.btnExportCsv.addEventListener('click', async () => {
  const dateStr = new Date().toISOString().slice(0, 10);
  const result = await downloadFile(
    serializeYarnsToCsv(state.yarns),
    `inventaire-laines-${dateStr}.csv`,
    'text/csv;charset=utf-8'
  );
  if (result.ok) {
    recordBackupTimestamp();
    showToast(result.shared ? 'Export CSV partagé' : 'Export CSV téléchargé');
  }
});

els.importFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const { yarns, swatches } = parseBackupFromJson(text);
    const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'merge';
    if (mode === 'replace') {
      await replaceAllYarns(yarns);
      await replaceAllSwatches(swatches);
    } else {
      await mergeYarns(yarns);
      await mergeSwatches(swatches);
    }
    await refreshData();
    closeModal(els.backupModal);
    showToast(`${yarns.length} pelote(s) et ${swatches.length} échantillon(s) importés`);
  } catch (err) {
    showToast(err.message || 'Erreur lors de l’import');
  } finally {
    e.target.value = '';
  }
});

// Demande de stockage persistant (iOS / Safari PWA)
navigator.storage?.persist?.().catch(() => {});

// Enregistrement et mise à jour contrôlée du Service Worker PWA
function showSwUpdateBanner(worker) {
  waitingServiceWorker = worker;
  els.swUpdateBanner?.classList.remove('hidden');
}

els.btnSwUpdate?.addEventListener('click', () => {
  if (!waitingServiceWorker) return;
  els.swUpdateBanner?.classList.add('hidden');
  waitingServiceWorker.postMessage({ type: 'SKIP_WAITING' });
});

if ('serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        if (registration.waiting) {
          showSwUpdateBanner(registration.waiting);
        }
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              showSwUpdateBanner(newWorker);
            }
          });
        });
      })
      .catch(() => {});
  });
}

refreshData();
