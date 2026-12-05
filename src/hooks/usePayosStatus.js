import { useCallback, useEffect, useState } from 'react';
import { apiGetPaymentConfig } from '../services/analyticsService';

/**
 * Whether the store can take VietQR bank transfers (PayOS connected, switched on, keys readable).
 * The config API is owner-only, so for staff `known` stays false and the server's own check on
 * "create QR" remains the source of truth. Re-checks when the tab regains focus, so an owner who
 * connects PayOS in another tab sees it here without reloading.
 *
 * reason: 'not_configured' | 'inactive' | 'needs_reentry' | null
 */
export function usePayosStatus(enabled) {
  const [status, setStatus] = useState({ known: false, ready: false, reason: null });

  const refresh = useCallback(async () => {
    if (!enabled) return null;
    try {
      const cfg = await apiGetPaymentConfig();
      const reason = !cfg?.configured ? 'not_configured' : cfg?.needsReentry ? 'needs_reentry' : !cfg?.active ? 'inactive' : null;
      const next = { known: true, ready: reason === null, reason };
      setStatus(next);
      return next;
    } catch {
      // Unknown (network/permission): do not block the cashier; the server still checks on create-QR.
      return null;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    refresh();
    const onReturn = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [enabled, refresh]);

  return { ...status, refresh };
}

/** Settings page, Payment tab (owner only). */
export const PAYMENT_SETTINGS_PATH = '/settings?tab=payment';
