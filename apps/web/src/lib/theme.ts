/**
 * Aplica el color primario corporativo (White-Label por empresa) a las
 * variables CSS de Familia C (`--primary`, `--primary-foreground`, `--ring`).
 */
export function applyBrandColor(hex: string) {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return;

  const num = parseInt(clean, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }

  const hsl = `${(h * 360).toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`;
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  const fgHsl = luminance > 0.65 ? '222.2 84% 4.9%' : '210 40% 98%';

  const root = document.documentElement.style;
  root.setProperty('--primary', hsl);
  root.setProperty('--primary-foreground', fgHsl);
  root.setProperty('--ring', hsl);
}

export function resetBrandColor() {
  const root = document.documentElement.style;
  root.removeProperty('--primary');
  root.removeProperty('--primary-foreground');
  root.removeProperty('--ring');
}
