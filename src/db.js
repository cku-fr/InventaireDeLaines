const DB_NAME = 'atelier-laine-db';
const DB_VERSION = 2;
const STORE_YARNS = 'yarns';
const STORE_SWATCHES = 'swatches';

export function generateId(prefix = 'yarn') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

export function getYarnLineKey(brand, name) {
  return `${String(brand || '').trim().toLowerCase()}::${String(name || '').trim().toLowerCase()}`;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_YARNS)) {
        const store = db.createObjectStore(STORE_YARNS, { keyPath: 'id' });
        store.createIndex('ean', 'ean', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SWATCHES)) {
        const swatchStore = db.createObjectStore(STORE_SWATCHES, { keyPath: 'id' });
        swatchStore.createIndex('yarnKey', 'yarnKey', { unique: false });
        swatchStore.createIndex('stitches', 'stitches', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// --- YARNS ---

export async function getAllYarns() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_YARNS, 'readonly');
    const req = tx.objectStore(STORE_YARNS).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function saveYarn(yarn) {
  const db = await openDatabase();
  const now = Date.now();
  const record = {
    ...yarn,
    id: yarn.id || generateId('yarn'),
    createdAt: yarn.createdAt || now,
    updatedAt: now
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_YARNS, 'readwrite');
    const req = tx.objectStore(STORE_YARNS).put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteYarn(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_YARNS, 'readwrite');
    const req = tx.objectStore(STORE_YARNS).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function replaceAllYarns(yarns) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_YARNS, 'readwrite');
    const store = tx.objectStore(STORE_YARNS);
    store.clear();
    const now = Date.now();
    for (const y of yarns) {
      store.put({
        ...y,
        id: y.id || generateId('yarn'),
        createdAt: y.createdAt || now,
        updatedAt: now
      });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function mergeYarns(yarns) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_YARNS, 'readwrite');
    const store = tx.objectStore(STORE_YARNS);
    const now = Date.now();
    for (const y of yarns) {
      store.put({
        ...y,
        id: y.id || generateId('yarn'),
        createdAt: y.createdAt || now,
        updatedAt: now
      });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- SWATCHES (ÉCHANTILLONS) ---

export async function getAllSwatches() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SWATCHES, 'readonly');
    const req = tx.objectStore(STORE_SWATCHES).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSwatch(swatch) {
  const db = await openDatabase();
  const now = Date.now();
  const brand = String(swatch.brand || '').trim();
  const name = String(swatch.name || '').trim();
  const record = {
    ...swatch,
    id: swatch.id || generateId('swatch'),
    brand,
    name,
    yarnKey: getYarnLineKey(brand, name),
    stitches: Number(swatch.stitches) || 0,
    rows: swatch.rows === null || swatch.rows === undefined || swatch.rows === '' ? null : Number(swatch.rows),
    needleSizeMm: String(swatch.needleSizeMm || '').trim(),
    notes: String(swatch.notes || '').trim(),
    createdAt: swatch.createdAt || now,
    updatedAt: now
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SWATCHES, 'readwrite');
    const req = tx.objectStore(STORE_SWATCHES).put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSwatch(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SWATCHES, 'readwrite');
    const req = tx.objectStore(STORE_SWATCHES).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function replaceAllSwatches(swatches) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SWATCHES, 'readwrite');
    const store = tx.objectStore(STORE_SWATCHES);
    store.clear();
    const now = Date.now();
    for (const s of swatches) {
      store.put({
        ...s,
        id: s.id || generateId('swatch'),
        yarnKey: getYarnLineKey(s.brand, s.name),
        createdAt: s.createdAt || now,
        updatedAt: now
      });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function mergeSwatches(swatches) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SWATCHES, 'readwrite');
    const store = tx.objectStore(STORE_SWATCHES);
    const now = Date.now();
    for (const s of swatches) {
      store.put({
        ...s,
        id: s.id || generateId('swatch'),
        yarnKey: getYarnLineKey(s.brand, s.name),
        createdAt: s.createdAt || now,
        updatedAt: now
      });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- BACKUP JSON & CSV ---

export function serializeYarnsToJson(yarns, swatches = []) {
  return JSON.stringify(
    {
      app: 'atelier-laine-pwa',
      version: 2,
      exportedAt: new Date().toISOString(),
      yarns,
      swatches
    },
    null,
    2
  );
}

export function parseBackupFromJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  const rawYarns = Array.isArray(parsed) ? parsed : parsed?.yarns;
  if (!Array.isArray(rawYarns)) {
    throw new Error('Format JSON invalide : tableau de pelotes attendu.');
  }
  const yarns = rawYarns.map((item) => ({
    id: item.id || generateId('yarn'),
    brand: String(item.brand || '').trim(),
    name: String(item.name || '').trim(),
    colorName: String(item.colorName || '').trim(),
    colorCode: String(item.colorCode || '').trim(),
    colorHex: String(item.colorHex || '#C26D4A'),
    dyeLot: String(item.dyeLot || '').trim(),
    composition: String(item.composition || '').trim(),
    weightGrams: Number(item.weightGrams) || 0,
    lengthMeters: Number(item.lengthMeters) || 0,
    needleSizeMm: String(item.needleSizeMm || '').trim(),
    quantity: Math.max(0, Number(item.quantity) || 0),
    remainingGrams:
      item.remainingGrams === null || item.remainingGrams === undefined || item.remainingGrams === ''
        ? null
        : Math.max(0, Number(item.remainingGrams) || 0),
    ean: String(item.ean || '').trim(),
    notes: String(item.notes || '').trim(),
    createdAt: Number(item.createdAt) || Date.now(),
    updatedAt: Number(item.updatedAt) || Date.now()
  }));

  const rawSwatches = Array.isArray(parsed?.swatches) ? parsed.swatches : [];
  const swatches = rawSwatches.map((s) => ({
    id: s.id || generateId('swatch'),
    brand: String(s.brand || '').trim(),
    name: String(s.name || '').trim(),
    yarnKey: getYarnLineKey(s.brand, s.name),
    stitches: Number(s.stitches) || 0,
    rows: s.rows === null || s.rows === undefined || s.rows === '' ? null : Number(s.rows),
    needleSizeMm: String(s.needleSizeMm || '').trim(),
    notes: String(s.notes || '').trim(),
    createdAt: Number(s.createdAt) || Date.now(),
    updatedAt: Number(s.updatedAt) || Date.now()
  }));

  return { yarns, swatches };
}

function escapeCsvField(value) {
  const str = String(value ?? '');
  if (/[",;\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeYarnsToCsv(yarns) {
  const headers = [
    'Marque',
    'Modèle',
    'Couleur',
    'Code couleur',
    'Bain / Lot',
    'Composition',
    'Poids pelote (g)',
    'Métrage pelote (m)',
    'Aiguilles (mm)',
    'Quantité',
    'Grammes restants',
    'EAN',
    'Notes'
  ];
  const rows = yarns.map((y) =>
    [
      y.brand,
      y.name,
      y.colorName,
      y.colorCode,
      y.dyeLot,
      y.composition,
      y.weightGrams,
      y.lengthMeters,
      y.needleSizeMm,
      y.quantity,
      y.remainingGrams ?? '',
      y.ean,
      y.notes
    ]
      .map(escapeCsvField)
      .join(';')
  );
  return '\uFEFF' + [headers.join(';'), ...rows].join('\n');
}
