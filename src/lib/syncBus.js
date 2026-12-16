import { queryClient, queryKeys } from './queryClient';
import { useAuthStore } from '../components/store/authStore';
import { useProductStore } from '../components/store/productStore';
import { useAlertsStore } from '../components/store/alertsStore';
import { usePricingStore } from '../components/store/pricingStore';
import { useInventoryStore } from '../components/store/inventoryStore';
import { canRunDecisionEngine } from '../config/permissions.config';

const CHANNEL_NAME = 'stockpilot_channel';
const TAB_ID = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const DOMAIN_ALIASES = {
  dashboard: ['analytics', 'tax'],
  orders: ['orders', 'staff'],
};

function normalizeDomains(domains) {
  const list = Array.isArray(domains) ? domains : [domains];
  const expanded = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== 'string') continue;
    const aliases = DOMAIN_ALIASES[raw];
    if (aliases) {
      aliases.forEach((d) => expanded.add(d));
    } else {
      expanded.add(raw);
    }
  }
  return Array.from(expanded);
}

/**
 * Capture the active tenant/user scope right before starting an async mutation so a late
 * response cannot invalidate or refresh a different store after a tenant switch.
 */
export function captureSyncScope() {
  const user = useAuthStore.getState().user;
  return {
    userId: user?.id ?? null,
    storeId: user?.storeId ?? null,
  };
}

function getQueryPrefixesForDomain(domain) {
  switch (domain) {
    case 'orders':
      return [queryKeys.orders.all()];
    case 'historicalSales':
      return [queryKeys.historicalSales.all()];
    case 'products':
      return [queryKeys.products.all()];
    case 'inventory':
      return [queryKeys.inventory.all()];
    case 'alerts':
      return [queryKeys.alerts.all()];
    case 'pricing':
      return [queryKeys.pricing.all()];
    case 'analytics':
      return [queryKeys.analytics.all()];
    case 'tax':
      return [queryKeys.tax.all()];
    case 'staff':
      return [queryKeys.staff.all()];
    default:
      return [];
  }
}

const ENGINE_DERIVED_DOMAINS = new Set(['alerts', 'pricing', 'analytics', 'tax']);
const SETTLED_SYNC_DELAYS_MS = [900, 2100];
let settledSyncTimers = [];

function clearSettledSyncTimers() {
  for (const timerId of settledSyncTimers) {
    clearTimeout(timerId);
  }
  settledSyncTimers = [];
}

function scheduleSettledRecomputeSync(domains) {
  if (typeof window === 'undefined') return;
  const derived = domains.filter((d) => ENGINE_DERIVED_DOMAINS.has(d));
  if (derived.length === 0) return;

  const currentUser = useAuthStore.getState().user;
  const storeId = currentUser?.storeId ?? null;
  const userId = currentUser?.id ?? null;
  if (storeId == null) return;

  clearSettledSyncTimers();
  for (const delayMs of SETTLED_SYNC_DELAYS_MS) {
    const timerId = setTimeout(() => {
      const latestUser = useAuthStore.getState().user;
      if (
        (latestUser?.storeId ?? null) !== storeId ||
        (userId != null && (latestUser?.id ?? null) !== userId)
      ) {
        return;
      }
      applyDomainInvalidation(derived, { settledPass: true });
    }, delayMs);
    settledSyncTimers.push(timerId);
  }
}

