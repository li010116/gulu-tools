export function formatOptionalPercent(val: number | null | undefined, digits = 1): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return '--';
  }
  return `${val.toFixed(digits)}%`;
}

export function formatOptionalFreqMhz(mhz: number | null | undefined): string {
  if (typeof mhz !== 'number' || !Number.isFinite(mhz) || mhz <= 0) {
    return '--';
  }
  if (mhz >= 1000) {
    return `${(mhz / 1000).toFixed(2)} GHz`;
  }
  return `${Math.round(mhz)} MHz`;
}
