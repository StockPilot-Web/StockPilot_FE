import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Search, Plus, Trash2, Printer, CheckCircle, Banknote, QrCode, X, ShoppingBag, ChevronRight, ChevronLeft, Check, AlertCircle,
  FileText, Minus, Package, RefreshCw,
  Receipt, Scan, Wifi, Loader2, Copy, ExternalLink,
  Smartphone, ShieldCheck
} from 'lucide-react';
import { useToast } from '../../components/common/Toast';
import { useAuthStore } from '../../components/store/authStore';
import { isOwner } from '../../config/permissions.config';
import { useTranslation } from '../../i18n/useTranslation';
import { formatCategoryName } from '../../components/store/productStore';
import { emitDomainChange } from '../../lib/syncBus';
import { useEnterSearch } from '../../hooks/useEnterSearch';
import { usePayosStatus, PAYMENT_SETTINGS_PATH } from '../../hooks/usePayosStatus';
import { useNavigate } from 'react-router-dom';
import {
  apiGetPosProducts,
  apiCreatePosSale,
  apiCreatePayosLink,
  apiCheckPayosStatus,
  apiCreateMomoPayment,
  apiCheckMomoStatus,
  apiConfirmMomoSuccess
} from '../../services/posService';
import { apiClient } from '../../lib/apiClient';
import { resolveProductImage, handleProductImageError } from '../../utils/productImage';
import { BrowserQRCodeSvgWriter } from '@zxing/library';
import { docSoThanhChu } from '../../utils/numberToWordsVN';
import { ReceiptPrintContent, ReceiptPrintPortal } from '../../components/pos/ReceiptPrintView';
import { formatVND as sharedFormatVND } from '../../utils/formatters';

const POS_PRODUCTS_CACHE_TTL_MS = 60_000;
let posProductsCache = [];
let posProductsFetchedAt = 0;
let posProductsRequest = null;
let posProductsCacheKey = null;

function getPosProductsCacheKey() {
  try {
    const stored = JSON.parse(localStorage.getItem('stockpilot-auth') || '{}');
    const state = stored.state || stored;
    return String(state.user?.storeId || state.user?.store?.id || state.user?.id || state.token || 'anonymous');
  } catch  {
    return 'anonymous';
  }
}


function buildPairingQrPayload(code) {
  const baseUrl = apiClient.defaults?.baseURL || '';
  if (baseUrl && !baseUrl.includes('localhost') && !baseUrl.includes('127.0.0.1')) {
    return JSON.stringify({ code, serverUrl: baseUrl });
  }
  if (typeof window !== 'undefined' && window.location) {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return JSON.stringify({ code, serverUrl: `${window.location.protocol}//${host}:5000/api/v1` });
    }
  }
  return JSON.stringify({ code });
}

function PairingQrSvg({ value, size = 160 }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !value) return;
    el.innerHTML = '';
    try {
      const writer = new BrowserQRCodeSvgWriter();
      const svg = writer.write(value, size, size);
      svg.setAttribute('width', String(size));
      svg.setAttribute('height', String(size));
      svg.style.display = 'block';
      el.appendChild(svg);
    } catch  {
      // Fallback handled cleanly if writer fails
    }
  }, [value, size]);

  return <div ref={containerRef} className="inline-flex items-center justify-center bg-white p-2 rounded-xl border border-slate-200 shadow-xs" />;
}

function safeNum(val) {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  if (typeof val === 'object') {
    if (typeof val.toNumber === 'function') return val.toNumber();
    if (Array.isArray(val.d) && val.d.length > 0) {
      return Number(val.d[0]) * (val.s < 0 ? -1 : 1);
    }
    return 0;
  }
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}

function formatVND(n) {
  return sharedFormatVND(safeNum(n));
}

export function getProductStock(p) {
  if (!p) return 0;
  if (Array.isArray(p.stockItems) && p.stockItems.length > 0) {
    const hasBalances = p.stockItems.some((si) => Array.isArray(si.balances) && si.balances.length > 0);
    if (hasBalances) {
      return p.stockItems.reduce((acc, si) => {
        const sum = si.balances?.reduce((s, b) => s + (Number(b.quantity) || 0), 0) ?? 0;
        return acc + sum;
      }, 0);
    }
    const hasQty = p.stockItems.some((si) => typeof si.quantity === 'number');
    if (hasQty) {
      return p.stockItems.reduce((acc, si) => acc + (Number(si.quantity) || 0), 0);
    }
  }
  if (typeof p.stock === 'number' && !isNaN(p.stock)) return p.stock;
  return 0;
}

function getPosProductImage(p) {
  return resolveProductImage(p);
}

function _applyPosOverrides(products) {
  try { localStorage.removeItem('stockpilot_overrides'); } catch  {}
  return products;
}