function applyDomainInvalidation(domains, options = {}) {
  const normalized = normalizeDomains(domains);
  if (normalized.length === 0) return;

  const domainSet = new Set(normalized);

  // 1. Invalidate matching TanStack Query prefixes (active queries refetch immediately; inactive mark stale).
  for (const domain of domainSet) {
    const prefixes = getQueryPrefixesForDomain(domain);
    for (const queryKey of prefixes) {
      queryClient.invalidateQueries({ queryKey, refetchType: 'active' });
    }
  }

  // 2. Reset Zustand cache timestamps and trigger silent refreshes only for affected stores.
  const role = useAuthStore.getState().user?.role;
  if (domainSet.has('products')) {
    useProductStore.setState({ lastFetchedAt: 0 });
    useProductStore.getState().fetchProducts({ force: true }).catch(() => {});
  }
  if (domainSet.has('inventory')) {
    useInventoryStore.setState({ lastFetchedAt: 0 });
    useInventoryStore.getState().fetchBalances({ silent: true, force: true }).catch(() => {});
    useInventoryStore.getState().fetchMovements({ silent: true, force: true }).catch(() => {});
  }
  if (domainSet.has('alerts')) {
    useAlertsStore.setState({ lastFetchedAt: 0 });
    useAlertsStore.getState().fetchAlerts({ silent: true, force: true }).catch(() => {});
  }
  if (domainSet.has('pricing') && canRunDecisionEngine(role)) {
    usePricingStore.setState({ lastFetchedAt: 0 });
    usePricingStore.getState().fetchRecommendations({ silent: true, force: true }).catch(() => {});
  }

  if (!options.settledPass) {
    scheduleSettledRecomputeSync(normalized);
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('stockpilot_domain_changed', { detail: { domains: normalized } }));
    } catch {
      // Ignore CustomEvent errors in restricted environments.
    }
  }
}

/**
 * Broadcast domain changes across the current tab and other same-store browser tabs.
 * Must only be called after a mutation succeeds.
 */
export function emitDomainChange(domains, meta = {}) {
  const currentUser = useAuthStore.getState().user;
  const currentStoreId = currentUser?.storeId ?? null;
  const currentUserId = currentUser?.id ?? null;
  const targetStoreId = meta.storeId !== undefined ? meta.storeId : currentStoreId;
  const targetUserId = meta.userId !== undefined ? meta.userId : currentUserId;

  // Guard against stale responses after switching store, user, or logging out.
  if (targetStoreId == null || currentStoreId == null || String(targetStoreId) !== String(currentStoreId)) {
    return;
  }
  if (targetUserId != null && currentUserId != null && String(targetUserId) !== String(currentUserId)) {
    return;
  }

  const normalized = normalizeDomains(domains);
  if (normalized.length === 0) return;

  applyDomainInvalidation(normalized);

  if (meta.localOnly || typeof BroadcastChannel === 'undefined') return;
  try {
    const bc = new BroadcastChannel(CHANNEL_NAME);
    bc.postMessage({
      type: 'DOMAIN_CHANGED',
      storeId: currentStoreId,
      domains: normalized,
      sourceTabId: TAB_ID,
      ts: Date.now(),
      ...(meta.reason ? { reason: meta.reason } : {}),
    });
    bc.close();
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts.
  }
}

/**
 * Register one global BroadcastChannel listener (in MainLayout) and clean it up on unmount.
 * Cross-tab events only apply locally if storeId matches, and never re-broadcast.
 */
export function initSyncBusListener() {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  let bc;
  try {
    bc = new BroadcastChannel(CHANNEL_NAME);
    bc.onmessage = (event) => {
      const msg = event?.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.sourceTabId && msg.sourceTabId === TAB_ID) return;

      const currentStoreId = useAuthStore.getState().user?.storeId ?? null;
      if (currentStoreId == null) return;

      if (msg.type === 'DOMAIN_CHANGED') {
        if (msg.storeId == null || String(msg.storeId) !== String(currentStoreId)) return;
        applyDomainInvalidation(msg.domains);
        return;
      }

      // Legacy cross-tab messages must still carry matching storeId to prevent cross-tenant leaks.
      if (msg.storeId == null || String(msg.storeId) !== String(currentStoreId)) return;
      if (msg.type === 'PRODUCTS_UPDATED') {
        applyDomainInvalidation(['products', 'inventory', 'pricing', 'alerts']);
      } else if (msg.type === 'ORDERS_UPDATED') {
        applyDomainInvalidation(['orders', 'historicalSales', 'dashboard', 'inventory', 'alerts', 'pricing']);
      }
    };
  } catch {
    return () => {};
  }

  return () => {
    try {
      bc?.close();
    } catch {
      // Ignore close error.
    }
  };
}
