const PESO = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

/** A centavo amount as pesos, e.g. 50762 → "₱507.62". */
export function formatPeso(minor: number): string {
  return PESO.format(minor / 100);
}