export function PosPage() {
  const { toast } = useToast();
  const { user } = useAuthStore();
  // Only the shop owner may sell at a price other than the catalog price (enforced by the server too).
  const canEditPrice = isOwner(user?.role);
  const { t, language } = useTranslation();
  const isEn = language === 'en';
  const navigate = useNavigate();

  // Bank transfer (VietQR PayOS) needs the store's PayOS account connected in Settings → Payment.
  // Owners: known up front (owner-only API). Staff: learnt from the server's reply on the first try.
  const payos = usePayosStatus(canEditPrice);
  const [staffPayosUnavailable, setStaffPayosUnavailable] = useState(false);
  const transferUnavailable = canEditPrice ? payos.known && !payos.ready : staffPayosUnavailable;
  // { reason } while the "connect PayOS first" dialog is open.
  const [payosSetupDialog, setPayosSetupDialog] = useState(null);
  useEffect(() => {
    if (transferUnavailable) setPaymentMethod((m) => (m === 'BANK_TRANSFER' ? 'CASH' : m));
  }, [transferUnavailable]);

  const initialCacheKey = getPosProductsCacheKey();
  const hasInitialCache = posProductsCacheKey === initialCacheKey && posProductsCache.length > 0;
  const searchInputRef = useRef(null);
  const [products, setProducts] = useState(() => (hasInitialCache ? posProductsCache : []));
  const [isLoadingProducts, setIsLoadingProducts] = useState(() => !hasInitialCache);
  const [isRefreshingProducts, setIsRefreshingProducts] = useState(false);
  const productsRef = useRef(products);
  productsRef.current = products;
  const { draft: searchDraft, query: searchProduct, setDraft: setSearchDraft, apply: applySearch, clear: clearSearch } = useEnterSearch();
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  const [tabs, setTabs] = useState([
    {
      id: 1,
      name: 'Hóa đơn 1',
      items: [],
      customer: { name: 'Khách lẻ', phone: '' },
      note: '',
      discount: 0,
      saleMode: 'counter'
    }
  ]);
  const [activeTabId, setActiveTabId] = useState(1);

  const activeTab = useMemo(() => {
    return tabs.find((t) => t.id === activeTabId) || tabs[0];
  }, [tabs, activeTabId]);

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  // While the phone checkout bar is showing, the floating AI button moves above it (see index.css).
  const showMobileCheckoutBar = activeTab.items.length > 0 && !isCheckoutOpen;
  useEffect(() => {
    document.body.classList.toggle('mobile-action-bar', showMobileCheckoutBar);
    return () => document.body.classList.remove('mobile-action-bar');
  }, [showMobileCheckoutBar]);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [amountGiven, setAmountGiven] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const processingRef = useRef(false);

  const [printReceiptData, setPrintReceiptData] = useState(null);
  const [completedReceipt, setCompletedReceipt] = useState(null);
  const [autoPrintCountdown, setAutoPrintCountdown] = useState(null);
  const autoPrintTimerRef = useRef(null);
  const isPrintingRef = useRef(false);


  // ── Cash Payment Success State ─────────────────────────────────
  const [cashSuccessModalOpen, setCashSuccessModalOpen] = useState(false);
  const [cashSuccessData, setCashSuccessData] = useState(null);

  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState(false);
  const [custNameInput, setCustNameInput] = useState('');
  const [custPhoneInput, setCustPhoneInput] = useState('');

  // ── PayOS QR Payment State ─────────────────────────────────────
  const [payosModalOpen, setPayosModalOpen] = useState(false);
  const [payosData, setPayosData] = useState(null);
  const [payosStatus, setPayosStatus] = useState('WAITING'); // 'WAITING' | 'SUCCESS' | 'EXPIRED'
  const [payosCountdown, setPayosCountdown] = useState(900);
  const [copiedField, setCopiedField] = useState(null);
  const payosPollRef = useRef(null);
  const payosPollInFlightRef = useRef(false);
  const payosTimerRef = useRef(null);

  // ── MoMo E-Wallet Payment State ────────────────────────────────
  const [momoModalOpen, setMomoModalOpen] = useState(false);
  const [momoData, setMomoData] = useState(null);
  const [momoStatus, setMomoStatus] = useState('WAITING'); // 'WAITING' | 'SUCCESS' | 'EXPIRED'
  const [momoCountdown, setMomoCountdown] = useState(900);
  const [isMomoSimulating, setIsMomoSimulating] = useState(false);
  const momoPollRef = useRef(null);
  const momoPollInFlightRef = useRef(false);
  const momoTimerRef = useRef(null);

  // ── Scanner state ──────────────────────────────────────────────
  const EXPO_CLOUD_URL = 'exp://u.expo.dev/d110abc6-8b30-4959-8df7-7528b7134272/group/50a48cb3-82d1-47eb-b1d1-b2383b94d857';
  const isLocalWebHost =
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const EXPO_LOCAL_URL =
    typeof window !== 'undefined' && window.location && !isLocalWebHost
      ? `exp://${window.location.hostname}:8081`
      : 'exp://192.168.102.4:8081';
  const EXPO_STORAGE_KEY = isLocalWebHost ? 'stockpilot_expo_metro_url_local' : 'stockpilot_expo_metro_url_cloud';

  const [expoQrOpen, setExpoQrOpen] = useState(false);
  const [expoQrTab, setExpoQrTab] = useState('expo'); // 'expo' | 'pair'
  const [expoMetroUrl, setExpoMetroUrl] = useState(() => {
    try {
      const saved = localStorage.getItem(EXPO_STORAGE_KEY);
      if (
        saved &&
        !saved.includes('?channel-name=production') &&
        !saved.includes('5ab18b87-7aa2-45e1-a302-8f76bb00f56d') &&
        !saved.includes('dbc6ffad-fc29-4354-98cc-65ac1f04cf7f') &&
        !saved.includes('f2ae5d90-239f-45e3-8a72-0a1f8a2d9242') &&
        !saved.includes('e00500ee-9772-44d6-a7a4-c34e10b178e0') &&
        !saved.includes('8f45a61c-8413-47a4-bb6f-e6099e88ddca') &&
        !saved.includes('15009017-f185-4838-bb6a-afe6d427fd1a') &&
        !saved.includes('6e99e6e6-e918-4053-ae62-ef339f0293ba') &&
        !saved.includes('80620358-4eab-4a05-8581-9f89d4bea9aa') &&
        !saved.includes('a9d7552b-7d97-43ba-928f-7653ff45f36d') &&
        !saved.includes('8d04261a-3ed1-4970-a849-ceb11d92065a') &&
        !saved.includes('5decd7cf-d656-425c-ba40-c35e5631264c') &&
        !saved.includes('6079f94a-5e93-4cf9-b2a2-6cb0847bd082')
      ) {
        return saved;
      }
    } catch  {}
    return isLocalWebHost ? EXPO_LOCAL_URL : EXPO_CLOUD_URL;
  });

  useEffect(() => {
    if (isLocalWebHost) return;
    let cancelled = false;
    apiClient
      .get('/scanner/expo-url')
      .then((res) => {
        const latestUrl = res?.data?.data?.url;
        if (!cancelled && latestUrl) {
          setExpoMetroUrl(latestUrl);
          try {
            localStorage.setItem(EXPO_STORAGE_KEY, latestUrl);
          } catch  {}
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isLocalWebHost, expoQrOpen, EXPO_STORAGE_KEY]);
  const scannerStorageKey = user?.id ? `stockpilot_pos_scanner_code_${user.id}` : 'stockpilot_pos_scanner_code';
  const [showScannerCode, setShowScannerCode] = useState(false);
  const [scannerCode, setScannerCode] = useState(() => {
    try {
      return localStorage.getItem(scannerStorageKey) || null;
    } catch  {
      return null;
    }
  }); // 6-char pairing code
  const [scannerStatus, setScannerStatus] = useState('idle'); // idle | connecting | connected | error
  const [, setLastScan] = useState(null);           // { name, sku, price, scannedAt }
  const sseRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);

  // Add a scanned stock item directly into the active cart tab
  const addScannedItemToCart = useCallback((payload) => {
    // 1. Find matching product in POS products state or overrides
    const matchedProduct = products.find((p) =>
      p.id === payload.productId ||
      p.stockItems?.some((si) => si.id === payload.stockItemId || (payload.barcode && si.barcode === payload.barcode) || si.sku === payload.sku)
    );
    const applied = matchedProduct;

    const availableStock = applied ? getProductStock(applied) : null;
    const resolvedName = applied?.name || payload.productName || payload.name;

    if (availableStock !== null && availableStock <= 0) {
      toast({
        title: isEn ? 'Product out of stock' : 'Sản phẩm đã hết hàng',
        description: isEn
          ? `Product "${resolvedName}" is out of stock!`
          : `Sản phẩm "${resolvedName}" đã hết hàng trong kho!`,
        type: 'warning',
      });
      return;
    }

    // Priority for image:
    // 1. applied override/product imageUrl
    // 2. payload.imageUrl from backend
    // 3. getPosProductImage(applied || payload)
    const resolvedImageUrl = applied?.imageUrl 
      || payload.imageUrl 
      || (applied ? getPosProductImage(applied) : getPosProductImage(payload));

    const resolvedPrice = Number(applied?.stockItems?.[0]?.sellingPrice || applied?.sellingPrice || payload.sellingPrice || 0);
    const resolvedSku = payload.sku || applied?.code || `SP-${payload.stockItemId}`;
    const resolvedProductId = applied?.id || payload.productId || null;

    setTabs((prev) => prev.map((t) => {
      if (t.id !== activeTabId) return t;
      const existing = t.items.findIndex((it) => it.stockItemId === payload.stockItemId);
      if (existing >= 0) {
        if (availableStock !== null && t.items[existing].quantity >= availableStock) {
          toast({
            title: isEn ? 'Stock limit reached' : 'Không đủ tồn kho',
            description: isEn
              ? `Only ${availableStock} units available in stock.`
              : `Trong kho chỉ còn ${availableStock} sản phẩm "${resolvedName}".`,
            type: 'warning',
          });
          return t;
        }
        const updated = [...t.items];
        updated[existing] = {
          ...updated[existing],
          quantity: updated[existing].quantity + 1,
          subtotal: (updated[existing].quantity + 1) * updated[existing].price,
          imageUrl: updated[existing].imageUrl || resolvedImageUrl,
        };
        return { ...t, items: updated };
      }
      return {
        ...t,
        items: [
          ...t.items,
          {
            productId: resolvedProductId,
            stockItemId: payload.stockItemId,
            name: resolvedName,
            sku: resolvedSku,
            price: resolvedPrice,
            quantity: 1,
            subtotal: resolvedPrice,
            imageUrl: resolvedImageUrl,
          },
        ],
      };
    }));
  }, [activeTabId, products, isEn, toast]);

  const sseReaderRef = useRef(null);

  const closeSseStream = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    const reader = sseReaderRef.current;
    sseReaderRef.current = null;
    const ctrl = sseRef.current;
    sseRef.current = null;
    if (reader) {
      reader.cancel().catch(() => {});
      return;
    }
    if (ctrl && !ctrl.signal.aborted) {
      try { ctrl.abort(); } catch {}
    }
  }, []);

  const openSseStream = useCallback((code) => {
    if (!code) return;
    closeSseStream();

    const stored = localStorage.getItem('stockpilot-auth');
    let token = '';
    try { token = JSON.parse(stored)?.state?.token || ''; } catch  {}
    if (!token) {
      setScannerStatus('idle');
      return;
    }

    const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';
    const ctrl = new AbortController();
    sseRef.current = ctrl;
    setScannerStatus('connecting');

    fetch(`${API_URL}/scanner/sessions/${code}/events`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: ctrl.signal,
    }).then(async (res) => {
      if (!res.ok) {
        if (res.status === 404) {
          // Session doesn't exist anymore on server
          try { localStorage.removeItem(scannerStorageKey); } catch  {}
          setScannerCode(null);
          setScannerStatus('idle');
          return;
        }
        setScannerStatus('error');
        // Schedule auto-reconnect
        reconnectTimeoutRef.current = setTimeout(() => {
          const currentSaved = localStorage.getItem(scannerStorageKey);
          if (currentSaved) openSseStream(currentSaved);
        }, 5000);
        return;
      }

      setScannerStatus('connected');
      const reader = res.body.getReader();
      sseReaderRef.current = reader;
      const decoder = new TextDecoder();
      let buffer = '';

      try {
        while (sseRef.current === ctrl) {
          const { value, done } = await reader.read();
          if (done || sseRef.current !== ctrl) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const chunk of parts) {
            const eventLine = chunk.split('\n').find(l => l.startsWith('event:'));
            const dataLine = chunk.split('\n').find(l => l.startsWith('data:'));
            const eventName = eventLine?.slice(6).trim();
            const rawData = dataLine?.slice(5).trim();
            if (!rawData) continue;
            try {
              const payload = JSON.parse(rawData);
              if (eventName === 'scan') {
                addScannedItemToCart(payload);
                setLastScan(payload);
                toast({ title: `✓ ${isEn ? 'Scanned' : 'Quét'}: ${payload.name}`, description: `${payload.sku} — ${Number(payload.sellingPrice).toLocaleString('vi-VN')} đ`, type: 'success' });
              } else if (eventName === 'expired' || eventName === 'closed') {
                try { localStorage.removeItem(scannerStorageKey); } catch  {}
                setScannerStatus('idle');
                setScannerCode(null);
              }
            } catch  {}
          }
        }
      } finally {
        if (sseReaderRef.current === reader) sseReaderRef.current = null;
      }

      // If disconnected without error and session code still saved, reconnect
      const savedCode = localStorage.getItem(scannerStorageKey);
      if (savedCode && sseRef.current === ctrl && !ctrl.signal.aborted) {
        setScannerStatus('connecting');
        reconnectTimeoutRef.current = setTimeout(() => {
          openSseStream(savedCode);
        }, 3000);
      } else {
        setScannerStatus('idle');
      }
    }).catch((err) => {
      if (err?.name !== 'AbortError' && sseRef.current === ctrl) {
        setScannerStatus('error');
        const savedCode = localStorage.getItem(scannerStorageKey);
        if (savedCode) {
          reconnectTimeoutRef.current = setTimeout(() => {
            openSseStream(savedCode);
          }, 5000);
        }
      }
    });
  }, [addScannedItemToCart, closeSseStream, scannerStorageKey]);

  // Create a pairing session and open SSE stream
  const startScannerSession = async (showToast = false) => {
    setScannerStatus('connecting');
    try {
      const { data } = await apiClient.post('/scanner/sessions', { label: 'POS Web' });
      const code = data.data.code;
      setScannerCode(code);
      try { localStorage.setItem(scannerStorageKey, code); } catch  {}
      openSseStream(code);
      if (showToast) {
        toast({
          title: isEn ? `New code generated: ${code}` : `Đã tạo mã mới: ${code}`,
          type: 'success',
        });
      }
    } catch (err) {
      setScannerStatus('error');
      toast({ title: isEn ? 'Could not start the scanner session' : 'Không thể tạo phiên Scanner', description: err?.response?.data?.error?.message || err.message, type: 'error' });
    }
  };

  const regenerateScannerSession = async () => {
    closeSseStream();
    if (scannerCode) {
      try { await apiClient.delete(`/scanner/sessions/${scannerCode}`); } catch  {}
    }
    try { localStorage.removeItem(scannerStorageKey); } catch  {}
    setScannerCode(null);
    await startScannerSession(true);
  };

  const _stopScannerSession = async () => {
    closeSseStream();
    if (scannerCode) {
      try { await apiClient.delete(`/scanner/sessions/${scannerCode}`); } catch  {}
    }
    try { localStorage.removeItem(scannerStorageKey); } catch  {}
    setScannerCode(null);
    setScannerStatus('idle');
    setLastScan(null);
  };

  // Auto-restore / Auto-connect scanner session on mount or user change
  useEffect(() => {
    let isCancelled = false;
    const restoreSession = async () => {
      try {
        const storedCode = localStorage.getItem(scannerStorageKey);
        // Fetch active sessions from server for current user
        const res = await apiClient.get('/scanner/sessions');
        const sessions = res?.data?.data || [];
        if (isCancelled) return;

        if (sessions.length > 0) {
          const activeCode = sessions[0].code;
          setScannerCode(activeCode);
          try { localStorage.setItem(scannerStorageKey, activeCode); } catch  {}
          openSseStream(activeCode);
        } else if (storedCode) {
          setScannerCode(storedCode);
          openSseStream(storedCode);
        } else {
          await startScannerSession();
        }
      } catch (err) {
        console.warn('Không thể tự động khôi phục scanner session:', err);
      }
    };

    restoreSession();

    return () => {
      isCancelled = true;
      closeSseStream();
    };
  }, [closeSseStream, openSseStream]);

  const loadProducts = async ({ force = false } = {}) => {
    const cacheKey = getPosProductsCacheKey();
    if (posProductsCacheKey !== cacheKey) {
      posProductsCache = [];
      posProductsFetchedAt = 0;
      posProductsCacheKey = cacheKey;
      productsRef.current = [];
      setProducts([]);
    }
    const hasFreshCache = posProductsCache.length > 0 && (Date.now() - posProductsFetchedAt) < POS_PRODUCTS_CACHE_TTL_MS;
    if (!force && hasFreshCache) {
      productsRef.current = posProductsCache;
      setProducts(posProductsCache);
      setIsLoadingProducts(false);
      return posProductsCache;
    }
    if (posProductsRequest) {
      const cachedResult = await posProductsRequest;
      if (cachedResult?.length) {
        productsRef.current = cachedResult;
        setProducts(cachedResult);
      }
      setIsLoadingProducts(false);
      setIsRefreshingProducts(false);
      return cachedResult;
    }

    // Use ref instead of React state so listeners bound on mount never read a stale empty array.
    setIsLoadingProducts(productsRef.current.length === 0);
    setIsRefreshingProducts(true);
    posProductsRequest = (async () => {
    try {
      try { localStorage.removeItem('stockpilot_overrides'); } catch  {}
      const data = await apiGetPosProducts();
      const raw = Array.isArray(data) ? data : (data?.items || []);
      const mapped = raw.map((p) => {
        const defaultSi = p.stockItems?.[0] || {};
        const price = safeNum(defaultSi.sellingPrice ?? p.sellingPrice ?? p.salePrice);
        const stockQty = getProductStock(p);
        return {
          ...p,
          stock: stockQty,
          sellingPrice: price,
          stockItems: p.stockItems?.map((si) => ({
            ...si,
            sellingPrice: safeNum(si.sellingPrice ?? price),
          })) || [],
        };
      });
      // Sort products ascending from 1 onwards (SP1, SP2, SP3...)
      mapped.sort((a, b) => {
        const numA = parseInt(String(a.code || a.id).replace(/\D/g, ''), 10) || Number(a.id) || 0;
        const numB = parseInt(String(b.code || b.id).replace(/\D/g, ''), 10) || Number(b.id) || 0;
        return numA - numB;
      });
      posProductsCache = mapped;
      posProductsFetchedAt = Date.now();
      productsRef.current = mapped;
      setProducts(mapped);
      return mapped;
    } catch (err) {
      console.warn('Lỗi tải sản phẩm:', err?.message);
      if (productsRef.current.length === 0) setProducts([]);
      return productsRef.current;
    } finally {
      posProductsRequest = null;
      setIsLoadingProducts(false);
      setIsRefreshingProducts(false);
    }
    })();
    return posProductsRequest;
  };

  useEffect(() => {
    loadProducts({ force: true });

    const handleDomainChange = (event) => {
      if (event.detail?.domains?.includes('products')) {
        loadProducts({ force: true });
      }
    };
    window.addEventListener('stockpilot_domain_changed', handleDomainChange);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadProducts();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('stockpilot_domain_changed', handleDomainChange);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const categoriesList = useMemo(() => {
    const setCat = new Set();
    products.forEach((p) => { if (p.category?.name) setCat.add(p.category.name); });
    return Array.from(setCat);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      const matchCat = selectedCategory === 'ALL' || p.category?.name === selectedCategory;
      const q = searchProduct.trim().toLowerCase();
      const matchSearch = !q ||
        p.name.toLowerCase().includes(q) ||
        p.code?.toLowerCase().includes(q) ||
        p.stockItems?.some((si) => si.sku?.toLowerCase().includes(q) || si.barcode?.includes(q));
      return matchCat && matchSearch;
    });

    return list.sort((a, b) => {
      const numA = parseInt(String(a.code || a.id).replace(/\D/g, ''), 10) || Number(a.id) || 0;
      const numB = parseInt(String(b.code || b.id).replace(/\D/g, ''), 10) || Number(b.id) || 0;
      return numA - numB;
    });
  }, [products, selectedCategory, searchProduct]);

  // POS Pagination (18 items per page, 3 columns x 6 rows)
  const [posPage, setPosPage] = useState(1);
  const POS_ITEMS_PER_PAGE = 18;

  useEffect(() => {
    setPosPage(1);
  }, [selectedCategory, searchProduct]);

  const totalPosPages = Math.max(1, Math.ceil(filteredProducts.length / POS_ITEMS_PER_PAGE));
  const paginatedProducts = useMemo(() => {
    const start = (posPage - 1) * POS_ITEMS_PER_PAGE;
    return filteredProducts.slice(start, start + POS_ITEMS_PER_PAGE);
  }, [filteredProducts, posPage]);

  const addTab = () => {
    const nextId = (tabs[tabs.length - 1]?.id || 0) + 1;
    setTabs([...tabs, {
      id: nextId,
      name: `Hóa đơn ${nextId}`,
      items: [],
      customer: { name: 'Khách lẻ', phone: '' },
      note: '',
      discount: 0,
      saleMode: 'counter'
    }]);
    setActiveTabId(nextId);
  };

  const closeTab = (tabId, e) => {
    e.stopPropagation();
    if (tabs.length === 1) {
      setTabs([{ id: 1, name: 'Hóa đơn 1', items: [], customer: { name: 'Khách lẻ', phone: '' }, note: '', discount: 0, saleMode: 'counter' }]);
      return;
    }
    const filtered = tabs.filter((t) => t.id !== tabId);
    setTabs(filtered);
    if (activeTabId === tabId) setActiveTabId(filtered[0].id);
  };

  const updateActiveTab = (updates) => {
    setTabs((prev) => prev.map((t) => (t.id === activeTabId ? { ...t, ...updates } : t)));
  };

  const addItemToCart = (product) => {
    // Check available stock
    const availableStock = getProductStock(product);
    if (availableStock <= 0) {
      toast({
        title: isEn ? 'Product out of stock' : 'Sản phẩm đã hết hàng',
        description: isEn
          ? `Product "${product.name}" is out of stock, cannot add to checkout.`
          : `Sản phẩm "${product.name}" đã hết hàng, không thể thêm vào đơn thanh toán.`,
        type: 'warning',
      });
      return;
    }

    // Apply latest overrides at the moment of adding
    const defaultStockItem = product.stockItems?.[0] || {};
    const stockItemId = defaultStockItem.id;
    if (!stockItemId) {
      toast({ title: isEn ? 'Product error' : 'Sản phẩm lỗi', description: isEn ? 'This product has no stock item yet' : 'Sản phẩm chưa có mã kho', type: 'error' });
      return;
    }
    const currentItems = activeTab.items;
    const existingIndex = currentItems.findIndex((it) => it.stockItemId === stockItemId);
    const price = Number(defaultStockItem.sellingPrice ?? product.sellingPrice ?? product.salePrice ?? 0);
    const sku = defaultStockItem.sku || product.code || `SP-${product.id}`;
    const imgSrc = getPosProductImage(product);
    if (existingIndex >= 0) {
      const currentQty = currentItems[existingIndex].quantity;
      if (currentQty >= availableStock) {
        toast({
          title: isEn ? 'Stock limit reached' : 'Không đủ số lượng',
          description: isEn
            ? `Only ${availableStock} units available in stock.`
            : `Trong kho chỉ còn ${availableStock} sản phẩm "${product.name}".`,
          type: 'warning',
        });
        return;
      }
      const updated = [...currentItems];
      updated[existingIndex].quantity += 1;
      updated[existingIndex].subtotal = updated[existingIndex].quantity * price;
      updateActiveTab({ items: updated });
    } else {
      updateActiveTab({
        items: [
          ...currentItems,
          { productId: product.id, stockItemId, name: product.name, sku, price, quantity: 1, subtotal: price, imageUrl: imgSrc }
        ]
      });
    }
  };

  const updateItemQuantity = (stockItemId, newQty) => {
    const qty = Math.max(1, parseInt(newQty, 10) || 1);
    const matchedProduct = products.find(
      (p) => p.stockItems?.some((si) => si.id === stockItemId) || p.id === activeTab.items.find((it) => it.stockItemId === stockItemId)?.productId
    );
    const availableStock = matchedProduct ? getProductStock(matchedProduct) : Infinity;

    if (availableStock <= 0) {
      toast({
        title: isEn ? 'Out of stock' : 'Hết hàng',
        description: isEn ? 'This product is out of stock.' : 'Sản phẩm này hiện đã hết hàng trong kho.',
        type: 'warning',
      });
      return;
    }

    if (qty > availableStock) {
      toast({
        title: isEn ? 'Stock limit reached' : 'Vượt quá tồn kho',
        description: isEn
          ? `Only ${availableStock} items available in stock.`
          : `Số lượng vượt quá tồn kho khả dụng (${availableStock}).`,
        type: 'warning',
      });
      updateActiveTab({
        items: activeTab.items.map((it) =>
          it.stockItemId === stockItemId ? { ...it, quantity: availableStock, subtotal: availableStock * it.price } : it
        ),
      });
      return;
    }

    updateActiveTab({ items: activeTab.items.map((it) => it.stockItemId === stockItemId ? { ...it, quantity: qty, subtotal: qty * it.price } : it) });
  };

  const handleOpenCheckout = useCallback(() => {
    if (activeTab.items.length === 0) return;
    const invalidItem = activeTab.items.find((it) => {
      const matched = products.find(
        (p) => p.stockItems?.some((si) => si.id === it.stockItemId) || p.id === it.productId
      );
      if (!matched) return false;
      const st = getProductStock(matched);
      return st <= 0 || it.quantity > st;
    });

    if (invalidItem) {
      const matched = products.find(
        (p) => p.stockItems?.some((si) => si.id === invalidItem.stockItemId) || p.id === invalidItem.productId
      );
      const st = matched ? getProductStock(matched) : 0;
      toast({
        title: isEn ? 'Cannot checkout' : 'Không thể thanh toán',
        description: st <= 0
          ? (isEn ? `Product "${invalidItem.name}" is out of stock. Please remove it from cart.` : `Sản phẩm "${invalidItem.name}" đã hết hàng. Vui lòng xóa khỏi giỏ để thanh toán.`)
          : (isEn ? `Product "${invalidItem.name}" exceeds available stock (${st}).` : `Sản phẩm "${invalidItem.name}" vượt quá số lượng trong kho (còn ${st}).`),
        type: 'error',
      });
      return;
    }
    setIsCheckoutOpen(true);
  }, [activeTab.items, products, isEn, toast]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'F3') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        handleOpenCheckout();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleOpenCheckout]);

  const updateItemPrice = (stockItemId, newPrice) => {
    const price = Math.max(0, parseFloat(newPrice) || 0);
    updateActiveTab({
      items: activeTab.items.map((it) =>
        it.stockItemId === stockItemId ? { ...it, price, subtotal: it.quantity * price } : it
      ),
    });
  };

  const removeItem = (stockItemId) => {
    updateActiveTab({ items: activeTab.items.filter((it) => it.stockItemId !== stockItemId) });
  };

  const totalItemCount = useMemo(() => activeTab.items.reduce((s, it) => s + it.quantity, 0), [activeTab.items]);
  const subtotalAmount = useMemo(() => activeTab.items.reduce((s, it) => s + it.subtotal, 0), [activeTab.items]);
  const discountAmount = Number(activeTab.discount || 0);
  const totalPayable = Math.max(0, subtotalAmount - discountAmount);

  const hasCustomPrices = useMemo(() => activeTab.items.some((item) => {
    const product = products.find((p) =>
      p.stockItems?.some((si) => si.id === item.stockItemId) || p.id === item.productId
    );
    const stockItem = product?.stockItems?.find((si) => si.id === item.stockItemId);
    const catalogPrice = safeNum(stockItem?.sellingPrice ?? product?.sellingPrice ?? product?.salePrice);
    return catalogPrice > 0 && safeNum(item.price) !== catalogPrice;
  }), [activeTab.items, products]);

  useEffect(() => {
    if (isCheckoutOpen) setAmountGiven(String(totalPayable));
  }, [isCheckoutOpen, totalPayable]);

  const customerPayNum = Number(amountGiven || 0);
  const changeDue = customerPayNum - totalPayable;

  const stopPayosPolling = useCallback(() => {
    if (payosPollRef.current) {
      clearInterval(payosPollRef.current);
      payosPollRef.current = null;
    }
    if (payosTimerRef.current) {
      clearInterval(payosTimerRef.current);
      payosTimerRef.current = null;
    }
    payosPollInFlightRef.current = false;
  }, []);

  const stopMomoPolling = useCallback(() => {
    if (momoPollRef.current) {
      clearInterval(momoPollRef.current);
      momoPollRef.current = null;
    }
    if (momoTimerRef.current) {
      clearInterval(momoTimerRef.current);
      momoTimerRef.current = null;
    }
    momoPollInFlightRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      stopPayosPolling();
      stopMomoPolling();
      if (autoPrintTimerRef.current) {
        clearInterval(autoPrintTimerRef.current);
        autoPrintTimerRef.current = null;
      }
    };
  }, [stopPayosPolling, stopMomoPolling]);

  const broadcastOrderChange = () => {
    if (typeof window === 'undefined') return;
    emitDomainChange(['orders', 'inventory', 'products', 'alerts', 'pricing', 'dashboard']);
  };



  const handlePrintReceipt = (receipt = completedReceipt) => {
    const dataToPrint = receipt || completedReceipt;
    if (!dataToPrint) return;

    // Khóa debounce ngăn chặn việc bấm đúp hoặc gọi lệnh in 2 lần liên tục
    if (isPrintingRef.current) return;
    isPrintingRef.current = true;
    setTimeout(() => {
      isPrintingRef.current = false;
    }, 2000);

    // Hủy bỏ đồng hồ đếm ngược tự in nếu người dùng đã bấm in thủ công
    if (autoPrintTimerRef.current) {
      clearInterval(autoPrintTimerRef.current);
      autoPrintTimerRef.current = null;
    }
    setAutoPrintCountdown(null);

    setCompletedReceipt(dataToPrint);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const startAutoPrintCountdown = (receipt) => {
    if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
    setAutoPrintCountdown(3);
    let left = 3;
    autoPrintTimerRef.current = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(autoPrintTimerRef.current);
        autoPrintTimerRef.current = null;
        setAutoPrintCountdown(null);
        handlePrintReceipt(receipt);
      } else {
        setAutoPrintCountdown(left);
      }
    }, 1000);
  };

  const handleCopyText = (field, text) => {
    navigator.clipboard.writeText(String(text));
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const _handleSimulateMomoPaid = async () => {
    if (!momoData?.momoOrderId || isMomoSimulating) return;
    setIsMomoSimulating(true);
    try {
      await apiConfirmMomoSuccess(momoData.momoOrderId);
      toast({
        title: 'Mô phỏng MoMo thành công',
        description: 'Đã gửi xác nhận MoMo thành công! Đang hoàn tất đơn hàng...',
        type: 'success',
      });
      const checkRes = await apiCheckMomoStatus(momoData.momoOrderId);
      if (checkRes?.isPaid) {
        stopMomoPolling();
        setMomoStatus('SUCCESS');

        const receipt = {
          orderNumber: momoData?.orderNumber || `HD-${momoData.momoOrderId}`,
          createdAt: new Date().toLocaleString('vi-VN'),
          customerName: activeTab.customer.name || 'Khách lẻ',
          customerPhone: activeTab.customer.phone || '',
          cashier: user?.fullName || user?.email || 'Thu ngân',
          storeName: user?.store?.name || 'StockPilot Store',
          storeAddress: user?.store?.address || 'Chi nhánh trung tâm',
          storePhone: user?.store?.phone || '',
          items: [...activeTab.items],
          subtotal: subtotalAmount,
          discount: discountAmount,
          total: totalPayable,
          amountGiven: totalPayable,
          changeDue: 0,
          totalInWords: docSoThanhChu(totalPayable),
          paymentMethod: 'Ví điện tử MoMo',
        };

        setCompletedReceipt(receipt);
        updateActiveTab({ items: [], note: '', discount: 0, customer: { name: 'Khách lẻ', phone: '' } });
        toast({
          title: 'Thanh toán MoMo thành công!',
          description: `Đơn hàng #${receipt.orderNumber} đã ghi nhận và hoàn tất.`,
          type: 'success',
        });


      }
    } catch (err) {
      toast({
        title: 'Lỗi mô phỏng MoMo',
        description: err?.response?.data?.error?.message || err?.message || 'Không thể mô phỏng.',
        type: 'error',
      });
    } finally {
      setIsMomoSimulating(false);
    }
  };

  const handleCompleteSale = async (shouldPrint = false) => {
    if (processingRef.current || isProcessing) return;
    if (activeTab.items.length === 0) {
      toast({ title: isEn ? 'Cart is empty' : 'Giỏ hàng trống', description: isEn ? 'Add at least one item' : 'Vui lòng chọn ít nhất 1 mặt hàng', type: 'error' });
      return;
    }

    if (paymentMethod !== 'CASH' && hasCustomPrices) {
      toast({
        title: isEn ? 'Custom prices require cash payment' : 'Giá chỉnh riêng chỉ áp dụng cho tiền mặt',
        description: isEn
          ? 'PayOS and MoMo use the product price configured in the system. Reset the custom price before using QR payment.'
          : 'PayOS và MoMo sử dụng giá niêm yết trên hệ thống. Vui lòng khôi phục giá sản phẩm trước khi thanh toán QR.',
        type: 'warning',
      });
      return;
    }

    // ── XỬ LÝ THANH TOÁN VÍ ĐIỆN TỬ MOMO TỰ ĐỘNG NHẬN DIỆN ──
    if (paymentMethod === 'MOMO') {
      processingRef.current = true;
      setIsProcessing(true);
      try {
        const payload = {
          customerName: activeTab.customer.name || 'Khách lẻ',
          customerPhone: activeTab.customer.phone || undefined,
          discountAmount,
          taxAmount: 0,
          note: activeTab.note || undefined,
          totalAmount: totalPayable,
          items: activeTab.items.map((it) => ({
            stockItemId: it.stockItemId,
            quantity: it.quantity,
          })),
        };

        const res = await apiCreateMomoPayment(payload);
        setIsCheckoutOpen(false);
        setMomoData(res);
        setMomoStatus('WAITING');
        setMomoCountdown(900);
        setMomoModalOpen(true);

        stopMomoPolling();

        // 1. Đồng hồ đếm ngược 15 phút
        momoTimerRef.current = setInterval(() => {
          setMomoCountdown((prev) => {
            if (prev <= 1) {
              stopMomoPolling();
              setMomoStatus('EXPIRED');
              return 0;
            }
            return prev - 1;
          });
        }, 1000);

        // 2. Polling kiểm tra trạng thái thanh toán từ MoMo mỗi 2.5 giây.
        // Không gọi khi tab ẩn và không để request chồng lên nhau.
        momoPollRef.current = setInterval(async () => {
          if (document.visibilityState !== 'visible' || momoPollInFlightRef.current) return;
          momoPollInFlightRef.current = true;
          try {
            const checkRes = await apiCheckMomoStatus(res.momoOrderId);
            if (checkRes?.isPaid) {
              stopMomoPolling();
              setMomoStatus('SUCCESS');
              broadcastOrderChange();

              const receipt = {
                orderNumber: res?.orderNumber || `HD-${res.momoOrderId}`,
                createdAt: new Date().toLocaleString('vi-VN'),
                customerName: activeTab.customer.name || 'Khách lẻ',
                customerPhone: activeTab.customer.phone || '',
                cashier: user?.fullName || user?.email || 'Thu ngân',
                storeName: user?.store?.name || 'StockPilot Store',
                storeAddress: user?.store?.address || 'Chi nhánh trung tâm',
                storePhone: user?.store?.phone || '',
                items: [...activeTab.items],
                subtotal: subtotalAmount,
                discount: discountAmount,
                total: totalPayable,
                amountGiven: totalPayable,
                changeDue: 0,
                totalInWords: docSoThanhChu(totalPayable),
                paymentMethod: 'Ví điện tử MoMo',
              };

              setCompletedReceipt(receipt);
              updateActiveTab({ items: [], note: '', discount: 0, customer: { name: 'Khách lẻ', phone: '' } });
              toast({
                title: 'Thanh toán MoMo thành công!',
                description: `Đơn hàng #${receipt.orderNumber} đã ghi nhận và hoàn tất.`,
                type: 'success',
              });



              if (shouldPrint) {
                startAutoPrintCountdown(receipt);
              }
            }
          } catch (pollErr) {
            console.warn('Lỗi kiểm tra MoMo:', pollErr);
          } finally {
            momoPollInFlightRef.current = false;
          }
        }, 2500);
      } catch (err) {
        toast({
          title: 'Chưa thể tạo mã QR MoMo',
          description: err?.response?.data?.error?.message || err?.message || 'MoMo chưa được cấu hình trên máy chủ. Vui lòng liên hệ quản trị hệ thống.',
          type: 'error',
        });
      } finally {
        processingRef.current = false;
        setIsProcessing(false);
      }
      return;
    }

    // ── XỬ LÝ THANH TOÁN CHUYỂN KHOẢN / PAYOS NHẬN DIỆN TỰ ĐỘNG ──
    if (paymentMethod === 'PAYOS' || paymentMethod === 'BANK_TRANSFER') {
      processingRef.current = true;
      setIsProcessing(true);
      try {
        const payload = {
          customerName: activeTab.customer.name || 'Khách lẻ',
          customerPhone: activeTab.customer.phone || undefined,
          discountAmount,
          taxAmount: 0,
          note: activeTab.note || undefined,
          totalAmount: totalPayable,
          items: activeTab.items.map((it) => ({
            stockItemId: it.stockItemId,
            quantity: it.quantity,
          })),
        };

        const res = await apiCreatePayosLink(payload);
        setIsCheckoutOpen(false);
        setPayosData(res);
        setPayosStatus('WAITING');
        setPayosCountdown(900);
        setPayosModalOpen(true);

        stopPayosPolling();

        // 1. Đồng hồ đếm ngược 15 phút
        payosTimerRef.current = setInterval(() => {
          setPayosCountdown((prev) => {
            if (prev <= 1) {
              stopPayosPolling();
              setPayosStatus('EXPIRED');
              return 0;
            }
            return prev - 1;
          });
        }, 1000);

        // 2. Tự động kiểm tra trạng thái chuyển khoản từ PayOS mỗi 2.5 giây.
        // Không gọi khi tab ẩn và không để request chồng lên nhau.
        payosPollRef.current = setInterval(async () => {
          if (document.visibilityState !== 'visible' || payosPollInFlightRef.current) return;
          payosPollInFlightRef.current = true;
          try {
            const checkRes = await apiCheckPayosStatus(res.orderCode);
            if (checkRes?.isPaid) {
              stopPayosPolling();
              setPayosStatus('SUCCESS');
              broadcastOrderChange();

              const receipt = {
                orderNumber: res?.orderNumber || `HD-${res.orderCode}`,
                createdAt: new Date().toLocaleString('vi-VN'),
                customerName: activeTab.customer.name || 'Khách lẻ',
                customerPhone: activeTab.customer.phone || '',
                cashier: user?.fullName || user?.email || 'Thu ngân',
                storeName: user?.store?.name || 'StockPilot Store',
                storeAddress: user?.store?.address || 'Chi nhánh trung tâm',
                storePhone: user?.store?.phone || '',
                items: [...activeTab.items],
                subtotal: subtotalAmount,
                discount: discountAmount,
                total: totalPayable,
                amountGiven: totalPayable,
                changeDue: 0,
                totalInWords: docSoThanhChu(totalPayable),
                paymentMethod: 'VietQR PayOS',
              };

              setCompletedReceipt(receipt);
              updateActiveTab({ items: [], note: '', discount: 0, customer: { name: 'Khách lẻ', phone: '' } });
              toast({
                title: isEn ? 'PayOS payment successful!' : 'Thanh toán PayOS thành công!',
                description: isEn ? `Order #${receipt.orderNumber} has been recorded and completed.` : `Đơn hàng #${receipt.orderNumber} đã ghi nhận và hoàn tất.`,
                type: 'success',
              });



              if (shouldPrint) {
                startAutoPrintCountdown(receipt);
              }
            }
          } catch (pollErr) {
            console.warn('Lỗi kiểm tra PayOS:', pollErr);
          } finally {
            payosPollInFlightRef.current = false;
          }
        }, 2500);
      } catch (err) {
        // The server refuses with 400 when the store's PayOS account is missing, switched off or must be
        // re-entered: explain what to do (owner: open Settings; staff: ask the owner) instead of a raw error.
        const serverMsg = String(err?.response?.data?.error?.message || '');
        const payosNotReady = err?.response?.status === 400 && /payos/i.test(serverMsg) && /(cấu hình|kích hoạt|nhập lại|configur)/i.test(serverMsg);
        if (payosNotReady) {
          setIsCheckoutOpen(false);
          if (canEditPrice) {
            const latest = await payos.refresh();
            setPayosSetupDialog({ reason: latest?.reason || 'not_configured' });
          } else {
            setStaffPayosUnavailable(true);
            setPayosSetupDialog({ reason: 'not_configured' });
          }
          return;
        }
        toast({
          title: isEn ? 'Could not create VietQR PayOS code' : 'Chưa thể tạo mã VietQR PayOS',
          description: err?.response?.data?.error?.message || err?.message || (isEn ? 'PayOS is not configured for this store. Connect it in Settings.' : 'Cửa hàng chưa cấu hình PayOS. Hãy vào Cài đặt để kết nối.'),
          type: 'error',
        });
      } finally {
        processingRef.current = false;
        setIsProcessing(false);
      }
      return;
    }


    // ── XỬ LÝ THANH TOÁN TIỀN MẶT (CASH) ──
    if (customerPayNum < totalPayable && paymentMethod === 'CASH') {
      toast({
        title: isEn ? 'Insufficient payment' : 'Chưa đủ tiền',
        description: isEn ? 'Amount tendered is less than total payable' : 'Tiền khách đưa nhỏ hơn tổng cần thanh toán',
        type: 'error'
      });
      return;
    }

    processingRef.current = true;
    setIsProcessing(true);
    try {
      const payload = {
        customerName: activeTab.customer.name || 'Khách lẻ',
        customerPhone: activeTab.customer.phone || undefined,
        discountAmount: Number(discountAmount) || 0,
        taxAmount: 0,
        note: activeTab.note || undefined,
        paymentMethod: 'CASH',
        items: activeTab.items.map((it) => ({
          stockItemId: Number(it.stockItemId),
          quantity: Number(it.quantity) || 1,
          // Staff sell at the catalog price the server holds (a cached price may be stale mid-shift).
          ...(canEditPrice ? { price: Number(it.price) || 0 } : {}),
        })),
      };
      const res = await apiCreatePosSale(payload);
      broadcastOrderChange();
      toast({ title: isEn ? 'Payment successful!' : 'Thanh toán thành công!', message: isEn ? `Order #${res?.order?.orderNumber || 'POS'} recorded.` : `Đơn #${res?.order?.orderNumber || 'POS'} đã ghi nhận.`, description: isEn ? `Order #${res?.order?.orderNumber || 'POS'} recorded.` : `Đơn #${res?.order?.orderNumber || 'POS'} đã ghi nhận.`, type: 'success' });

      // The receipt shows what the server actually recorded: a price changed mid-shift may differ
      // from the cached cart, and the customer must pay the recorded total.
      const r = res?.receipt;
      const recordedTotal = r ? Number(r.total) : totalPayable;
      const recordedItems = r?.items?.length
        ? r.items.map((i) => ({
            ...activeTab.items.find((it) => Number(it.stockItemId) === Number(i.stockItemId)),
            stockItemId: i.stockItemId,
            name: i.name,
            sku: i.sku,
            quantity: i.quantity,
            price: Number(i.unitPrice),
            subtotal: Number(i.subtotal),
          }))
        : [...activeTab.items];
      const recordedChange = customerPayNum - recordedTotal;
      if (recordedTotal !== totalPayable) {
        toast({
          type: 'warning',
          title: isEn ? 'Price changed during the sale' : 'Giá đã thay đổi',
          message: isEn
            ? `Recorded total is ${recordedTotal.toLocaleString('vi-VN')} đ (cart showed ${Number(totalPayable).toLocaleString('vi-VN')} đ).`
            : `Tổng ghi nhận là ${recordedTotal.toLocaleString('vi-VN')} đ (giỏ hiển thị ${Number(totalPayable).toLocaleString('vi-VN')} đ). ${recordedChange < 0 ? `Cần thu thêm ${Math.abs(recordedChange).toLocaleString('vi-VN')} đ.` : ''}`,
        });
      }

      const receipt = {
        orderNumber: res?.order?.orderNumber || `HD-${Date.now().toString().slice(-6)}`,
        createdAt: new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
        customerName: activeTab.customer.name || 'Khách lẻ',
        customerPhone: activeTab.customer.phone || '',
        cashier: user?.fullName || user?.email || 'Thu ngân',
        storeName: user?.store?.name || 'StockPilot Store',
        storeAddress: user?.store?.address || 'Chi nhánh trung tâm',
        storePhone: user?.store?.phone || '',
        items: recordedItems,
        subtotal: r ? Number(r.subtotal) : subtotalAmount,
        discount: r ? Number(r.discount) : discountAmount,
        total: recordedTotal,
        amountGiven: customerPayNum,
        changeDue: Math.max(0, recordedChange),
        totalInWords: docSoThanhChu(recordedTotal),
        paymentMethod: 'Tiền mặt',
      };

      setCompletedReceipt(receipt);
      updateActiveTab({ items: [], note: '', discount: 0, customer: { name: 'Khách lẻ', phone: '' } });
      setIsCheckoutOpen(false);

      setCashSuccessData({
        orderNumber: receipt.orderNumber,
        total: recordedTotal,
        amountGiven: customerPayNum,
        changeDue: Math.max(0, recordedChange),
        customerName: receipt.customerName,
      });
      setCashSuccessModalOpen(true);


      if (shouldPrint) {
        startAutoPrintCountdown(receipt);
      }
    } catch (err) {
      console.error('[POS Checkout Error]', err);
      const errDetail = err?.response?.data?.error?.details?.[0];
      const errMsg = (errDetail ? `${errDetail.field}: ${errDetail.message}` : '')
        || err?.response?.data?.error?.message
        || err?.response?.data?.message
        || err?.message
        || (isEn ? 'Could not create the order.' : 'Lỗi khi tạo đơn.');
      toast({ title: isEn ? 'Payment failed' : 'Thanh toán thất bại', message: errMsg, description: errMsg, type: 'error' });
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
    }
  };


  return (
    <div className={`w-full min-w-0 max-w-full flex flex-col lg:flex-row gap-3 min-h-0 h-auto lg:h-full xl:max-w-[1760px] mx-auto overflow-x-hidden lg:overflow-hidden box-border ${activeTab.items.length > 0 ? 'has-mobile-action-bar' : ''}`}>

      {/* ─── LEFT COLUMN: CART (60%) ─── */}
      <div
        className="flex-1 flex flex-col overflow-hidden min-w-0 rounded-2xl border border-white/80"
        style={{ background: '#fff', boxShadow: '0 2px 12px rgb(0 0 0 / 0.06), 0 0 0 1px rgb(0 0 0 / 0.04)' }}
      >
        {/* Tabs Header */}
        <div
          className="flex items-center justify-between border-b px-2.5 sm:px-3 pt-2 gap-2 min-w-0"
          style={{ background: 'linear-gradient(180deg, #f8fafd 0%, #f1f5fb 100%)', borderColor: 'hsl(214 25% 89%)' }}
        >
          <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto scrollbar-none pb-px">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              const count = tab.items.reduce((s, i) => s + i.quantity, 0);
              return (
                <div
                  key={tab.id}
                  onClick={() => setActiveTabId(tab.id)}
                  className={`shrink-0 flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold rounded-t-lg border-t border-x cursor-pointer transition-all select-none ${
                    isActive
                      ? 'bg-white text-blue-600 border-blue-200/60 border-b-white shadow-sm -mb-px'
                      : 'text-slate-500 border-transparent hover:text-slate-700 hover:bg-white/60'
                  }`}
                  style={isActive ? { borderBottomColor: '#fff' } : {}}
                >
                  <Receipt className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">
                    {tab.name.startsWith('Hóa đơn') ? (
                      <>
                        <span className="sm:hidden">HĐ {tab.id}</span>
                        <span className="hidden sm:inline">{t('orderTab', 'Hóa đơn')} {tab.id}</span>
                      </>
                    ) : tab.name}
                  </span>
                  {count > 0 && (
                    <span className="w-4 h-4 rounded-full bg-blue-500 text-white text-[9px] flex items-center justify-center font-bold shrink-0">
                      {count}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => closeTab(tab.id, e)}
                    aria-label={isEn ? `Close ${tab.name}` : `Đóng ${tab.name}`}
                    className="p-0.5 rounded hover:bg-red-50 text-slate-400 hover:text-red-500 ml-0.5 shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={addTab}
              className="shrink-0 mb-0.5 min-w-9 min-h-9 p-1.5 rounded-lg border border-dashed border-slate-300 text-slate-400 hover:text-blue-600 hover:border-blue-400 hover:bg-blue-50 text-xs flex items-center justify-center gap-1 transition-all cursor-pointer"
              aria-label={t('newOrder', 'Thêm hóa đơn mới')}
              title={t('newOrder', 'Thêm hóa đơn mới')}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 pb-2 shrink-0">
            <span className="text-[11px] text-slate-400 hidden sm:inline font-medium">
              {t('hotkeyHint', 'F3 Tìm hàng · F9 Thanh toán')}
            </span>


            {/* Generate new pairing code button */}
            <button
              type="button"
              onClick={() => {
                setShowScannerCode(true);
                regenerateScannerSession();
              }}
              title={isEn ? 'Click to generate a new pairing code' : 'Bấm để tạo mã mới'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                scannerStatus === 'connected'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                  : scannerStatus === 'connecting'
                  ? 'bg-amber-50 text-amber-700 border-amber-300 animate-pulse'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200'
              }`}
            >
              {scannerStatus === 'connected' ? <Wifi className="w-3.5 h-3.5" /> : scannerStatus === 'connecting' ? <Wifi className="w-3.5 h-3.5" /> : <Scan className="w-3.5 h-3.5" />}
              <span className={`hidden sm:inline ${showScannerCode && scannerCode ? 'font-mono tracking-wider' : ''}`}>
                {showScannerCode && scannerCode ? scannerCode : (isEn ? 'Generate Code' : 'Tạo mã')}
              </span>
            </button>

            {/* Connect Expo App (Open in Expo Go QR) button */}
            <button
              type="button"
              onClick={() => {
                setExpoQrTab('expo');
                setExpoQrOpen(true);
                if (!scannerCode) {
                  startScannerSession();
                }
              }}
              title={isEn ? 'Open & pair StockPilot App via QR Code' : 'Mở & ghép nối App qua mã QR'}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isEn ? 'Connect App' : 'Kết nối App'}</span>
            </button>
          </div>
        </div>

        {/* Cart Table Header (Desktop/Tablet) */}
        <div
          className="hidden sm:grid pos-cart-grid"
          style={{
            borderBottom: '1px solid hsl(214 25% 89%)',
            background: 'hsl(214 30% 96%)',
            color: 'hsl(215 16% 55%)',
            fontSize: 11,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
          }}
        >
          <div style={{ textAlign: 'center' }}>{t('stt', 'STT')}</div>
          <div style={{ textAlign: 'center' }}>{t('delete', 'Xóa')}</div>
          <div style={{ whiteSpace: 'nowrap' }}>{t('itemName', 'Tên hàng hóa')}</div>
          <div style={{ textAlign: 'center' }}>{t('quantity', 'Số lượng')}</div>
          <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{t('unitPrice', 'Đơn giá')}</div>
          <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{t('subtotal', 'Thành tiền')}</div>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto divide-y" style={{ divideColor: 'hsl(214 25% 93%)' }}>
          {activeTab.items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
                style={{ background: 'linear-gradient(135deg, hsl(213 100% 94%) 0%, hsl(221 100% 92%) 100%)' }}
              >
                <ShoppingBag className="w-8 h-8 text-blue-400" />
              </div>
              <h3 className="font-bold text-sm text-slate-700 mb-1">{t('emptyCartTitle', 'Hóa đơn chưa có hàng hóa')}</h3>
              <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                {t('emptyCartDesc', 'Chọn sản phẩm từ danh mục bên phải hoặc tìm kiếm theo tên / mã barcode để thêm vào hóa đơn.')}
              </p>
            </div>
          ) : (
            activeTab.items.map((item, idx) => {
              const matchedProduct = products.find((p) => p.stockItems?.some((si) => si.id === item.stockItemId) || p.id === item.productId);
              const curStock = matchedProduct ? getProductStock(matchedProduct) : null;
              const imgUrl = getPosProductImage(item);

              return (
              <React.Fragment key={item.stockItemId}>
                {/* Mobile Card Layout (< 640px): prevents column overlap on phones */}
                <div className="sm:hidden px-3 py-2.5 space-y-2.5 bg-white">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1 inline-flex shrink-0 items-center justify-center w-6 h-6 rounded-md bg-slate-100 text-slate-600 font-bold text-xs">
                      {idx + 1}
                    </span>
                    <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center overflow-hidden">
                      <img
                        src={imgUrl}
                        alt={item.name}
                        className="w-full h-full object-cover"
                        onError={handleProductImageError}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-slate-900 text-sm leading-snug line-clamp-2">{item.name}</p>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className="text-[11px] text-slate-500 font-mono font-semibold bg-slate-100 px-1.5 py-0.5 rounded">
                          {item.sku}
                        </span>
                        {curStock !== null && curStock <= 0 && (
                          <span className="text-[11px] text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded font-bold">
                            {isEn ? 'Out of stock' : 'Đã hết hàng'}
                          </span>
                        )}
                        {curStock !== null && curStock > 0 && item.quantity > curStock && (
                          <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-bold">
                            {isEn ? `Max: ${curStock}` : `Tối đa: ${curStock}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => removeItem(item.stockItemId)}
                      aria-label={isEn ? `Remove ${item.name}` : `Xóa ${item.name}`}
                      className="w-8 h-8 shrink-0 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-500 hover:border-red-200 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pl-8">
                    {/* Quantity */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => updateItemQuantity(item.stockItemId, item.quantity - 1)}
                        aria-label={isEn ? `Decrease ${item.name}` : `Giảm số lượng ${item.name}`}
                        className="w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-600 flex items-center justify-center active:bg-blue-50"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        aria-label={isEn ? `Quantity of ${item.name}` : `Số lượng ${item.name}`}
                        onChange={(e) => updateItemQuantity(item.stockItemId, e.target.value)}
                        className="pos-qty-input w-10 h-7 text-center font-bold text-sm border border-slate-200 rounded-lg bg-white text-slate-800 outline-none"
                      />
                      <button
                        onClick={() => updateItemQuantity(item.stockItemId, item.quantity + 1)}
                        aria-label={isEn ? `Increase ${item.name}` : `Tăng số lượng ${item.name}`}
                        className="w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-600 flex items-center justify-center active:bg-blue-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Unit Price */}
                    <div className="w-24 shrink-0">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={safeNum(item.price).toLocaleString('vi-VN')}
                        readOnly={!canEditPrice}
                        onChange={(e) => canEditPrice && updateItemPrice(item.stockItemId, e.target.value.replace(/\D/g, ''))}
                        aria-label={isEn ? `Unit price of ${item.name}` : `Đơn giá ${item.name}`}
                        className="w-full h-7 text-right text-slate-700 font-semibold text-xs px-2 border border-slate-200 rounded-lg bg-white outline-none"
                      />
                    </div>

                    {/* Subtotal */}
                    <div className="text-right font-bold text-base text-blue-600 whitespace-nowrap tabular-nums">
                      {formatVND(item.subtotal)}
                    </div>
                  </div>
                </div>

                {/* Desktop / Tablet Grid Layout (>= 640px) */}
                <div
                  className="hidden sm:grid pos-cart-grid"
                  style={{
                    alignItems: 'center',
                    borderBottom: '1px solid hsl(214 25% 91%)',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'hsl(213 100% 98%)'}
                  onMouseLeave={e => e.currentTarget.style.background = ''}
                >
                {/* STT */}
                <div style={{ textAlign: 'center' }}>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    width: 26, height: 26, borderRadius: 8,
                    background: 'hsl(214 30% 94%)', color: 'hsl(215 20% 50%)',
                    fontWeight: 700, fontSize: 12
                  }}>{idx + 1}</span>
                </div>

                {/* Delete */}
                <div style={{ textAlign: 'center' }}>
                  <button
                    onClick={() => removeItem(item.stockItemId)}
                    aria-label={isEn ? `Remove ${item.name}` : `Xóa ${item.name}`}
                    title={isEn ? 'Remove item' : 'Xóa sản phẩm'}
                    style={{ width: 30, height: 30, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid hsl(214 25% 89%)', background: 'white', color: '#94a3b8', cursor: 'pointer', transition: 'all 0.15s', margin: '0 auto' }}
                    onMouseEnter={e => { e.currentTarget.style.background = '#fef2f2'; e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.borderColor = '#fca5a5'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'white'; e.currentTarget.style.color = '#94a3b8'; e.currentTarget.style.borderColor = 'hsl(214 25% 89%)'; }}
                  >
                    <Trash2 style={{ width: 14, height: 14 }} />
                  </button>
                </div>

                {/* Image + Name + SKU */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div aria-label={isEn ? 'Product image' : 'Ảnh sản phẩm'} style={{ width: 52, height: 52, borderRadius: 10, border: '2px solid hsl(214 25% 87%)', background: '#f1f5f9', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    <img
                      src={getPosProductImage(item)}
                      alt={item.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8, boxShadow: '0 2px 8px rgba(0,0,0,0.07)' }}
                      onError={handleProductImageError}
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <p title={item.name} style={{ fontWeight: 600, color: '#0f172a', fontSize: 13.5, lineHeight: 1.4, marginBottom: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.name}</p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap', minWidth: 0 }}>
                      <span title={item.sku} style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'monospace', fontWeight: 600, letterSpacing: '0.05em', background: 'hsl(214 30% 95%)', padding: '2px 7px', borderRadius: 5, whiteSpace: 'nowrap', flexShrink: 0 }}>{item.sku}</span>
                      {(() => {
                        const matched = products.find((p) => p.stockItems?.some((si) => si.id === item.stockItemId) || p.id === item.productId);
                        const curStock = matched ? getProductStock(matched) : null;
                        if (curStock !== null && curStock <= 0) {
                          return (
                            <span style={{ fontSize: 10, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                              {isEn ? 'Out of stock' : 'Đã hết hàng'}
                            </span>
                          );
                        }
                        if (curStock !== null && item.quantity > curStock) {
                          return (
                            <span style={{ fontSize: 10, color: '#d97706', background: '#fffbeb', border: '1px solid #fde68a', padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                              {isEn ? `Max: ${curStock}` : `Tối đa: ${curStock}`}
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </div>
                </div>

                {/* Quantity */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <button
                    onClick={() => updateItemQuantity(item.stockItemId, item.quantity - 1)}
                    aria-label={isEn ? `Decrease ${item.name}` : `Giảm số lượng ${item.name}`}
                    title={isEn ? 'Decrease quantity' : 'Giảm số lượng'}
                    style={{ width: 24, height: 24, borderRadius: 6, border: '1px solid hsl(214 25% 87%)', background: 'white', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.15s' }}
                    onMouseEnter={e => { e.currentTarget.style.background = '#eff6ff'; e.currentTarget.style.borderColor = '#93c5fd'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'white'; e.currentTarget.style.borderColor = 'hsl(214 25% 87%)'; }}
                  >
                    <Minus style={{ width: 11, height: 11 }} />
                  </button>
                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    aria-label={isEn ? `Quantity of ${item.name}` : `Số lượng ${item.name}`}
                    onChange={(e) => updateItemQuantity(item.stockItemId, e.target.value)}
                    className="pos-qty-input"
                    style={{ width: 36, textAlign: 'center', fontWeight: 600, fontSize: 13, padding: '3px 2px', border: '1px solid hsl(214 25% 87%)', borderRadius: 6, background: 'white', color: '#0f172a', outline: 'none', MozAppearance: 'textfield', WebkitAppearance: 'none' }}
                  />
                  <button
                    onClick={() => updateItemQuantity(item.stockItemId, item.quantity + 1)}
                    aria-label={isEn ? `Increase ${item.name}` : `Tăng số lượng ${item.name}`}
                    title={isEn ? 'Increase quantity' : 'Tăng số lượng'}
                    style={{ width: 24, height: 24, borderRadius: 6, border: '1px solid hsl(214 25% 87%)', background: 'white', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.15s' }}
                    onMouseEnter={e => { e.currentTarget.style.background = '#eff6ff'; e.currentTarget.style.borderColor = '#93c5fd'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'white'; e.currentTarget.style.borderColor = 'hsl(214 25% 87%)'; }}
                  >
                    <Plus style={{ width: 11, height: 11 }} />
                  </button>
                </div>

                {/* Unit Price (Editable) */}
                <div style={{ textAlign: 'right' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    min="0"
                    step="any"
                    value={safeNum(item.price).toLocaleString('vi-VN')}
                    readOnly={!canEditPrice}
                    onChange={(e) => canEditPrice && updateItemPrice(item.stockItemId, e.target.value.replace(/\D/g, ''))}
                    aria-label={isEn ? `Unit price of ${item.name}` : `Đơn giá ${item.name}`}
                    title={canEditPrice ? (isEn ? 'Click to change the unit price if needed' : 'Nhấp để sửa đơn giá nếu cần') : (isEn ? 'Only the shop owner can change prices' : 'Chỉ chủ cửa hàng được sửa giá')}
                    style={{
                      width: '100%',
                      textAlign: 'right',
                      color: '#334155',
                      fontWeight: 600,
                      fontSize: 13,
                      padding: '3px 4px',
                      border: '1px solid hsl(214 25% 88%)',
                      borderRadius: 6,
                      background: 'white',
                      outline: 'none',
                    }}
                  />
                </div>

                {/* Subtotal */}
                <div className="tabular-nums" style={{ textAlign: 'right', fontWeight: 700, fontSize: 17, color: '#2563eb' }}>{formatVND(item.subtotal)}</div>
              </div>
              </React.Fragment>
              );
            })
          )}
        </div>

        {/* Bottom Bar */}
        <div
          className="border-t p-3 space-y-2.5"
          style={{ background: 'linear-gradient(180deg, #fff 0%, #f8fafd 100%)', borderColor: 'hsl(214 25% 89%)' }}
        >
          <div className="flex items-center gap-2">
            <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder={t('orderNote', 'Ghi chú đơn hàng (F8)...')}
              value={activeTab.note}
              onChange={(e) => updateActiveTab({ note: e.target.value })}
              className="flex-1 text-xs py-1.5 px-3 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 text-slate-700 placeholder:text-slate-400"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Sale mode pills */}
            <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs font-semibold gap-0.5">
              {[
                { id: 'counter', label: language === 'vi' ? 'Bán tại quầy' : 'Counter Sale' },
                { id: 'delivery', label: language === 'vi' ? 'Giao hàng' : 'Delivery' },
              ].map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => updateActiveTab({ saleMode: mode.id })}
                  className={`px-3 py-1.5 rounded-md transition-all ${
                    (activeTab.saleMode === mode.id || (mode.id === 'counter' && (!activeTab.saleMode || activeTab.saleMode === 'standard' || activeTab.saleMode === 'quick')))
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {/* Total: its own row on phones (it used to run over the sale-mode pills) */}
            <div className="flex w-full sm:w-auto min-w-0 sm:flex-1 items-center justify-between sm:justify-end gap-1.5 whitespace-nowrap">
              <span className="text-xs text-slate-500 whitespace-nowrap">
                {t('subtotalAmount', 'Tổng tiền hàng')} <span className="text-slate-700 font-semibold">({totalItemCount} sp)</span>:
              </span>
              <span className="shrink-0 whitespace-nowrap text-lg sm:text-xl font-black text-slate-800 money tracking-tight">
                {formatVND(subtotalAmount)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ─── RIGHT COLUMN: CATALOG + CHECKOUT (45%) ─── */}
      <div
        className="w-full min-w-0 lg:w-[42%] 2xl:w-185 flex flex-col overflow-hidden shrink-0 rounded-2xl border border-white/80"
        style={{ background: '#fff', boxShadow: '0 2px 12px rgb(0 0 0 / 0.06), 0 0 0 1px rgb(0 0 0 / 0.04)' }}
      >
        {/* Product Search */}
        <div className="p-3 border-b flex items-center gap-2" style={{ borderColor: 'hsl(214 25% 89%)' }}>
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              aria-label={t('searchProduct', 'Tìm kiếm sản phẩm')}
              placeholder={t('searchProductPlaceholder', 'Tìm hàng hóa theo tên, mã SP, barcode (F3)...')}
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applySearch(); } }}
              className="w-full pl-8 pr-8 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            />
            {searchDraft && (
              <button
                onClick={clearSearch}
                aria-label={isEn ? 'Clear product search' : 'Xóa tìm kiếm sản phẩm'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            onClick={() => loadProducts({ force: true })}
            disabled={isRefreshingProducts}
            aria-label={isEn ? 'Refresh products' : 'Tải lại sản phẩm'}
            className="p-2 rounded-lg border border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50 text-slate-600 hover:text-blue-600 transition-all disabled:opacity-40"
            title={isEn ? 'Reload list' : 'Tải lại danh sách'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingProducts ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Categories */}
        <div
          className="pos-category-scroll px-3 pr-4 py-2 border-b flex items-center gap-1.5 overflow-x-auto text-xs"
          style={{ background: 'hsl(214 30% 97%)', borderColor: 'hsl(214 25% 89%)' }}
        >
          <button
            onClick={() => setSelectedCategory('ALL')}
            className={`shrink-0 px-2.5 py-1 rounded-full font-semibold whitespace-nowrap transition-all ${
              selectedCategory === 'ALL'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-500 hover:text-blue-600 hover:border-blue-300'
            }`}
          >
            {isEn ? `All (${products.length})` : `Tất cả (${products.length})`}
          </button>
          {categoriesList.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 px-2.5 py-1 rounded-full font-semibold whitespace-nowrap transition-all ${
                selectedCategory === cat
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-500 hover:text-blue-600 hover:border-blue-300'
              }`}
            >
              {formatCategoryName(cat, isEn)}
            </button>
          ))}
        </div>

        {/* Products Grid (3 Columns with Images on sm+, clean 2-col vertical cards on mobile) */}
        <div className="flex-1 overflow-y-auto p-3 pb-20 sm:pb-3">
          {isLoadingProducts && products.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-slate-500 font-medium">{isEn ? 'Loading products...' : 'Đang tải sản phẩm...'}</p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3"
                style={{ background: 'hsl(214 30% 94%)' }}
              >
                <Package className="w-7 h-7 text-slate-400" />
              </div>
              <p className="text-sm font-bold text-slate-600">{isEn ? 'No products found' : 'Không tìm thấy sản phẩm nào'}</p>
              <p className="text-xs text-slate-500 mt-1">{isEn ? 'Try another keyword or category.' : 'Thử tìm theo từ khóa hoặc danh mục khác.'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {paginatedProducts.map((p) => {
                const stockItem = p.stockItems?.[0] || {};
                const price = Number(stockItem.sellingPrice || p.sellingPrice || 0);
                const stock = getProductStock(p);
                const isOutOfStock = stock <= 0;
                const inCart = activeTab.items.find(it => it.stockItemId === stockItem.id);
                const imgUrl = getPosProductImage(p);

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isOutOfStock}
                    onClick={() => {
                      if (isOutOfStock) {
                        toast({
                          title: isEn ? 'Product out of stock' : 'Sản phẩm đã hết hàng',
                          description: isEn
                            ? `"${p.name}" is currently out of stock.`
                            : `Sản phẩm "${p.name}" hiện đã hết hàng trong kho.`,
                          type: 'warning',
                        });
                        return;
                      }
                      addItemToCart(p);
                    }}
                    className={`relative h-full w-full min-w-0 p-2 2xl:p-2.5 rounded-xl border text-left flex flex-row items-center gap-2 2xl:gap-2.5 transition-all group min-h-11 ${
                      isOutOfStock
                        ? 'bg-slate-50/80 border-slate-200 opacity-80 cursor-not-allowed select-none'
                        : inCart
                        ? 'bg-blue-50/70 border-blue-400 shadow-xs ring-1 ring-blue-400/40 cursor-pointer'
                        : 'bg-white border-slate-200/90 hover:border-blue-400 hover:shadow-xs cursor-pointer'
                    }`}
                  >
                    {/* In-cart count badge */}
                    {!isOutOfStock && inCart && (
                      <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs z-10 animate-in zoom-in-75">
                        {inCart.quantity}
                      </span>
                    )}

                    {/* Product Image */}
                    <div className="relative w-10 h-10 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 shrink-0 self-center rounded-lg overflow-hidden bg-white border border-slate-100 p-0.5 flex items-center justify-center">
                      <img
                        src={imgUrl}
                        alt={p.name}
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                        onError={handleProductImageError}
                      />
                      {isOutOfStock && (
                        <div className="absolute bottom-0 inset-x-0 bg-red-600/90 py-0.5 flex items-center justify-center z-10">
                          <span className="text-white text-[8px] font-bold tracking-tight uppercase text-center leading-none">
                            {isEn ? 'Out of stock' : 'Hết hàng'}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Product Info — fixed 3-row structure so every card aligns horizontally & vertically */}
                    <div className="flex-1 min-w-0 h-full overflow-hidden flex flex-col justify-between">
                      {/* Row 1: SKU badge + Stock on the same line (SKU never truncates; stock uses compact font) */}
                      <div className="flex items-center justify-between gap-1 min-w-0 mb-1">
                        <span
                          title={p.code || `SP${p.id}`}
                          className={`text-[9.5px] 2xl:text-[10px] font-bold px-1 2xl:px-1.5 py-0.5 rounded-md border leading-none whitespace-nowrap shrink-0 ${
                            isOutOfStock
                              ? 'text-slate-400 bg-slate-100 border-slate-200'
                              : 'text-blue-600 bg-blue-50 border-blue-200/60'
                          }`}
                        >
                          {p.code || `SP${p.id}`}
                        </span>
                        <span
                          title={isEn ? `Stock: ${Math.max(0, stock)}` : `Còn: ${Math.max(0, stock)}`}
                          className={`text-[9.5px] 2xl:text-[10px] tracking-tight leading-none whitespace-nowrap min-w-0 truncate tabular-nums ${
                            isOutOfStock ? 'text-red-500 font-bold' : 'text-slate-400 font-medium'
                          }`}
                        >
                          {isEn ? `Stock: ${Math.max(0, stock)}` : `Còn: ${Math.max(0, stock)}`}
                        </span>
                      </div>

                      {/* Row 2: Product Name — fixed 2-line box on sm+ so 1-line and 2-line names have identical height */}
                      <p className={`text-[13px] font-semibold line-clamp-1 sm:line-clamp-2 leading-[1.15rem] sm:h-[2.3rem] transition-colors ${
                        isOutOfStock
                          ? 'text-slate-400 line-through'
                          : 'text-slate-800 group-hover:text-blue-600'
                      }`}>
                        {p.name}
                      </p>

                      {/* Row 3: Price */}
                      <div className="flex items-center justify-between gap-1.5 mt-1 min-w-0">
                        <p className={`text-xs sm:text-[13.5px] font-bold leading-none whitespace-nowrap truncate tabular-nums ${
                          isOutOfStock ? 'text-slate-400' : 'text-blue-600'
                        }`}>
                          {Number(price).toLocaleString('vi-VN')}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ─── BOTTOM FOOTER BAR (< 1/3 > and THANH TOÁN) ─── */}
        <div
          className="p-3 border-t bg-white flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'hsl(214 25% 89%)' }}
        >
          {/* Pagination: < 1/3 > */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPosPage((prev) => Math.max(1, prev - 1))}
              disabled={posPage <= 1}
              className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-slate-700 transition-all cursor-pointer"
              title={isEn ? 'Previous page' : 'Trang trước'} aria-label={isEn ? 'Previous page' : 'Trang trước'}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="text-xs sm:text-sm font-semibold text-slate-700 px-2 min-w-10 text-center select-none">
              {posPage}/{totalPosPages}
            </span>

            <button
              type="button"
              onClick={() => setPosPage((prev) => Math.min(totalPosPages, prev + 1))}
              disabled={posPage >= totalPosPages}
              className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-slate-700 transition-all cursor-pointer"
              title={isEn ? 'Next page' : 'Trang sau'} aria-label={isEn ? 'Next page' : 'Trang sau'}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Checkout Button */}
          <button
            type="button"
            onClick={handleOpenCheckout}
            disabled={activeTab.items.length === 0}
            className={`flex-1 py-2.5 px-5 rounded-xl font-bold text-sm sm:text-[15px] tracking-normal hidden sm:flex items-center justify-center gap-2.5 transition-all ${
              activeTab.items.length === 0
                ? 'bg-slate-100 border border-slate-200/90 text-slate-400 cursor-not-allowed'
                : 'bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 active:scale-[0.99] text-white shadow-md shadow-blue-600/20 hover:shadow-lg hover:shadow-blue-600/25 cursor-pointer'
            }`}
          >
            <Banknote className="w-4 h-4 shrink-0" />
            <span>{isEn ? 'Checkout' : 'Thanh toán'}</span>
            <kbd
              className={`px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded-md border ${
                activeTab.items.length === 0
                  ? 'bg-white/80 text-slate-400 border-slate-200'
                  : 'bg-white/15 text-blue-50 border-white/25'
              }`}
            >
              F9
            </kbd>
            {activeTab.items.length > 0 && (
              <span className="text-xs bg-white/20 text-white px-2.5 py-0.5 rounded-lg font-extrabold ml-0.5 border border-white/25 tabular-nums">
                {formatVND(totalPayable)}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ─── CHECKOUT DRAWER ─── */}
      {isCheckoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-end" style={{ background: 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(4px)' }}>
          <div
            className="w-full max-w-105 h-full border-l flex flex-col justify-between p-4 sm:p-5 overflow-y-auto animate-in slide-in-from-right-full"
            style={{
              background: '#fff',
              borderColor: 'hsl(214 25% 88%)',
              boxShadow: '-8px 0 40px rgb(0 0 0 / 0.12)',
            }}
          >
            <div className="space-y-2.5 sm:space-y-3 flex-1 flex flex-col justify-start">
              {/* Header */}
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/80">
                <div>
                  <h3 className="text-base font-bold text-slate-900 tracking-tight">{isEn ? 'Confirm payment' : 'Xác nhận thanh toán'}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {user?.fullName || (isEn ? 'Staff' : 'Nhân viên')} · {new Date().toLocaleDateString(isEn ? 'en-GB' : 'vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })}
                  </p>
                </div>
                <button
                  onClick={() => setIsCheckoutOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Customer card */}
              <div className="py-2.5 px-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-500 font-medium block">{language === 'en' ? 'Customer' : 'Khách hàng'}</span>
                  <p className="font-semibold text-[13px] text-slate-800 mt-0.5">{activeTab.customer.name === 'Khách lẻ' ? (language === 'en' ? 'Walk-in Customer' : 'Khách lẻ') : (activeTab.customer.name || (language === 'en' ? 'Walk-in Customer' : 'Khách lẻ'))}</p>
                  {activeTab.customer.phone && <p className="text-[11px] text-slate-500">{activeTab.customer.phone}</p>}
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white text-slate-700 border border-slate-200/80 shadow-2xs">
                  {activeTab.items.length} {language === 'en' ? 'items' : 'mặt hàng'}
                </span>
              </div>

              {/* Order Items summary */}
              <div className="rounded-xl border overflow-hidden" style={{ borderColor: 'hsl(214 25% 89%)' }}>
                <div className="px-3 py-1.5 border-b flex items-center justify-between" style={{ background: 'hsl(214 30% 96%)', borderColor: 'hsl(214 25% 89%)' }}>
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500">{language === 'en' ? 'Order Details' : 'Chi tiết đơn hàng'}</span>
                  <span className="text-[10px] text-slate-400 font-medium">({activeTab.items.reduce((s, it) => s + it.quantity, 0)} {language === 'en' ? 'items' : 'sản phẩm'})</span>
                </div>
                <div className="divide-y max-h-45 overflow-y-auto" style={{ divideColor: 'hsl(214 25% 92%)' }}>
                  {activeTab.items.map((it) => (
                    <div key={it.stockItemId} className="flex justify-between items-center px-3 py-1.5 text-xs">
                      <div className="min-w-0 pr-2">
                        <span className="font-semibold text-slate-700 truncate block text-[11px] leading-tight">{it.name}</span>
                        <span className="text-slate-400 text-[10px] leading-tight">×{it.quantity}</span>
                      </div>
                      <span className="font-bold text-slate-800 money shrink-0 text-xs">{formatVND(it.subtotal)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payment summary */}
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between items-center text-slate-600">
                  <span>{language === 'en' ? 'Subtotal' : 'Tổng tiền hàng'}</span>
                  <span className="font-semibold text-slate-800 money">{formatVND(subtotalAmount)}</span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-600">{language === 'en' ? 'Discount' : 'Giảm giá'}</span>
                  <div className="w-28">
                    <input
                      type="number"
                      min="0"
                      value={activeTab.discount || ''}
                      onChange={(e) => updateActiveTab({ discount: Number(e.target.value) || 0 })}
                      placeholder="0"
                      className="w-full text-right text-xs py-1 px-2 border border-slate-200 rounded-lg bg-white text-slate-800 font-semibold focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100"
                    />
                  </div>
                </div>

                <div className="flex justify-between items-center py-2.5 px-3.5 rounded-xl bg-blue-50/70 border border-blue-200/70">
                  <span className="font-semibold text-slate-700 text-[13px]">{language === 'en' ? 'Amount Due' : 'Khách cần trả'}</span>
                  <span className="text-xl font-bold text-blue-600 tabular-nums tracking-tight">{formatVND(totalPayable)}</span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="font-medium text-slate-700 text-xs">{language === 'en' ? 'Tendered' : 'Khách thanh toán'}</span>
                  <div className="w-36">
                    <input
                      type="number"
                      min="0"
                      value={amountGiven}
                      onChange={(e) => setAmountGiven(e.target.value)}
                      className="w-full text-right text-sm font-bold py-1 px-2 border border-slate-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100"
                    />
                  </div>
                </div>

                {/* Quick amounts */}
                <div className="flex gap-1 justify-end flex-wrap">
                  <button
                    onClick={() => setAmountGiven(String(totalPayable))}
                    className="px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-all cursor-pointer"
                  >
                    {language === 'en' ? 'Exact' : 'Đủ tiền'}
                  </button>
                  {[50000, 100000, 200000, 500000].map((val) => (
                    <button
                      key={val}
                      onClick={() => setAmountGiven(String(val))}
                      className="px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 transition-all cursor-pointer"
                    >
                      {val.toLocaleString('vi-VN')}
                    </button>
                  ))}
                </div>

                <div className="flex justify-between items-center pt-0.5">
                  <span className="text-slate-600">{language === 'en' ? 'Change Due' : 'Tiền thừa trả khách'}</span>
                  <span className={`font-bold text-sm tabular-nums ${changeDue >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                    {changeDue >= 0 ? formatVND(changeDue) : (language === 'en' ? `Short ${formatVND(Math.abs(changeDue))}` : `Thiếu ${formatVND(Math.abs(changeDue))}`)}
                  </span>
                </div>
              </div>

              {/* Payment methods */}
              <div className="space-y-1.5 pt-0.5">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 block">{language === 'en' ? 'Payment Method' : 'Phương thức thanh toán'}</span>
                {hasCustomPrices && (
                  <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5">
                    {language === 'en'
                      ? 'A custom unit price is active. QR payments use catalog prices; choose Cash or restore the listed price.'
                      : 'Đang có giá chỉnh riêng. Thanh toán QR dùng giá niêm yết; hãy chọn tiền mặt hoặc khôi phục giá gốc.'}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'CASH', label: language === 'en' ? 'Cash' : 'Tiền mặt', icon: Banknote },
                    { id: 'BANK_TRANSFER', label: 'VietQR PayOS', icon: QrCode },
                  ].map((m) => {
                    const Icon = m.icon;
                    const isSelected = paymentMethod === m.id;
                    const needsSetup = m.id === 'BANK_TRANSFER' && transferUnavailable;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          if (needsSetup) {
                            setIsCheckoutOpen(false);
                            setPayosSetupDialog({ reason: canEditPrice ? payos.reason : 'not_configured' });
                            return;
                          }
                          setPaymentMethod(m.id);
                        }}
                        disabled={m.id !== 'CASH' && hasCustomPrices}
                        title={m.id !== 'CASH' && hasCustomPrices
                          ? (isEn ? 'Reset custom prices to use QR payment' : 'Khôi phục giá niêm yết để dùng thanh toán QR')
                          : undefined}
                        className={`relative py-2 px-1 rounded-xl border flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                        } disabled:opacity-40 disabled:cursor-not-allowed`}
                        style={isSelected ? { boxShadow: '0 0 0 2px rgb(59 130 246 / 0.2)' } : {}}
                      >
                        <Icon className={`w-4 h-4 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
                        <span className="text-center leading-tight">
                          {m.label}
                        </span>
                        {needsSetup && (
                          <span className="text-[9.5px] font-semibold text-amber-700 leading-tight">
                            {isEn ? 'Not connected' : 'Chưa kết nối'}
                          </span>
                        )}
                        {isSelected && <div className="w-1 h-1 rounded-full bg-blue-500" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-3 space-y-2 border-t border-slate-200/80 mt-2">
              <button
                onClick={() => handleCompleteSale(true)}
                disabled={isProcessing}
                className="w-full py-2.5 px-4 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-all active:scale-[0.99] shadow-md shadow-blue-600/20 hover:shadow-lg hover:shadow-blue-600/25 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-white/95 shrink-0" />
                <span>{isProcessing ? (language === 'en' ? 'Processing...' : 'Đang xử lý...') : (language === 'en' ? 'Pay & Print receipt' : 'Thanh toán & In hóa đơn')}</span>
              </button>

              <button
                onClick={() => handleCompleteSale(false)}
                disabled={isProcessing}
                className="w-full py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-medium text-xs hover:bg-slate-50 hover:border-slate-300 transition-all disabled:opacity-50 cursor-pointer"
              >
                {language === 'en' ? 'Pay only (No print)' : 'Chỉ thanh toán (Không in)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── ADD CUSTOMER MODAL ─── */}
      {/* Phones: checkout bar pinned to the bottom while the cart has items, so the cashier never has
          to scroll past the product list to pay. Opens the same checkout sheet as the desktop button. */}
      {showMobileCheckoutBar && (
        <div className="sm:hidden fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom,0px))] z-20 border-t border-slate-200 bg-white/95 backdrop-blur-md px-3 py-2.5 shadow-[0_-8px_24px_-12px_rgb(15_23_42/0.25)]">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-500">
                {isEn ? `Cart · ${totalItemCount} item${totalItemCount === 1 ? '' : 's'}` : `Giỏ hàng · ${totalItemCount} sản phẩm`}
              </p>
              <p className="truncate text-lg font-black text-slate-900 tabular-nums">{formatVND(totalPayable)}</p>
            </div>
            <button
              type="button"
              onClick={handleOpenCheckout}
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white shadow-md shadow-blue-600/25 active:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              {isEn ? 'Checkout' : 'Thanh toán'}
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      )}

      {/* Bank transfer needs the store's PayOS account: say so and offer Settings (owner) or cash. */}
      {payosSetupDialog && (() => {
        const reason = payosSetupDialog.reason || 'not_configured';
        const hasCart = activeTab.items.length > 0;
        const title = reason === 'inactive'
          ? (isEn ? 'Bank transfer is switched off' : 'Nhận chuyển khoản đang tắt')
          : reason === 'needs_reentry'
            ? (isEn ? 'PayOS keys need to be re-entered' : 'Cần nhập lại khóa PayOS')
            : (isEn ? 'Bank transfer is not set up yet' : 'Chưa kết nối tài khoản nhận chuyển khoản');
        const body = !canEditPrice
          ? (isEn
              ? 'This store has not turned on VietQR PayOS bank transfer. Ask the store owner to connect it in Settings → Payment. You can take this order in cash.'
              : 'Cửa hàng chưa bật nhận chuyển khoản qua VietQR PayOS. Hãy báo chủ cửa hàng vào Cài đặt → Thanh toán để kết nối. Đơn này bạn có thể thu tiền mặt.')
          : reason === 'inactive'
            ? (isEn
                ? 'PayOS is connected but switched off. Turn it back on in Settings → Payment to accept transfers.'
                : 'PayOS đã kết nối nhưng đang tắt. Bật lại trong Cài đặt → Thanh toán để nhận chuyển khoản.')
            : reason === 'needs_reentry'
              ? (isEn
                  ? 'The saved PayOS keys can no longer be read. Re-enter the Client ID, API Key and Checksum Key in Settings → Payment.'
                  : 'Khóa PayOS đã lưu không còn đọc được. Vào Cài đặt → Thanh toán để nhập lại Client ID, API Key và Checksum Key.')
              : (isEn
                  ? 'To let customers pay by scanning a VietQR code, connect your PayOS account (Client ID, API Key, Checksum Key) in Settings → Payment. You can still take this order in cash.'
                  : 'Để khách quét mã VietQR chuyển khoản, cửa hàng cần kết nối tài khoản PayOS (Client ID, API Key, Checksum Key) trong Cài đặt → Thanh toán. Đơn này bạn vẫn có thể thu tiền mặt.');
        const close = () => setPayosSetupDialog(null);
        const payInCash = () => {
          setPaymentMethod('CASH');
          close();
          if (hasCart) setIsCheckoutOpen(true);
        };
        const openSettings = () => {
          close();
          // The cart lives only on this page: keep it by opening Settings in a new tab.
          if (hasCart) window.open(PAYMENT_SETTINGS_PATH, '_blank', 'noopener');
          else navigate(PAYMENT_SETTINGS_PATH);
        };
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-sm" role="presentation" onClick={close}>
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="payos-setup-title"
              aria-describedby="payos-setup-body"
              className="w-full max-w-sm rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/5 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3 px-5 pt-5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <AlertCircle className="size-5" aria-hidden />
                </div>
                <div className="min-w-0">
                  <h3 id="payos-setup-title" className="text-sm font-bold text-slate-900">{title}</h3>
                  <p id="payos-setup-body" className="mt-1.5 text-[13px] leading-relaxed text-slate-600">{body}</p>
                  {canEditPrice && hasCart && (
                    <p className="mt-2 text-xs text-slate-500">
                      {isEn ? 'Settings opens in a new tab so this cart is kept.' : 'Cài đặt mở ở tab mới để giữ nguyên giỏ hàng hiện tại.'}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-5 flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={canEditPrice ? payInCash : close}
                  className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {canEditPrice ? (isEn ? 'Take cash instead' : 'Thu tiền mặt') : (isEn ? 'Close' : 'Đóng')}
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={canEditPrice ? openSettings : payInCash}
                  className="min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {canEditPrice ? (
                    <>
                      {isEn ? 'Set up now' : 'Cấu hình ngay'}
                      {hasCart && <ExternalLink className="size-4" aria-hidden />}
                    </>
                  ) : (
                    <>
                      <Banknote className="size-4" aria-hidden />
                      {isEn ? 'Take cash instead' : 'Thu tiền mặt'}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {isAddCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(4px)' }}>
          <div
            className="w-full max-w-sm rounded-2xl overflow-hidden animate-in zoom-in-95"
            style={{ background: '#fff', boxShadow: '0 24px 64px rgb(0 0 0 / 0.14), 0 0 0 1px rgb(0 0 0 / 0.06)' }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{ background: 'linear-gradient(180deg, #f8fafd 0%, #f1f5fb 100%)', borderColor: 'hsl(214 25% 89%)' }}
            >
              <div>
                <h3 className="font-black text-sm text-slate-900">{language === 'en' ? 'Add Customer Details' : 'Thêm thông tin khách hàng'}</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">{language === 'en' ? 'Save details to record on invoice' : 'Lưu thông tin để ghi vào hóa đơn'}</p>
              </div>
              <button onClick={() => setIsAddCustomerOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">{language === 'en' ? 'Customer Name' : 'Tên khách hàng'} <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  placeholder={language === 'en' ? 'E.g., John Smith' : 'Ví dụ: Anh Hoàng Nam'}
                  value={custNameInput}
                  onChange={(e) => setCustNameInput(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">{language === 'en' ? 'Phone Number' : 'Số điện thoại'}</label>
                <input
                  type="text"
                  placeholder={isEn ? 'e.g. 0987654321' : 'Ví dụ: 0987654321'}
                  value={custPhoneInput}
                  onChange={(e) => setCustPhoneInput(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-lg bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 pb-5">
              <button
                onClick={() => setIsAddCustomerOpen(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border text-slate-600 hover:bg-slate-50 transition-all"
                style={{ borderColor: 'hsl(214 25% 87%)' }}
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                onClick={() => {
                  if (!custNameInput.trim()) {
                    toast({ title: language === 'en' ? 'Missing information' : 'Thiếu thông tin', description: language === 'en' ? 'Please enter customer name' : 'Vui lòng nhập tên khách hàng', type: 'error' });
                    return;
                  }
                  updateActiveTab({ customer: { name: custNameInput.trim(), phone: custPhoneInput.trim() } });
                  setIsAddCustomerOpen(false);
                  setCustNameInput('');
                  setCustPhoneInput('');
                }}
                className="px-5 py-2 text-xs font-bold rounded-xl text-white transition-all active:scale-[0.98]"
                style={{
                  background: 'linear-gradient(135deg, hsl(217 91% 52%) 0%, hsl(224 76% 48%) 100%)',
                  boxShadow: '0 3px 10px rgb(59 130 246 / 0.3)',
                }}
              >
                {isEn ? 'Save customer' : 'Lưu khách hàng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── HIDDEN PORTAL FOR ACTUAL PRINTING (ATTACHED TO BODY TO PREVENT MULTI-PAGE BLEED) ─── */}
      {(completedReceipt || printReceiptData) && (
        <ReceiptPrintPortal data={printReceiptData || completedReceipt} />
      )}

      {/* ─── PRINT RECEIPT PREVIEW (MODAL ON SCREEN ONLY) ─── */}
      {printReceiptData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 print:hidden" style={{ background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(4px)' }}>
          <div className="bg-white text-black w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="p-3 border-b border-slate-200 flex justify-between items-center"
              style={{ background: 'linear-gradient(180deg, #f8fafd 0%, #f1f5fb 100%)' }}
            >
              <div className="flex items-center gap-2">
                <Printer className="w-4 h-4 text-blue-600" />
                <span className="text-xs font-bold text-slate-800">{isEn ? 'Receipt preview' : 'Xem trước hóa đơn in'}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl text-white transition-all cursor-pointer shadow-sm hover:brightness-105 active:scale-95"
                  style={{ background: 'linear-gradient(135deg, hsl(217 91% 52%) 0%, hsl(224 76% 48%) 100%)' }}
                >
                  <Printer className="w-3.5 h-3.5" /> In ngay
                </button>
                <button
                  type="button"
                  onClick={() => setPrintReceiptData(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <ReceiptPrintContent data={printReceiptData} isPreview={true} />
          </div>
        </div>
      )}

      {/* ── Expo Go Launch QR Modal ─────────────────────────────── */}
      {expoQrOpen && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => setExpoQrOpen(false)}>
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center">
                  <Smartphone className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-800 text-base">
                    {isEn ? 'Connect Mobile App' : 'Kết nối App Mobile (QR)'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isEn ? 'Scan barcode & receive stock alerts' : 'Quét mã sản phẩm & nhận cảnh báo kho'}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setExpoQrOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
              <button
                type="button"
                onClick={() => setExpoQrTab('expo')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  expoQrTab === 'expo'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isEn ? '1. Open Expo Go' : '1. Mở App Expo Go'}
              </button>
              <button
                type="button"
                onClick={() => setExpoQrTab('pair')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  expoQrTab === 'pair'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isEn ? '2. Pair POS QR' : '2. Ghép nối POS'}
              </button>
            </div>

            {expoQrTab === 'expo' ? (
              <div className="border-2 border-blue-100 rounded-2xl p-4 bg-slate-50/50 flex flex-col items-center gap-3">
                <PairingQrSvg value={expoMetroUrl.trim() || EXPO_CLOUD_URL} size={200} />
                <p className="text-[11px] font-medium text-slate-500 text-center">
                  {isEn
                    ? 'Step 1: Scan with iPhone Camera or Expo Go to open StockPilot App.'
                    : 'Bước 1: Dùng Camera điện thoại hoặc ứng dụng Expo Go quét mã này để mở App.'}
                </p>
              </div>
            ) : (
              <div className="border-2 border-emerald-100 rounded-2xl p-4 bg-emerald-50/30 flex flex-col items-center gap-3">
                {scannerCode ? (
                  <>
                    <PairingQrSvg value={buildPairingQrPayload(scannerCode)} size={200} />
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-emerald-200 shadow-2xs">
                      <span className="text-[11px] font-semibold text-slate-500">
                        {isEn ? 'Session Code:' : 'Mã phiên:'}
                      </span>
                      <span className="font-mono font-black text-sm tracking-widest text-emerald-700">
                        {scannerCode}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="h-50 flex items-center justify-center text-xs font-semibold text-slate-500">
                    {isEn ? 'Creating pairing session...' : 'Đang tạo mã ghép nối...'}
                  </div>
                )}
                <p className="text-[11px] font-medium text-slate-600 text-center">
                  {isEn
                    ? 'Step 2: In the StockPilot App, tap "Quick Pair via POS QR" and scan this QR to sync alerts & barcode scans.'
                    : 'Bước 2: Mở App StockPilot → chọn "Ghép nối qua QR POS" và quét mã này để nhận cảnh báo & quét mã hàng.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── PayOS VietQR Payment Realtime Modal ──────────────── */}
      {payosModalOpen && payosData && (
        <div className="fixed inset-0 z-90 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-110 bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100 animate-in zoom-in-95 duration-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className={`px-6 py-4 border-b flex items-center justify-between transition-colors ${
              payosStatus === 'SUCCESS'
                ? 'border-emerald-100 bg-linear-to-r from-emerald-50 via-teal-50/50 to-white'
                : 'border-slate-100 bg-linear-to-r from-blue-50/70 via-indigo-50/40 to-white'
            }`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-xs font-black text-sm ${
                  payosStatus === 'SUCCESS' ? 'bg-emerald-600' : 'bg-blue-600'
                }`}>
                  {payosStatus === 'SUCCESS' ? <Check className="w-5 h-5 stroke-3" /> : 'P'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm text-slate-900">
                      {payosStatus === 'SUCCESS' ? (isEn ? 'Payment successful' : 'Giao dịch thành công') : (isEn ? 'VietQR PayOS payment' : 'Thanh toán VietQR PayOS')}
                    </h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                      {payosStatus === 'SUCCESS' ? (isEn ? 'Received' : 'Đã nhận tiền') : (isEn ? 'Auto-detect' : 'Tự động nhận diện')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{isEn ? 'Order' : 'Mã đơn'}: #{completedReceipt?.orderNumber || payosData.orderNumber || payosData.orderCode}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
                  setAutoPrintCountdown(null);
                  stopPayosPolling();
                  setPayosModalOpen(false);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title={isEn ? 'Close' : 'Đóng cửa sổ'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 flex flex-col items-center text-center">
              {payosStatus === 'WAITING' && (
                <>
                  {/* Amount Badge */}
                  <div className="mb-4">
                    <span className="text-xs text-slate-500 font-semibold block mb-0.5">{isEn ? 'Amount to pay' : 'Số tiền thanh toán'}</span>
                    <span className="text-2xl sm:text-3xl font-black text-blue-600 tracking-tight money">
                      {formatVND(payosData.amount)}
                    </span>
                  </div>

                  {/* QR Code Container */}
                  <div className="relative p-3 bg-white rounded-2xl border-2 border-dashed border-blue-200 shadow-md mb-4 flex items-center justify-center min-h-60 min-w-60">
                    <img
                      src={
                        payosData.qrImageUrl ||
                        (payosData.qrCode
                          ? `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(payosData.qrCode)}`
                          : (payosData.bin && payosData.accountNumber
                              ? `https://img.vietqr.io/image/${payosData.bin}-${payosData.accountNumber}-compact2.png?amount=${payosData.amount}&addInfo=${encodeURIComponent(payosData.description)}&accountName=${encodeURIComponent(payosData.accountName)}`
                              : ''))
                      }
                      alt={isEn ? 'PayOS QR code' : 'Mã QR PayOS'}
                      className="w-56 h-56 object-contain rounded-xl"
                      onError={(e) => {
                        const target = e.target;
                        if (payosData.qrCode && !target.dataset.triedQuickchart) {
                          target.dataset.triedQuickchart = 'true';
                          target.src = `https://quickchart.io/qr?text=${encodeURIComponent(payosData.qrCode)}&size=300`;
                        } else if (payosData.bin && payosData.accountNumber && !target.dataset.triedVietqrSvg) {
                          target.dataset.triedVietqrSvg = 'true';
                          target.src = `https://img.vietqr.io/image/${payosData.bin}-${payosData.accountNumber}-compact2.svg?amount=${payosData.amount}&addInfo=${encodeURIComponent(payosData.description)}&accountName=${encodeURIComponent(payosData.accountName)}`;
                        }
                      }}
                    />

                    {/* Scanning radar indicator line */}
                    <div className="absolute inset-x-4 top-4 h-0.5 bg-linear-to-r from-transparent via-blue-500 to-transparent animate-pulse opacity-70" />
                  </div>

                  {/* Transfer Details Card */}
                  <div className="w-full bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 text-left space-y-2 text-xs mb-4">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">{isEn ? 'Account number:' : 'Số tài khoản:'}</span>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-slate-900 font-bold font-mono">{payosData.accountNumber}</strong>
                        <button
                          type="button"
                          onClick={() => handleCopyText('stk', payosData.accountNumber)}
                          className="p-1 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-700 transition-colors"
                          title={isEn ? 'Copy account number' : 'Sao chép STK'}
                        >
                          {copiedField === 'stk' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">{isEn ? 'Account holder:' : 'Chủ tài khoản:'}</span>
                      <strong className="text-slate-900 font-bold uppercase">{payosData.accountName}</strong>
                    </div>

                    <div className="flex justify-between items-center pt-1 border-t border-slate-200/60">
                      <span className="text-slate-500 font-medium">{isEn ? 'Transfer note:' : 'Nội dung CK:'}</span>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-blue-700 font-bold font-mono bg-blue-100/70 px-2 py-0.5 rounded text-xs">
                          {payosData.description}
                        </strong>
                        <button
                          type="button"
                          onClick={() => handleCopyText('desc', payosData.description)}
                          className="p-1 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-700 transition-colors"
                          title={isEn ? 'Copy transfer note' : 'Sao chép nội dung'}
                        >
                          {copiedField === 'desc' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Realtime Status Banner */}
                  <div className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-blue-50/80 border border-blue-200/80 text-xs text-blue-700 font-semibold mb-3">
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                      <span>{isEn ? 'Waiting for the customer to scan and pay...' : 'Đang chờ khách quét và chuyển tiền...'}</span>
                    </div>
                    <span className="font-mono text-slate-500 text-[11px]">
                      {Math.floor(payosCountdown / 60)}:{(payosCountdown % 60).toString().padStart(2, '0')}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {isEn ? (
                      <>The system <strong>detects the payment as soon as it reaches the account</strong> and completes the order automatically, no confirmation needed.</>
                    ) : (
                      <>Hệ thống sẽ <strong>tự động nhận diện ngay khi tiền vào tài khoản</strong> và hoàn tất đơn hàng mà không cần bấm xác nhận.</>
                    )}
                  </p>
                </>
              )}

              {payosStatus === 'SUCCESS' && (
                <div className="py-2 flex flex-col items-center animate-in zoom-in-95 duration-300 w-full">
                  {/* Glowing Success Badge */}
                  <div className="relative mb-3 flex items-center justify-center">
                    <div className="absolute w-24 h-24 rounded-full bg-emerald-400/20 animate-ping" />
                    <div className="w-20 h-20 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30">
                      <CheckCircle className="w-11 h-11 stroke-[2.5]" />
                    </div>
                  </div>

                  <h4 className="text-xl font-black text-slate-900 tracking-tight mb-1">
                    {isEn ? 'PAYMENT RECEIVED!' : 'ĐÃ NHẬN TIỀN THÀNH CÔNG!'}
                  </h4>
                  <p className="text-xs text-slate-500 font-medium mb-3 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    {/* Bank depends on each store's PayOS account, so don't name one. */}
                    <span>{isEn ? "PayOS confirmed the transfer to the store's bank account" : 'PayOS đã xác nhận tiền vào tài khoản ngân hàng của cửa hàng'}</span>
                  </p>

                  {/* Giant Received Amount Card */}
                  <div className="w-full p-4 rounded-2xl bg-linear-to-br from-emerald-50 via-teal-50/60 to-blue-50 border border-emerald-200/80 flex flex-col items-center shadow-xs mb-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      {isEn ? 'Amount received' : 'Số tiền đã nhận'}
                    </span>
                    <span className="text-3xl sm:text-4xl font-black text-emerald-600 tracking-tight mt-0.5">
                      +{formatVND(payosData.amount || completedReceipt?.total)}
                    </span>
                    {!isEn && (
                      <span className="text-[11px] text-emerald-800/80 font-medium mt-1">
                        ({completedReceipt?.totalInWords || docSoThanhChu(payosData.amount)})
                      </span>
                    )}
                  </div>


                  {/* Order Details Breakdown */}
                  <div className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-left space-y-1.5 text-xs mb-3">
                    <div className="flex justify-between items-center text-slate-600">
                      <span>{isEn ? 'Order number:' : 'Mã đơn hàng:'}</span>
                      <strong className="text-slate-900 font-mono">
                        {completedReceipt?.orderNumber || payosData.description}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center text-slate-600">
                      <span>{isEn ? 'Customer:' : 'Khách hàng:'}</span>
                      <strong className="text-slate-900">
                        {isEn && (!completedReceipt?.customerName || completedReceipt.customerName === 'Khách lẻ')
                          ? 'Walk-in customer'
                          : completedReceipt?.customerName || 'Khách lẻ'}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center text-slate-600">
                      <span>{isEn ? 'Payment channel:' : 'Kênh thanh toán:'}</span>
                      <span className="font-semibold text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded text-[11px]">
                        {isEn ? 'VietQR PayOS (auto-detect)' : 'VietQR PayOS (Tự động nhận diện)'}
                      </span>
                    </div>
                  </div>

                  {/* Auto-print Countdown Banner */}
                  {autoPrintCountdown !== null && (
                    <div className="w-full px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs font-medium flex items-center justify-between mb-3 animate-pulse">
                      <div className="flex items-center gap-2">
                        <Printer className="w-4 h-4" />
                        {isEn ? (<span>Auto-printing receipt in <strong>{autoPrintCountdown}s</strong>...</span>) : (<span>Tự động in hóa đơn sau <strong>{autoPrintCountdown} giây</strong>...</span>)}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
                          setAutoPrintCountdown(null);
                        }}
                        className="text-[11px] font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                      >
                        {isEn ? 'Cancel auto-print' : 'Hủy tự in'}
                      </button>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="w-full flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handlePrintReceipt(completedReceipt)}
                      className="flex-1 py-3 px-4 rounded-xl font-bold text-xs text-white flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                      style={{
                        background: 'linear-gradient(135deg, hsl(217 91% 52%) 0%, hsl(224 76% 48%) 100%)',
                        boxShadow: '0 4px 14px rgb(59 130 246 / 0.35)',
                      }}
                    >
                      <Printer className="w-4 h-4" />
                      <span>{isEn ? 'PRINT RECEIPT' : 'IN HÓA ĐƠN NGAY'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
                        setAutoPrintCountdown(null);
                        setPayosModalOpen(false);
                      }}
                      className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isEn ? 'NEXT ORDER' : 'TẠO ĐƠN TIẾP THEO'}</span>
                    </button>
                  </div>
                </div>
              )}

              {payosStatus === 'EXPIRED' && (
                <div className="py-6 flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mb-3">
                    <AlertCircle className="w-9 h-9" />
                  </div>
                  <h4 className="text-lg font-bold text-slate-900 mb-1">{isEn ? 'QR code expired' : 'Mã QR đã hết hạn'}</h4>
                  <p className="text-xs text-slate-500 mb-4 max-w-xs">
                    {isEn
                      ? 'The payment session passed 15 minutes. Please create a new QR code to continue.'
                      : 'Phiên thanh toán quá 15 phút. Bạn vui lòng tạo lại mã QR mới để thanh toán.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPayosModalOpen(false);
                      setIsCheckoutOpen(true);
                    }}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all"
                  >
                    {isEn ? 'Create a new payment code' : 'Tạo lại mã thanh toán'}
                  </button>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            {payosStatus === 'WAITING' && (
              <div className="p-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs">
                {payosData.checkoutUrl && (
                  <a
                    href={payosData.checkoutUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:text-blue-700 font-semibold inline-flex items-center gap-1 text-[11px]"
                  >
                    <span>{isEn ? 'Open PayOS checkout on the web' : 'Mở cổng PayOS trên web'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    stopPayosPolling();
                    setPayosModalOpen(false);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 font-semibold text-xs ml-auto cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Hủy bỏ'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MoMo E-Wallet Payment Realtime Modal ──────────────── */}
      {momoModalOpen && momoData && (
        <div className="fixed inset-0 z-90 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-110 bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100 animate-in zoom-in-95 duration-200 flex flex-col"
            style={{ boxShadow: '0 25px 60px -15px rgba(165, 0, 100, 0.25)' }}
          >
            {/* Header with MoMo Brand styling */}
            <div
              className="px-6 py-4 flex items-center justify-between border-b"
              style={{ background: 'linear-gradient(135deg, #a50064 0%, #d82d8b 100%)' }}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-inner">
                  <Smartphone className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-extrabold text-white text-base leading-tight flex items-center gap-1.5">
                    <span>Ví MoMo</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20 text-white border border-white/30 uppercase tracking-wider">
                      Tự động
                    </span>
                  </h3>
                  <p className="text-xs text-pink-100">Quét mã bằng ứng dụng Ví MoMo</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopMomoPolling();
                  setMomoModalOpen(false);
                }}
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Đóng cửa sổ"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 flex flex-col items-center text-center">
              {momoStatus === 'WAITING' && (
                <>
                  {/* Amount Badge */}
                  <div className="mb-4">
                    <span className="text-xs text-slate-500 font-semibold block mb-0.5">Số tiền thanh toán</span>
                    <span className="text-2xl sm:text-3xl font-black text-pink-600 tracking-tight money">
                      {formatVND(momoData.amount)}
                    </span>
                  </div>

                  {/* QR Code Container - Mã QR Thế hệ 2.0 STOCKPILOT (Sáng rõ nét) */}
                  <div className="relative p-4 bg-white rounded-2xl border-2 border-pink-200 shadow-md mb-3 flex flex-col items-center justify-center">
                    <div className="text-[10px] uppercase tracking-wider font-extrabold text-pink-700 bg-pink-100/70 px-2.5 py-0.5 rounded-full mb-2">
                      QR Thế hệ 2.0 · Mọi Ví Điện Tử & Ngân Hàng
                    </div>

                    <div className="p-2 bg-white rounded-xl shadow-sm border border-slate-100 flex items-center justify-center">
                      <img
                        src={momoData.qrImageUrl || momoData.qrCodeUrl || '/momo-merchant-qr.png'}
                        alt="Mã QR Thế hệ 2.0 MoMo STOCKPILOT"
                        className="w-64 h-64 sm:w-72 sm:h-72 object-contain rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  {/* MoMo Enterprise Transfer Details Card */}
                  <div className="w-full bg-pink-50/50 rounded-2xl p-3 border border-pink-100 text-left space-y-2 text-xs mb-3">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">Đơn vị thụ hưởng:</span>
                      <strong className="text-slate-900 font-bold uppercase">{momoData.businessName || 'STOCKPILOT'}</strong>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">Mã điểm bán (COM-QRC ID):</span>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-pink-700 font-bold font-mono bg-pink-100 px-2 py-0.5 rounded text-xs">
                          {momoData.storeQrId || '4032108'}
                        </strong>
                        <button
                          type="button"
                          onClick={() => handleCopyText('momo_store_id', momoData.storeQrId || '4032108')}
                          className="p-1 hover:bg-pink-100 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                          title="Sao chép COM-QRC ID"
                        >
                          {copiedField === 'momo_store_id' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">Mã đối tác MoMo:</span>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-slate-900 font-bold font-mono">{momoData.partnerCode || ''}</strong>
                        <button
                          type="button"
                          onClick={() => handleCopyText('momo_partner', momoData.partnerCode || '')}
                          className="p-1 hover:bg-pink-100 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                          title="Sao chép Mã đối tác"
                        >
                          {copiedField === 'momo_partner' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-between items-center pt-1.5 border-t border-pink-100">
                      <span className="text-slate-500 font-medium">Mã đơn hàng MoMo:</span>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-slate-900 font-bold font-mono bg-pink-100/50 px-2 py-0.5 rounded text-xs">
                          {momoData.momoOrderId}
                        </strong>
                        <button
                          type="button"
                          onClick={() => handleCopyText('momo_code', momoData.momoOrderId)}
                          className="p-1 hover:bg-pink-100 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                          title="Sao chép mã đơn hàng"
                        >
                          {copiedField === 'momo_code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Realtime Status Banner */}
                  <div className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-pink-50 border border-pink-200/80 text-xs text-pink-700 font-semibold">
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-pink-600 shrink-0" />
                      <span>Đang đợi khách quét trên ứng dụng MoMo...</span>
                    </div>
                    <span className="font-mono text-pink-800 text-[11px]">
                      {Math.floor(momoCountdown / 60)}:{(momoCountdown % 60).toString().padStart(2, '0')}
                    </span>
                  </div>
                </>
              )}

              {momoStatus === 'SUCCESS' && (
                <div className="py-2 flex flex-col items-center animate-in zoom-in-95 duration-300 w-full">
                  {/* Glowing Success Badge */}
                  <div className="relative mb-3 flex items-center justify-center">
                    <div className="absolute w-24 h-24 rounded-full bg-pink-400/20 animate-ping" />
                    <div className="w-20 h-20 rounded-full bg-linear-to-tr from-pink-600 to-rose-500 text-white flex items-center justify-center shadow-lg shadow-pink-500/30">
                      <CheckCircle className="w-11 h-11 stroke-[2.5]" />
                    </div>
                  </div>

                  <h4 className="text-xl font-black text-slate-900 tracking-tight mb-1">
                    ĐÃ NHẬN TIỀN VÍ MOMO!
                  </h4>
                  <p className="text-xs text-slate-500 font-medium mb-3 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-pink-600" />
                    <span>Ví MoMo đã xác nhận giao dịch thành công</span>
                  </p>

                  {/* Giant Received Amount Card */}
                  <div className="w-full p-4 rounded-2xl bg-linear-to-br from-pink-50 via-rose-50/60 to-purple-50 border border-pink-200/80 flex flex-col items-center shadow-xs mb-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-pink-700">
                      Số tiền đã nhận
                    </span>
                    <span className="text-3xl sm:text-4xl font-black text-pink-600 tracking-tight mt-0.5">
                      +{formatVND(momoData.amount || completedReceipt?.total)}
                    </span>
                    <span className="text-[11px] text-pink-800/80 font-medium mt-1">
                      ({completedReceipt?.totalInWords || docSoThanhChu(momoData.amount)})
                    </span>
                  </div>


                  {/* Auto-print Countdown Banner */}
                  {autoPrintCountdown !== null && (
                    <div className="w-full px-3 py-2 rounded-xl bg-pink-50 border border-pink-200 text-pink-700 text-xs font-medium flex items-center justify-between mb-3 animate-pulse">
                      <div className="flex items-center gap-2">
                        <Printer className="w-4 h-4" />
                        <span>Tự động in hóa đơn sau <strong>{autoPrintCountdown} giây</strong>...</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
                          setAutoPrintCountdown(null);
                        }}
                        className="text-[11px] font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                      >
                        Hủy tự in
                      </button>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="w-full flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handlePrintReceipt(completedReceipt)}
                      className="flex-1 py-3 px-4 rounded-xl font-bold text-xs text-white flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                      style={{
                        background: 'linear-gradient(135deg, #a50064 0%, #d82d8b 100%)',
                        boxShadow: '0 4px 14px rgba(165, 0, 100, 0.35)',
                      }}
                    >
                      <Printer className="w-4 h-4" />
                      <span>IN HÓA ĐƠN NGAY</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
                        setAutoPrintCountdown(null);
                        setMomoModalOpen(false);
                      }}
                      className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>TẠO ĐƠN TIẾP THEO</span>
                    </button>
                  </div>
                </div>
              )}

              {momoStatus === 'EXPIRED' && (
                <div className="py-6 flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mb-3">
                    <AlertCircle className="w-9 h-9" />
                  </div>
                  <h4 className="text-lg font-bold text-slate-900 mb-1">Mã QR MoMo đã hết hạn</h4>
                  <p className="text-xs text-slate-500 mb-4 max-w-xs">
                    Phiên thanh toán quá 15 phút. Bạn vui lòng tạo lại mã QR MoMo mới.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMomoModalOpen(false);
                      setIsCheckoutOpen(true);
                    }}
                    className="px-5 py-2.5 bg-pink-600 hover:bg-pink-700 text-white text-xs font-bold rounded-xl transition-all"
                  >
                    Tạo lại mã thanh toán MoMo
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Cash Payment Success Modal ──────────────────────── */}
      {cashSuccessModalOpen && cashSuccessData && (
        <div className="fixed inset-0 z-90 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-110 bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100 animate-in zoom-in-95 duration-200 flex flex-col"
            style={{ boxShadow: '0 25px 60px -15px rgba(16, 185, 129, 0.25)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 flex items-center justify-between border-b border-emerald-100 bg-emerald-50/80">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-sm shadow-xs">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm leading-tight">
                    {isEn ? 'Cash payment' : 'Thanh toán Tiền mặt'}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono">{isEn ? 'Order' : 'Đơn'} #{cashSuccessData.orderNumber}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
                  setAutoPrintCountdown(null);
                  setCashSuccessModalOpen(false);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 flex flex-col items-center text-center">
              <div className="relative mb-3 flex items-center justify-center">
                <div className="absolute w-24 h-24 rounded-full bg-emerald-400/20 animate-ping" />
                <div className="w-20 h-20 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30">
                  <CheckCircle className="w-11 h-11 stroke-[2.5]" />
                </div>
              </div>

              <h4 className="text-xl font-black text-slate-900 tracking-tight mb-1">
                {isEn ? 'PAYMENT SUCCESSFUL!' : 'THANH TOÁN THÀNH CÔNG!'}
              </h4>
              <p className="text-xs text-slate-500 font-medium mb-3 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>{isEn ? 'Revenue recorded & stock updated' : 'Đã ghi nhận doanh thu & cập nhật tồn kho'}</span>
              </p>

              {/* Amount and Change Due Card */}
              <div className="w-full p-4 rounded-2xl bg-linear-to-br from-emerald-50 via-teal-50/60 to-amber-50/40 border border-emerald-200/80 text-left space-y-2 mb-3 shadow-xs">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-600">{isEn ? 'Order total:' : 'Tổng tiền hàng:'}</span>
                  <span className="text-sm font-bold text-slate-900">{formatVND(cashSuccessData.total)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-600">{isEn ? 'Cash received:' : 'Tiền khách đưa:'}</span>
                  <span className="text-sm font-semibold text-slate-700">{formatVND(cashSuccessData.amountGiven)}</span>
                </div>
                <div className="pt-2 border-t border-emerald-200 flex justify-between items-center">
                  <span className="text-xs font-bold text-amber-900">{isEn ? 'CHANGE DUE:' : 'TIỀN THỐI LẠI KHÁCH:'}</span>
                  <span className="text-xl font-black text-amber-700">{formatVND(cashSuccessData.changeDue)}</span>
                </div>
              </div>


              {/* Auto-print Countdown */}
              {autoPrintCountdown !== null && (
                <div className="w-full px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs font-medium flex items-center justify-between mb-3 animate-pulse">
                  <div className="flex items-center gap-2">
                    <Printer className="w-4 h-4" />
                    {isEn ? (<span>Auto-printing receipt in <strong>{autoPrintCountdown}s</strong>...</span>) : (<span>Tự động in hóa đơn sau <strong>{autoPrintCountdown} giây</strong>...</span>)}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
                      setAutoPrintCountdown(null);
                    }}
                    className="text-[11px] font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                  >
                    {isEn ? 'Cancel auto-print' : 'Hủy tự in'}
                  </button>
                </div>
              )}

              {/* Action Buttons */}
              <div className="w-full flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handlePrintReceipt(completedReceipt)}
                  className="flex-1 py-3 px-4 rounded-xl font-bold text-xs text-white flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                  style={{
                    background: 'linear-gradient(135deg, hsl(217 91% 52%) 0%, hsl(224 76% 48%) 100%)',
                    boxShadow: '0 4px 14px rgb(59 130 246 / 0.35)',
                  }}
                >
                  <Printer className="w-4 h-4" />
                  <span>{isEn ? 'PRINT RECEIPT' : 'IN HÓA ĐƠN NGAY'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (autoPrintTimerRef.current) clearInterval(autoPrintTimerRef.current);
                    setAutoPrintCountdown(null);
                    setCashSuccessModalOpen(false);
                  }}
                  className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isEn ? 'NEXT ORDER' : 'TẠO ĐƠN TIẾP THEO'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

