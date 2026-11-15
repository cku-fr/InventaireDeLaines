/**
 * Calcule le poids total disponible (en grammes) pour une fiche de pelote.
 * @param {object} yarn
 * @returns {number}
 */
export function calcTotalGrams(yarn) {
  const qty = Math.max(0, Number(yarn.quantity) || 0);
  const unitWeight = Math.max(0, Number(yarn.weightGrams) || 0);
  const remaining = Math.max(0, Number(yarn.remainingGrams) || 0);
  return Math.round((qty * unitWeight + remaining) * 10) / 10;
}

/**
 * Calcule le métrage total disponible (en mètres) pour une fiche de pelote.
 * @param {object} yarn
 * @returns {number}
 */
export function calcTotalMeters(yarn) {
  const unitWeight = Number(yarn.weightGrams) || 0;
  const unitLength = Math.max(0, Number(yarn.lengthMeters) || 0);
  if (unitWeight <= 0 || unitLength <= 0) {
    // Si le poids unitaire n'est pas renseigné, on multiplie simplement par le nombre de pelotes
    const qty = Math.max(0, Number(yarn.quantity) || 0);
    return Math.round(qty * unitLength);
  }
  const totalGrams = calcTotalGrams(yarn);
  return Math.round(totalGrams * (unitLength / unitWeight));
}

/**
 * Calcule les statistiques globales sur une liste de pelotes.
 * @param {Array<object>} yarns
 * @returns {{ references: number, totalBalls: number, totalGrams: number, totalMeters: number }}
 */
export function calcInventoryStats(yarns) {
  return yarns.reduce(
    (acc, yarn) => {
      acc.references += 1;
      acc.totalBalls += Math.max(0, Number(yarn.quantity) || 0);
      acc.totalGrams += calcTotalGrams(yarn);
      acc.totalMeters += calcTotalMeters(yarn);
      return acc;
    },
    { references: 0, totalBalls: 0, totalGrams: 0, totalMeters: 0 }
  );
}
