/** Ported from the demo's fmt() , BHD amounts throughout. */
export function fmt(n: number | string): string {
  // Always two decimals, and the third when there are fils (20 November
  // 2026): BHD 1,113.30 rather than BHD 1,113.3, and BHD 199.441 kept.
  return `BHD ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;
}
