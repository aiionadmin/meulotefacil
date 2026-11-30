/**
 * Contadores derivados da mesma coleção da lista (§2.8).
 * Nunca número fixo — sempre a partir do array filtrado/visível.
 */

export function aPagarPagamentos(
  pags: { status: string; valor: number; valorPago?: number }[]
) {
  return pags
    .filter((p) => p.status !== "pago")
    .reduce((a, p) => a + (p.valor - (p.valorPago ?? 0)), 0);
}

export function countByStatus<T extends { status: string }>(
  rows: T[],
  status: string
) {
  return rows.filter((r) => r.status === status).length;
}
