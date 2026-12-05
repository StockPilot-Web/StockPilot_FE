export const DEFAULT_PRODUCT_IMAGE = '/default-product.jpg';

const LEGACY_PLACEHOLDER_RE = /images\.unsplash\.com\/photo-(?:1549007994-cb92caebd54b|1583485088034-697b5bc54ccd)/i;

export function isLegacyPlaceholderImage(url) {
  return typeof url === 'string' && LEGACY_PLACEHOLDER_RE.test(url);
}

export function resolveProductImage(prodOrUrl) {
  const raw = typeof prodOrUrl === 'string' ? prodOrUrl : prodOrUrl?.imageUrl;
  if (typeof raw === 'string' && raw.trim() !== '' && !isLegacyPlaceholderImage(raw)) {
    return raw.trim();
  }
  return DEFAULT_PRODUCT_IMAGE;
}

export function handleProductImageError(e) {
  const img = e?.currentTarget;
  if (!img) return;
  img.onerror = null;
  if (!img.src.endsWith(DEFAULT_PRODUCT_IMAGE)) {
    img.src = DEFAULT_PRODUCT_IMAGE;
  }
}
