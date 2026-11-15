/**
 * Extrait les matières/compositions distinctes présentes dans l'inventaire.
 * @param {Array<object>} yarns
 * @returns {Array<string>}
 */
export function extractMaterials(yarns) {
  const set = new Set();
  for (const yarn of yarns) {
    if (!yarn.composition) continue;
    const parts = yarn.composition.split(',').map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      // Retire les pourcentages éventuels pour regrouper (ex: "100% Laine Mérinos" -> "Laine Mérinos")
      const cleaned = part.replace(/^\d+\s*%\s*/i, '').trim();
      if (cleaned) set.add(cleaned);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
}

/**
 * Extrait les tailles d'aiguilles distinctes présentes dans l'inventaire.
 * @param {Array<object>} yarns
 * @returns {Array<string>}
 */
export function extractNeedleSizes(yarns) {
  const set = new Set();
  for (const yarn of yarns) {
    const size = (yarn.needleSizeMm || '').trim();
    if (size) set.add(size);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
}

/**
 * Filtre et trie les pelotes selon les critères actifs.
 * @param {Array<object>} yarns
 * @param {{ query?: string, inStockOnly?: boolean, material?: string, needleSize?: string, sortBy?: string }} filters
 * @returns {Array<object>}
 */
export function filterYarns(yarns, filters = {}) {
  const query = (filters.query || '').trim().toLowerCase();
  const inStockOnly = Boolean(filters.inStockOnly);
  const material = (filters.material || '').trim().toLowerCase();
  const needleSize = (filters.needleSize || '').trim();
  const sortBy = filters.sortBy || 'updatedAt';

  const filtered = yarns.filter((yarn) => {
    if (inStockOnly) {
      const hasStock = (Number(yarn.quantity) || 0) > 0 || (Number(yarn.remainingGrams) || 0) > 0;
      if (!hasStock) return false;
    }

    if (material) {
      const comp = (yarn.composition || '').toLowerCase();
      if (!comp.includes(material)) return false;
    }

    if (needleSize) {
      if ((yarn.needleSizeMm || '').trim() !== needleSize) return false;
    }

    if (query) {
      const haystack = [
        yarn.brand,
        yarn.name,
        yarn.colorName,
        yarn.colorCode,
        yarn.dyeLot,
        yarn.composition,
        yarn.ean,
        yarn.notes
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'brand') {
      return `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`, 'fr');
    }
    if (sortBy === 'quantityDesc') {
      return (Number(b.quantity) || 0) - (Number(a.quantity) || 0);
    }
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}
