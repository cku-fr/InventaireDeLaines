import { getYarnLineKey } from './db.js';
import { calcTotalMeters } from './calculations.js';

/**
 * Recherche et trie les échantillons compatibles avec un patron.
 * @param {object} params
 * @param {Array<object>} params.swatches
 * @param {Array<object>} params.yarns
 * @param {number|null} params.targetStitches - Mailles pour 10 cm (prioritaire)
 * @param {number|null} params.targetRows - Rangs pour 10 cm (optionnel)
 * @param {number} params.toleranceStitches - 0, 1 ou 2 mailles
 * @param {number|null} params.minMeters - Métrage minimum en stock (m)
 * @returns {Array<object>}
 */
export function matchSwatchesForProject({
  swatches = [],
  yarns = [],
  targetStitches = null,
  targetRows = null,
  toleranceStitches = 0,
  minMeters = null
}) {
  // Regrouper les pelotes en stock par (brand, name)
  const stockByLine = new Map();
  for (const y of yarns) {
    const key = getYarnLineKey(y.brand, y.name);
    const meters = calcTotalMeters(y);
    if (!stockByLine.has(key)) stockByLine.set(key, []);
    stockByLine.get(key).push({ yarn: y, meters });
  }

  const hasStitchTarget = targetStitches !== null && !Number.isNaN(targetStitches) && targetStitches > 0;
  const hasRowTarget = targetRows !== null && !Number.isNaN(targetRows) && targetRows > 0;
  const hasMinMeters = minMeters !== null && !Number.isNaN(minMeters) && minMeters > 0;

  const results = [];

  for (const swatch of swatches) {
    const stitchDiff = hasStitchTarget ? Math.abs((Number(swatch.stitches) || 0) - targetStitches) : 0;
    if (hasStitchTarget && stitchDiff > toleranceStitches) {
      continue;
    }

    const rowDiff =
      hasRowTarget && swatch.rows !== null && swatch.rows !== undefined
        ? Math.abs(Number(swatch.rows) - targetRows)
        : 0;

    const lineKey = swatch.yarnKey || getYarnLineKey(swatch.brand, swatch.name);
    const matchingLots = (stockByLine.get(lineKey) || []).filter((entry) => entry.meters > 0);
    const maxLotMeters = matchingLots.reduce((max, e) => Math.max(max, e.meters), 0);
    const totalLineMeters = matchingLots.reduce((sum, e) => sum + e.meters, 0);

    if (hasMinMeters) {
      // On garde le fil si au moins un coloris/lot (ou le total du modèle) atteint le métrage demandé
      const enoughStock = matchingLots.some((e) => e.meters >= minMeters) || totalLineMeters >= minMeters;
      if (!enoughStock) continue;
    }

    // Score de proximité : priorité absolue aux mailles, puis aux rangs, puis au métrage dispo
    const score = stitchDiff * 1000 + rowDiff * 10;

    results.push({
      swatch,
      stitchDiff,
      rowDiff,
      score,
      matchingLots,
      maxLotMeters,
      totalLineMeters
    });
  }

  return results.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return b.totalLineMeters - a.totalLineMeters;
  });
}
