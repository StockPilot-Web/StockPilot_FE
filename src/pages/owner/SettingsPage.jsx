/* === SettingsPage.jsx === */

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Settings, Store, Bell, Shield, Save, RefreshCw,
  CreditCard, Eye, EyeOff,
  Lock, Mail, X,
  Building2, Package, TrendingUp, Percent,
  AlertTriangle, Loader2, User,
  Users, UserPlus, Plus, Upload, Trash2,
} from 'lucide-react';
import { useToast } from '../../components/common/Toast';
import { useAuthStore } from '../../components/store/authStore';
import { useTranslation } from '../../i18n/useTranslation';
import { uploadImageToCloudinary } from '../../services/uploadService';
import { StockPilotAILogo } from '../../components/common/StockPilotAILogo';
import { formatDateVN } from '../../utils/formatters';
import {
  apiGetDecisionConfig,
  apiUpdateDecisionConfig,
  apiGetNotificationSettings,
  apiUpdateNotificationSettings,
  apiUpdateStoreProfile,
  apiChangePassword,
} from '../../services/analyticsService';
import { apiClient } from '../../lib/apiClient';
import { StoreDataExportPanel } from '../../components/settings/StoreDataExportPanel';
import { PayOSSettingsPanel } from '../../components/settings/PayOSSettingsPanel';
import { Database } from 'lucide-react';

/* ─── Inline CSS ─── */
const CSS = `
.st-root { width:100%; min-width:0; box-sizing:border-box; font-family:var(--font-ui); }
.st-header {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  padding: 18px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  box-shadow: 0 1px 3px rgba(0,0,0,.03), 0 4px 12px -2px rgba(15,23,42,.03);
  flex-wrap: wrap;
}
.st-header-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}
.st-header-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: #f0f9ff;
  border: 1px solid #bae6fd;
  color: #0284c7;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.st-header-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 3px;
}
.st-header h1 {
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.3px;
}
.st-header p {
  font-size: 12.5px;
  color: #64748b;
  margin: 0;
  font-weight: 500;
}
.st-store-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #0284c7;
  border-radius: 99px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 700;
}
.st-user-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  flex-shrink: 0;
}
.st-user-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
  color: #ffffff;
  font-weight: 800;
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 2px 5px rgba(2, 132, 199, .2);
}
.st-user-meta {
  display: flex;
  flex-direction: column;
}
.st-user-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.st-user-name {
  font-size: 13px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.2;
}
.st-role-badge {
  font-size: 10px;
  font-weight: 700;
  color: #0284c7;
  background: #e0f2fe;
  border: 1px solid #bae6fd;
  border-radius: 4px;
  padding: 1px 5px;
}
.st-user-email {
  font-size: 11px;
  color: #64748b;
  font-weight: 500;
  margin-top: 2px;
}
.st-tab-bar { display:flex; border-bottom:2px solid #e2e8f0; gap:0; overflow-x:auto; scrollbar-width:none; }
.st-tab-bar::-webkit-scrollbar { display:none; }
.st-tab {
  padding:11px 18px; font-size:13px; font-weight:700;
  border-bottom:2.5px solid transparent; margin-bottom:-2px;
  cursor:pointer; transition:all .18s; color:#64748b;
  display:flex; align-items:center; gap:7px; background:none;
  border-top:none; border-left:none; border-right:none;
  white-space:nowrap; flex-shrink:0;
}
.st-tab.active { border-bottom-color:#0ea5e9; color:#0284c7; }
.st-tab:hover:not(.active) { color:#0f172a; border-bottom-color:#cbd5e1; }
.st-tab-select { display:none; }
.st-setup-cta {
  display:flex; align-items:center; justify-content:space-between; gap:12px;
  padding:12px 14px; border:1px solid #bae6fd; border-radius:14px;
  background:linear-gradient(135deg,#f0f9ff,#ffffff); color:#075985;
}
.st-setup-cta-copy { min-width:0; }
.st-setup-cta-title { font-size:13px; font-weight:800; color:#0c4a6e; }
.st-setup-cta-desc { font-size:11px; line-height:1.45; color:#0369a1; margin-top:2px; }
.st-setup-cta-btn { min-height:40px; padding:8px 12px; border-radius:10px; border:1px solid #0284c7; background:#0284c7; color:#fff; font-size:12px; font-weight:800; white-space:nowrap; }
.st-setup-cta-btn:hover { background:#0369a1; }
.st-tab:focus-visible,
.st-btn-primary:focus-visible,
.st-btn-secondary:focus-visible,
.st-btn-danger:focus-visible,
.st-eye-btn:focus-visible { outline:3px solid rgba(14,165,233,.45); outline-offset:2px; }
.st-card {
  background:#fff; border:1px solid #edf2f7; border-radius:18px;
  box-shadow:0 2px 8px rgba(0,0,0,.035);
}
.st-section-title {
  font-size:14px; font-weight:800; color:#0f172a;
  display:flex; align-items:center; gap:8px; margin-bottom:4px;
}
.st-section-desc { font-size:12px; color:#64748b; font-weight:500; }
.st-label { font-size:12px; font-weight:700; color:#374151; display:block; margin-bottom:6px; }
.st-input {
  width:100%; min-height:44px; padding:10px 14px; border:1.5px solid #e2e8f0;
  border-radius:12px; font-size:13px; background:#f8fafc;
  transition:border-color .18s,box-shadow .18s; box-sizing:border-box;
  color:#0f172a; font-family:inherit;
}
.st-input:focus { outline:none; border-color:#38bdf8; box-shadow:0 0 0 3px rgba(56,189,248,.15); background:#fff; }
.st-input:disabled { background:#f1f5f9; color:#94a3b8; cursor:not-allowed; }
.st-input-wrap { position:relative; }
.st-input-wrap .st-input { padding-right:42px; }
.st-eye-btn {
  position:absolute; right:13px; top:50%; transform:translateY(-50%);
  background:none; border:none; cursor:pointer; color:#94a3b8;
  display:flex; align-items:center; justify-content:center; width:44px; height:44px; padding:0;
}
.st-eye-btn:hover { color:#0284c7; }
.st-btn-primary {
  display:inline-flex; align-items:center; gap:7px;
  padding:10px 22px; border-radius:12px;
  background:linear-gradient(135deg,#38bdf8,#0284c7);
  color:#fff; font-size:13px; font-weight:700;
  cursor:pointer; border:none; transition:all .2s;
  box-shadow:0 4px 14px rgba(2,132,199,.3);
}
.st-btn-primary:hover { transform:translateY(-1px); box-shadow:0 6px 20px rgba(2,132,199,.4); }
.st-btn-primary:disabled { opacity:.55; cursor:not-allowed; transform:none; }
.st-btn-secondary {
  display:inline-flex; align-items:center; gap:6px;
  padding:9px 18px; border-radius:12px;
  background:#fff; border:1.5px solid #e2e8f0;
  color:#374151; font-size:13px; font-weight:700;
  cursor:pointer; transition:all .2s;
}
.st-btn-secondary:hover { border-color:#38bdf8; color:#0284c7; background:#f0f9ff; }
.st-btn-danger {
  display:inline-flex; align-items:center; gap:6px;
  padding:9px 18px; border-radius:12px;
  background:#fff; border:1.5px solid #fca5a5;
  color:#dc2626; font-size:13px; font-weight:700;
  cursor:pointer; transition:all .2s;
}
.st-btn-danger:hover { background:#fef2f2; border-color:#ef4444; }
.st-range {
  -webkit-appearance:none; appearance:none;
  width:100%; height:6px; border-radius:99px;
  outline:none; cursor:pointer;
}
.st-range::-webkit-slider-thumb {
  -webkit-appearance:none; appearance:none;
  width:18px; height:18px; border-radius:50%;
  background:#0284c7; cursor:pointer; border:2px solid #fff;
  box-shadow:0 2px 6px rgba(2,132,199,.4);
}
.st-range::-moz-range-thumb {
  width:18px; height:18px; border-radius:50%;
  background:#0284c7; cursor:pointer; border:2px solid #fff;
  box-shadow:0 2px 6px rgba(2,132,199,.4); border-style:solid;
}
.st-toggle-wrapper {
  display:flex; align-items:center; justify-content:space-between;
  padding:14px 16px; border:1.5px solid #e2e8f0; border-radius:14px;
  background:#fafbfc; cursor:pointer; transition:all .18s;
}
.st-toggle-wrapper:hover { border-color:#7dd3fc; background:#f0f9ff; }
.st-toggle-track {
  width:44px; height:24px; border-radius:99px; transition:background .2s;
  position:relative; flex-shrink:0;
}
.st-toggle-track.on { background:#0284c7; }
.st-toggle-track.off { background:#cbd5e1; }
.st-toggle-thumb {
  position:absolute; top:3px; width:18px; height:18px;
  border-radius:50%; background:#fff; transition:left .2s;
  box-shadow:0 2px 5px rgba(0,0,0,.2);
}
.st-toggle-track.on .st-toggle-thumb { left:23px; }
.st-toggle-track.off .st-toggle-thumb { left:3px; }
.st-kpi-card {
  background:#fff; border:1px solid #edf2f7; border-radius:14px;
  padding:12px 16px; display:flex; align-items:center; gap:12px;
}
.st-info-box {
  display:flex; gap:10px; padding:12px 14px; border-radius:12px;
  border:1px solid #bae6fd; background:#f0f9ff;
  font-size:12px; color:#0369a1; font-weight:500;
}
.st-warn-box {
  display:flex; gap:10px; padding:12px 14px; border-radius:12px;
  border:1px solid #fde68a; background:#fffbeb;
  font-size:12px; color:#92400e; font-weight:500;
}
@media (max-width: 640px) {
  .st-header { padding:16px; border-radius:14px; align-items:flex-start; }
  .st-header-left { align-items:flex-start; gap:10px; }
  .st-header-icon { width:40px; height:40px; }
  .st-header h1 { font-size:17px; }
  .st-header p { font-size:12px; line-height:1.5; }
  .st-user-card { width:100%; flex-basis:100%; }
  .st-tab-bar { display:none; }
  .st-tab-select-label { display:block; }
  .st-tab-select { display:block; width:100%; min-height:44px; padding:10px 12px; border:1px solid #cbd5e1; border-radius:12px; background:#fff; color:#0f172a; font:700 13px var(--font-ui); }
  .st-setup-cta { align-items:flex-start; }
  .st-setup-cta-btn { min-width:104px; }
}
@keyframes st-spin { from { transform:rotate(0deg); } to { transform:rotate(360deg); } }
.st-spinning { animation:st-spin .8s linear infinite; display:inline-block; }
@keyframes st-fadeIn { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
.st-fade { animation:st-fadeIn .2s ease; }
`;

function SliderField({ label, value, min, max, unit, desc, onChange }) {
  const pct = Math.round(((value - min) / (max - min)) * 100);
  const trackBg = `linear-gradient(to right, #bae6fd, #0284c7 ${pct}%, #e2e8f0 ${pct}%)`;
  return (
    <div>
      <label className="st-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{label}</span>
        <span style={{ color: '#0369a1', fontWeight: 900, fontSize: 13 }}>{value}{unit}</span>
      </label>
      <input
        type="range" min={min} max={max} value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="st-range"
        style={{ background: trackBg }}
      />
      {desc && <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 4, fontWeight: 500 }}>{desc}</p>}
    </div>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <button type="button" aria-label={label} aria-pressed={checked} onClick={e => { e.stopPropagation(); onChange(!checked); }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className={`st-toggle-track ${checked ? 'on' : 'off'}`}>
        <div className="st-toggle-thumb" />
      </div>
    </button>
  );
}

const SETTINGS_TABS = ['store', 'engine', 'payment', 'notifications', 'account', 'data'];

export function SettingsPage() {
  const { toast } = useToast();
  const { user, fetchMe } = useAuthStore();
  const { language } = useTranslation();
  const isEn = language === 'en';

  // ?tab=payment (from POS, the onboarding guide or the dashboard notice) opens that section directly.
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(() => (SETTINGS_TABS.includes(requestedTab) ? requestedTab : 'store'));
  useEffect(() => {
    if (SETTINGS_TABS.includes(requestedTab)) setActiveTab(requestedTab);
  }, [requestedTab]);
  const [saving, setSaving] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [storeName, setStoreName] = useState('');
  const [storePhone, setStorePhone] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storeCode, setStoreCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [salesWindow, setSalesWindow] = useState(7);
  const [minDOI, setMinDOI] = useState(3);
  const [maxDOI, setMaxDOI] = useState(30);
  const [slowDays, setSlowDays] = useState(60);
  const [minMargin, setMinMargin] = useState(20);
  const [maxPriceChange, setMaxPriceChange] = useState(30);
  const [engineDirty, setEngineDirty] = useState(false);

  const [notif, setNotif] = useState({
    criticalStockout: true, aiPriceSuggestion: true,
    slowMoving: false, dailySalesReport: true, overstockAlert: true,
  });

  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Staff management state for Shop Owner
  const [staffList, setStaffList] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [isAddStaffModalOpen, setIsAddStaffModalOpen] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [updatingStaffId, setUpdatingStaffId] = useState(null);

  useEffect(() => {
    if (user) {
      setStoreName(user.storeName || user.store?.name || '');
      setStoreCode(user.storeCode || user.store?.code || '');
      setStorePhone(user.store?.phone || '');
      setStoreAddress(user.store?.address || '');
      setFullName(user.fullName || user.name || '');
      setAvatarUrl(user.avatarUrl || '');
    }
  }, [user]);

  // Saving sends all six fields: only allow it once the store's saved values are loaded,
  // otherwise a failed load would overwrite them with the defaults shown on screen.
  const [engineLoaded, setEngineLoaded] = useState(false);
  useEffect(() => {
    apiGetDecisionConfig().then(cfg => {
      setEngineLoaded(true);
      if (!cfg) return;
      setSalesWindow(cfg.leadTimeDays ?? 7);
      setMinDOI(cfg.safetyDays ?? 3);
      setMaxDOI(cfg.targetCoverageDays ?? 30);
      setSlowDays(cfg.slowMovingDays ?? 60);
      setMinMargin(cfg.minimumMarginPct != null ? Math.round(cfg.minimumMarginPct * 100) : 20);
      setMaxPriceChange(cfg.maxMarkdownPct != null ? Math.round(cfg.maxMarkdownPct * 100) : 30);
      setEngineDirty(false);
    }).catch((err) => {
      toast({
        title: isEn ? 'Could not load engine parameters' : 'Không tải được tham số Decision Engine',
        description: err?.response?.data?.error?.message || (isEn ? 'Reload the page before saving.' : 'Vui lòng tải lại trang trước khi lưu.'),
        type: 'error',
      });
    });
  }, []);

  useEffect(() => {
    apiGetNotificationSettings().then(cfg => {
      if (cfg) setNotif(prev => ({ ...prev, ...cfg }));
    }).catch(() => {});
  }, []);

  const fetchStaff = async () => {
    if (user?.role !== 'SHOP_OWNER' && user?.role !== 'ADMIN') return;
    setLoadingStaff(true);
    try {
      const res = await apiClient.get('/users');
      const items = res.data?.items || res.data?.data || [];
      setStaffList(items);
    } catch (err) {
      console.error('Failed to load staff list', err);
    } finally {
      setLoadingStaff(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'account') {
      fetchStaff();
    }
  }, [activeTab]);

  const handleToggleStaffStatus = async (staff) => {
    setUpdatingStaffId(staff.id);
    try {
      const nextStatus = !staff.isActive;
      await apiClient.patch(`/users/${staff.id}`, { isActive: nextStatus });
      toast({
        title: nextStatus ? (isEn ? 'Account Unlocked' : 'Đã mở khóa tài khoản') : (isEn ? 'Account Locked' : 'Đã khóa tài khoản nhân viên'),
        description: isEn
          ? `Account ${staff.email} has been ${nextStatus ? 'activated' : 'locked and session revoked'}.`
          : `Tài khoản ${staff.email} đã được ${nextStatus ? 'kích hoạt' : 'khóa thành công và thu hồi phiên đăng nhập'}.`,
        type: nextStatus ? 'success' : 'info',
      });
      await fetchStaff();
    } catch (err) {
      toast({
        title: isEn ? 'Failed to update status' : 'Lỗi cập nhật trạng thái',
        description: err?.response?.data?.error?.message || err?.message,
        type: 'error',
      });
    } finally {
      setUpdatingStaffId(null);
    }
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (!newStaffName.trim() || !newStaffEmail.trim() || !newStaffPassword) {
      toast({ title: isEn ? 'Missing Information' : 'Thiếu thông tin', description: isEn ? 'Please enter staff full name, email and initial password.' : 'Vui lòng nhập họ tên, email và mật khẩu khởi tạo.', type: 'error' });
      return;
    }
    if (newStaffPassword.length < 6) {
      toast({ title: isEn ? 'Password Too Short' : 'Mật khẩu quá ngắn', description: isEn ? 'Password must be at least 6 characters.' : 'Mật khẩu phải có tối thiểu 6 ký tự.', type: 'error' });
      return;
    }
    setCreatingStaff(true);
    try {
      await apiClient.post('/users', {
        fullName: newStaffName.trim(),
        email: newStaffEmail.toLowerCase().trim(),
        password: newStaffPassword,
      });
      toast({
        title: isEn ? 'Staff Created Successfully' : 'Tạo tài khoản nhân viên thành công',
        description: isEn
          ? `Staff account ${newStaffEmail} granted WAREHOUSE_STAFF role.`
          : `Nhân viên ${newStaffEmail} đã được cấp vai trò WAREHOUSE_STAFF cho cửa hàng của bạn.`,
        type: 'success',
      });
      setNewStaffName('');
      setNewStaffEmail('');
      setNewStaffPassword('');
      setIsAddStaffModalOpen(false);
      await fetchStaff();
    } catch (err) {
      toast({
        title: isEn ? 'Failed to Create Staff' : 'Lỗi tạo nhân viên',
        description: err?.response?.data?.error?.message || err?.message,
        type: 'error',
      });
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleSettingsAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const url = await uploadImageToCloudinary(file);
      setAvatarUrl(url);
    } catch (err) {
      toast({ title: isEn ? 'Upload Failed' : 'Tải ảnh thất bại', description: err?.message, type: 'error' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast({ title: isEn ? 'Missing Name' : 'Thiếu họ tên', description: isEn ? 'Please enter your full name.' : 'Vui lòng nhập họ tên.', type: 'error' });
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await apiUpdateMe({
        fullName: fullName.trim(),
        avatarUrl: avatarUrl.trim() || null,
        phone: storePhone.trim() || undefined,
      });
      useAuthStore.setState((state) => ({
        user: {
          ...state.user,
          fullName: updated.fullName,
          name: updated.fullName,
          avatarUrl: updated.avatarUrl ?? null,
        },
      }));
      window.dispatchEvent(new Event('stockpilot_profile_updated'));
      toast({ title: isEn ? 'Profile Updated' : 'Cập nhật thành công', description: isEn ? 'Your profile has been saved.' : 'Hồ sơ của bạn đã được cập nhật.', type: 'success' });
      if (fetchMe) fetchMe();
    } catch (err) {
      toast({ title: isEn ? 'Update Failed' : 'Lỗi cập nhật', description: err?.response?.data?.error?.message || err?.message, type: 'error' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveStore = async (e) => {
    e.preventDefault();
    if (!storeName.trim()) {
      toast({ title: isEn ? 'Missing Information' : 'Thiếu thông tin', description: isEn ? 'Please enter store name.' : 'Vui lòng nhập tên cửa hàng.', type: 'error' });
      return;
    }
    setSaving(true);
    try {
      await apiUpdateStoreProfile({ storeName: storeName.trim(), phone: storePhone.trim(), address: storeAddress.trim() });
      toast({ title: isEn ? 'Saved' : 'Đã lưu', description: isEn ? 'Store profile updated successfully.' : 'Thông tin cửa hàng đã được cập nhật thành công.', type: 'success' });
      if (fetchMe) fetchMe();
    } catch (err) {
      toast({ title: isEn ? 'Save Failed' : 'Lỗi lưu dữ liệu', description: err?.response?.data?.error?.message || (isEn ? 'Could not save store info.' : 'Không thể lưu thông tin cửa hàng.'), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEngine = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiUpdateDecisionConfig({
        leadTimeDays: salesWindow,
        safetyDays: minDOI,
        targetCoverageDays: maxDOI,
        slowMovingDays: slowDays,
        minimumMarginPct: minMargin / 100,
        maxMarkdownPct: maxPriceChange / 100,
      });
      setEngineDirty(false);
      toast({ title: isEn ? 'Engine Parameters Saved' : 'Đã lưu tham số', description: isEn ? 'Alerts and price suggestions will be recalculated in a moment.' : 'Cảnh báo và gợi ý giá sẽ được tính lại trong giây lát.', type: 'success' });
    } catch (err) {
      toast({ title: isEn ? 'Save Failed' : 'Lỗi lưu tham số', description: err?.response?.data?.error?.message || (isEn ? 'Could not save parameters.' : 'Không thể lưu tham số.'), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  // Same values as the backend defaults (DEFAULT_ENGINE_CONFIG).
  const handleResetEngine = () => {
    setSalesWindow(7);
    setMinDOI(3);
    setMaxDOI(30);
    setSlowDays(60);
    setMinMargin(20);
    setMaxPriceChange(30);
    setEngineDirty(true);
  };

  const eChange = (setter) => (val) => {
    setter(val);
    setEngineDirty(true);
  };

  const handleSaveNotif = async () => {
    setSaving(true);
    try {
      await apiUpdateNotificationSettings(notif);
      toast({ title: isEn ? 'Saved' : 'Đã lưu', description: isEn ? 'Notification settings updated.' : 'Cài đặt nhận thông báo đã được lưu thành công.', type: 'success' });
    } catch  {
      toast({ title: isEn ? 'Error' : 'Lỗi', description: isEn ? 'Could not save notifications.' : 'Không thể lưu cài đặt thông báo.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!oldPwd || !newPwd || !confirmPwd) {
      toast({ title: isEn ? 'Missing Information' : 'Thiếu thông tin', description: isEn ? 'Please fill in all password fields.' : 'Vui lòng điền đầy đủ các trường mật khẩu.', type: 'error' });
      return;
    }
    if (newPwd !== confirmPwd) {
      toast({ title: isEn ? 'Mismatch' : 'Mật khẩu không khớp', description: isEn ? 'New password and confirmation do not match.' : 'Mật khẩu mới và xác nhận mật khẩu không giống nhau.', type: 'error' });
      return;
    }
    if (newPwd.length < 8) {
      toast({ title: isEn ? 'Too Short' : 'Mật khẩu quá ngắn', description: isEn ? 'Password must be at least 8 characters.' : 'Mật khẩu mới phải có ít nhất 8 ký tự.', type: 'error' });
      return;
    }
    setSaving(true);
    try {
      await apiChangePassword({ oldPassword: oldPwd, newPassword: newPwd });
      setOldPwd('');
      setNewPwd('');
      setConfirmPwd('');
      toast({ title: isEn ? 'Password Changed' : 'Đổi mật khẩu thành công', description: isEn ? 'Password updated. Please use new password next login.' : 'Mật khẩu của bạn đã được cập nhật. Hãy dùng mật khẩu mới từ lần đăng nhập sau.', type: 'success' });
    } catch (err) {
      toast({ title: isEn ? 'Change Password Failed' : 'Đổi mật khẩu thất bại', description: err?.response?.data?.error?.message || (isEn ? 'Current password is incorrect.' : 'Mật khẩu hiện tại không đúng hoặc có lỗi xảy ra.'), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const TABS = [
    { id: 'store', label: isEn ? 'Store Profile' : 'Thông tin cửa hàng', icon: <Store size={14} /> },
    { id: 'engine', label: isEn ? 'Decision Engine' : 'Decision Engine', icon: <Settings size={14} /> },
    { id: 'payment', label: isEn ? 'Payment Gateway' : 'Thanh toán', icon: <CreditCard size={14} /> },
    { id: 'notifications', label: isEn ? 'Notifications' : 'Thông báo', icon: <Bell size={14} /> },
    { id: 'account', label: isEn ? 'Account & Security' : 'Tài khoản & Bảo mật', icon: <Shield size={14} /> },
    { id: 'data', label: isEn ? 'Data Export' : 'Dữ liệu', icon: <Database size={14} /> },
  ];

  const pwdStr = newPwd.length === 0 ? 0 : newPwd.length < 8 ? 1 : newPwd.length < 12 ? 2 : 3;
  const pwdColors = ['#e2e8f0', '#ef4444', '#f59e0b', '#059669'];
  const pwdLabels = ['', isEn ? 'Weak' : 'Yếu', isEn ? 'Medium' : 'Trung bình', isEn ? 'Strong' : 'Mạnh'];

  return (
    <>
      <style>{CSS}</style>
      <div className="st-root" style={{ maxWidth: 920, margin: '0 auto', paddingBottom: 48, display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* Hero Header */}
        <div className="st-header page-hero">
          <div className="st-header-left">
            <div className="st-header-icon">
              <Settings size={22} />
            </div>
            <div>
              <div className="st-header-title-row">
                <h1>{isEn ? 'System Settings' : 'Cài đặt hệ thống'}</h1>
              </div>
              <p>
                {isEn
                  ? 'Manage store profile, AI Decision Engine parameters, payment gateway and account security.'
                  : 'Quản lý hồ sơ cửa hàng, tham số AI Decision Engine, cổng thanh toán và bảo mật tài khoản.'}
              </p>
            </div>
          </div>

          <div className="st-user-card">
            <div className="st-user-avatar" style={{ overflow: 'hidden' }}>
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt={user?.name || 'Avatar'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                (user?.name || user?.email || 'U')
                  .trim()
                  .split(/\s+/)
                  .slice(-2)
                  .map(w => w[0].toUpperCase())
                  .join('') || 'U'
              )}
            </div>
            <div className="st-user-meta">
              <div className="st-user-name-row">
                <span className="st-user-name">{user?.name || (isEn ? 'Store Owner' : 'Chủ cửa hàng')}</span>
                <span className="st-role-badge">
                  {user?.role === 'ADMIN' ? (isEn ? 'Admin' : 'Quản trị') : (isEn ? 'Store Owner' : 'Chủ shop')}
                </span>
              </div>
              <span className="st-user-email">{user?.email || '—'}</span>
            </div>
          </div>
        </div>

        {activeTab !== 'payment' && (
          <div className="st-setup-cta">
            <div className="st-setup-cta-copy">
              <div className="st-setup-cta-title">{isEn ? 'Accept QR payments faster' : 'Kết nối tài khoản thanh toán nhanh hơn'}</div>
              <div className="st-setup-cta-desc">{isEn ? 'Connect PayOS once and let POS confirm VietQR payments automatically.' : 'Kết nối PayOS một lần để POS tự xác nhận thanh toán VietQR.'}</div>
            </div>
            <button type="button" className="st-setup-cta-btn" onClick={() => setActiveTab('payment')}>
              {isEn ? 'Connect now' : 'Kết nối ngay'}
            </button>
          </div>
        )}

        {/* Tab Bar */}
        <div className="st-tab-bar" role="tablist" aria-label={isEn ? 'Settings sections' : 'Các mục cài đặt'}>
          {TABS.map(t => (
            <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} className={`st-tab ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
              {t.icon}{t.label}
            </button>
          ))}
        </div>
        <label className="st-tab-select-label" htmlFor="settings-section-select">
          <span className="sr-only">{isEn ? 'Settings section' : 'Mục cài đặt'}</span>
          <select id="settings-section-select" className="st-tab-select" value={activeTab} onChange={e => setActiveTab(e.target.value)}>
            {TABS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>

        {/* STORE TAB */}
        {activeTab === 'store' && (
          <div className="st-fade">
            <form onSubmit={handleSaveStore}>
              <div className="st-card" style={{ padding: 26 }}>
                <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
                  <div className="st-section-title"><Store size={16} color="#0284c7" /> {isEn ? 'Store Profile' : 'Hồ sơ cửa hàng'}</div>
                  <div className="st-section-desc">{isEn ? 'Information displayed on invoices, receipts, and system interfaces.' : 'Thông tin hiển thị trên hóa đơn và toàn bộ giao diện hệ thống.'}</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 18 }}>
                  <div>
                    <label className="st-label" htmlFor="settings-store-name">{isEn ? 'Store Name' : 'Tên cửa hàng'}</label>
                    <input id="settings-store-name" name="storeName" autoComplete="organization" className="st-input" value={storeName} onChange={e => setStoreName(e.target.value)} placeholder={isEn ? "Minh Phat Grocery…" : "Tạp hóa Minh Phát…"} required />
                  </div>
                  <div>
                    <label className="st-label" htmlFor="settings-store-phone">{isEn ? 'Phone / Hotline' : 'Số điện thoại / Hotline'}</label>
                    <input id="settings-store-phone" name="phone" autoComplete="tel" type="tel" className="st-input" value={storePhone} onChange={e => setStorePhone(e.target.value)} placeholder="0908 123 456…" />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label className="st-label" htmlFor="settings-store-address">{isEn ? 'Main Warehouse Address' : 'Địa chỉ kho hàng chính'}</label>
                    <input id="settings-store-address" name="streetAddress" autoComplete="street-address" className="st-input" value={storeAddress} onChange={e => setStoreAddress(e.target.value)} placeholder={isEn ? "Address, street, ward, city…" : "Số nhà, đường, phường, quận, thành phố…"} />
                  </div>
                  <div>
                    <label className="st-label" htmlFor="settings-store-code">{isEn ? 'Store Code (immutable)' : 'Mã cửa hàng (không thể thay đổi)'}</label>
                    <input id="settings-store-code" name="storeCode" className="st-input" value={storeCode} disabled />
                  </div>
                  <div>
                    <label className="st-label" htmlFor="settings-currency">{isEn ? 'Currency' : 'Đơn vị tiền tệ'}</label>
                    <input id="settings-currency" name="currency" className="st-input" value="VND (₫)" disabled />
                  </div>
                  <div>
                    <label className="st-label" htmlFor="settings-timezone">{isEn ? 'System Timezone' : 'Múi giờ hệ thống'}</label>
                    <input id="settings-timezone" name="timezone" className="st-input" value="Asia/Ho_Chi_Minh (GMT+7)" disabled />
                  </div>
                </div>
                <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="st-btn-primary" disabled={saving}>
                    {saving ? <Loader2 size={14} className="st-spinning" /> : <Save size={14} />} {isEn ? 'Save Store Profile' : 'Lưu thông tin cửa hàng'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* ENGINE TAB */}
        {activeTab === 'engine' && (
          <div className="st-fade">
            <form onSubmit={handleSaveEngine}>
              <div className="st-card" style={{ padding: 26 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div className="st-section-title"><StockPilotAILogo size="xs" /> {isEn ? 'AI Decision Engine Parameters' : 'Tham số AI Decision Engine'}</div>
                    <div className="st-section-desc">{isEn ? 'Fine-tune threshold levels affecting inventory risk alerts and pricing algorithms.' : 'Điều chỉnh các ngưỡng ảnh hưởng trực tiếp đến cảnh báo tồn kho và đề xuất giá bán.'}</div>
                  </div>
                  <button type="button" onClick={handleResetEngine} className="st-btn-secondary" style={{ fontSize: 12, padding: '7px 14px' }}>
                    <RefreshCw size={13} /> {isEn ? 'Defaults' : 'Mặc định'}
                  </button>
                </div>
                {engineDirty && (
                  <div className="st-warn-box" style={{ marginBottom: 20 }}>
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{isEn ? 'You have unsaved changes. Click Save Parameters to apply.' : 'Bạn có thay đổi chưa được lưu. Nhấn Lưu cấu hình để áp dụng.'}</span>
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 26 }}>
                  <SliderField
                    label={isEn ? "Supplier lead time" : "Thời gian nhà cung cấp giao hàng"}
                    value={salesWindow}
                    min={3}
                    max={30}
                    unit={isEn ? " days" : " ngày"}
                    desc={isEn ? "Days from placing a purchase order until goods arrive. Used for the reorder point." : "Số ngày từ lúc đặt hàng đến khi hàng về kho. Dùng để tính điểm đặt hàng lại."}
                    onChange={eChange(setSalesWindow)}
                  />
                  <SliderField
                    label={isEn ? "Safety stock days" : "Số ngày tồn kho dự phòng"}
                    value={minDOI}
                    min={1}
                    max={10}
                    unit={isEn ? " days" : " ngày"}
                    desc={isEn ? "Extra cover on top of the lead time. Stock covering less than (lead time + these days) raises the stockout risk." : "Dự phòng thêm ngoài thời gian giao hàng. Tồn kho đủ bán ít hơn (thời gian giao hàng + số ngày này) thì rủi ro hết hàng tăng."}
                    onChange={eChange(setMinDOI)}
                  />
                  <SliderField
                    label={isEn ? "Target days of stock" : "Số ngày tồn kho mục tiêu"}
                    value={maxDOI}
                    min={20}
                    max={90}
                    unit={isEn ? " days" : " ngày"}
                    desc={isEn ? "Reorder quantities aim for this many days of sales; stock covering more days starts to count as overstock (markdown above 1.5×)." : "Lượng nhập gợi ý nhắm đủ bán số ngày này; tồn kho vượt mức này bắt đầu tính là ứ đọng (gợi ý giảm giá khi vượt 1,5 lần)."}
                    onChange={eChange(setMaxDOI)}
                  />
                  <SliderField
                    label={isEn ? "Slow-Moving Threshold (Days without sale)" : "Số ngày không bán để coi là bán chậm"}
                    value={slowDays}
                    min={7}
                    max={60}
                    unit={isEn ? " days" : " ngày"}
                    desc={isEn ? "System recommends clearance markdown when no sales in this duration." : "Hệ thống đề xuất xả hàng khi không có đơn trong khoảng thời gian này."}
                    onChange={eChange(setSlowDays)}
                  />
                  <SliderField
                    label={isEn ? "Minimum Safety Margin (Min Margin)" : "Biên lợi nhuận an toàn tối thiểu (Min Margin)"}
                    value={minMargin}
                    min={5}
                    max={30}
                    unit="%"
                    desc={isEn ? "AI recommended price will never fall below this threshold." : "Giá gợi ý từ AI không bao giờ thấp hơn ngưỡng này."}
                    onChange={eChange(setMinMargin)}
                  />
                  <SliderField
                    label={isEn ? "Maximum markdown per suggestion" : "Mức giảm giá tối đa mỗi lần gợi ý"}
                    value={maxPriceChange}
                    min={5}
                    max={30}
                    unit="%"
                    desc={isEn ? "Largest price cut one suggestion may propose, to avoid price shock." : "Mức giảm giá lớn nhất một lần gợi ý được đề xuất, tránh gây sốc giá."}
                    onChange={eChange(setMaxPriceChange)}
                  />
                </div>
                <div style={{ marginTop: 22, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {[
                    { l: isEn ? 'Lead time' : 'Giao hàng', v: `${salesWindow} ${isEn ? 'days' : 'ngày'}` },
                    { l: isEn ? 'Safety' : 'Dự phòng', v: `${minDOI} ${isEn ? 'days' : 'ngày'}` },
                    { l: isEn ? 'Target stock' : 'Tồn mục tiêu', v: `${maxDOI} ${isEn ? 'days' : 'ngày'}` },
                    { l: isEn ? 'Slow' : 'Bán chậm', v: `${slowDays} ${isEn ? 'days' : 'ngày'}` },
                    { l: isEn ? 'Min margin' : 'Lãi tối thiểu', v: `${minMargin}%` },
                    { l: isEn ? 'Max markdown' : 'Giảm tối đa', v: `${maxPriceChange}%` },
                  ].map(ch => (
                    <span key={ch.l} style={{ padding: '4px 12px', borderRadius: 99, fontSize: 11, fontWeight: 800, background: '#eff6ff', color: '#0369a1', border: '1px solid #bae6fd' }}>
                      {ch.l}: {ch.v}
                    </span>
                  ))}
                </div>
                <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="st-btn-primary" disabled={saving || !engineDirty || !engineLoaded}>
                    {saving ? <Loader2 size={14} className="st-spinning" /> : <Save size={14} />} {isEn ? 'Save Engine Parameters' : 'Lưu cấu hình tham số'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* PAYMENT TAB */}
        {activeTab === 'payment' && (
          <div className="st-fade">
            <PayOSSettingsPanel />
          </div>
        )}

        {/* NOTIFICATIONS TAB */}
        {activeTab === 'notifications' && (
          <div className="st-fade">
            <div className="st-card" style={{ padding: 26 }}>
              <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
                <div className="st-section-title"><Bell size={16} color="#7c3aed" /> {isEn ? 'Alert Notification Channels' : 'Cấu hình kênh nhận cảnh báo'}</div>
                <div className="st-section-desc">{isEn ? 'Choose system trigger events to receive alerts.' : 'Chọn các sự kiện cần nhận thông báo trong hệ thống.'}</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  {
                    key: 'criticalStockout',
                    label: isEn ? 'Critical Stockout Alerts' : 'Cảnh báo hết hàng nguy cơ cao',
                    desc: isEn ? 'Immediate alert when product stock reaches 0 or DOI < 2 days.' : 'Gửi thông báo ngay khi sản phẩm chạm mức 0 hoặc DOI < 2 ngày.',
                    icon: <AlertTriangle size={16} color="#dc2626" />,
                    bg: '#fef2f2',
                    border: '#fca5a5'
                  },
                  {
                    key: 'aiPriceSuggestion',
                    label: isEn ? 'AI Pricing Suggestions' : 'Gợi ý giá mới từ AI Decision Engine',
                    desc: isEn ? 'Daily notification when new price recommendations are ready for review.' : 'Thông báo hàng ngày khi có đề xuất giá mới cần phê duyệt.',
                    icon: <StockPilotAILogo size="xs" />,
                    bg: '#faf5ff',
                    border: '#c4b5fd'
                  },
                  {
                    key: 'overstockAlert',
                    label: isEn ? 'Overstock & Tied Capital Alerts' : 'Cảnh báo tồn kho ứ đọng',
                    desc: isEn ? 'Notify when stock exceeds configured Overstock DOI limit.' : 'Thông báo khi sản phẩm vượt ngưỡng Overstock DOI đã thiết lập.',
                    icon: <Package size={16} color="#d97706" />,
                    bg: '#fffbeb',
                    border: '#fde68a'
                  },
                  {
                    key: 'slowMoving',
                    label: isEn ? 'Slow-Moving Goods Weekly Digest' : 'Cảnh báo hàng bán chậm (Slow-moving)',
                    desc: isEn ? 'Weekly summary of slow-moving inventory tying up capital.' : 'Tổng hợp hàng tuần các mặt hàng đọng vốn lâu ngày.',
                    icon: <TrendingUp size={16} color="#64748b" />,
                    bg: '#f8fafc',
                    border: '#e2e8f0'
                  },
                  {
                    key: 'dailySalesReport',
                    label: isEn ? 'End-of-Day Sales Report' : 'Báo cáo doanh số cuối ngày',
                    desc: isEn ? 'Automated summary of revenue and orders sent every evening at 22:00.' : 'Tự động gửi thống kê doanh thu và đơn hàng mỗi 22:00 tối.',
                    icon: <Percent size={16} color="#0284c7" />,
                    bg: '#eff6ff',
                    border: '#bae6fd'
                  },
                ].map(item => (
                  <div key={item.key} className="st-toggle-wrapper" onClick={() => setNotif(p => ({ ...p, [item.key]: !p[item.key] }))}>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      <div style={{ width: 38, height: 38, borderRadius: 10, background: item.bg, border: `1px solid ${item.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
                        {item.icon}
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{item.label}</div>
                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{item.desc}</div>
                      </div>
                    </div>
                    <Toggle label={item.label} checked={notif[item.key]} onChange={v => setNotif(p => ({ ...p, [item.key]: v }))} />
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="st-btn-primary" onClick={handleSaveNotif} disabled={saving}>
                  {saving ? <Loader2 size={14} className="st-spinning" /> : <Save size={14} />} {isEn ? 'Save Notification Settings' : 'Lưu cài đặt thông báo'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ACCOUNT TAB */}
        {activeTab === 'data' && <StoreDataExportPanel isEn={isEn} />}

        {activeTab === 'account' && (
          <div className="st-fade" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="st-card" style={{ padding: 22 }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(135deg,#0284c7,#0369a1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 900, color: '#fff', flexShrink: 0, overflow: 'hidden' }}>
                  {(avatarUrl || user?.avatarUrl) ? (
                    <img src={avatarUrl || user?.avatarUrl} alt={user?.name || 'Avatar'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    (user?.name || user?.email || 'U')[0].toUpperCase()
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontSize: 17, fontWeight: 900, color: '#0f172a' }}>{user?.name || user?.fullName || '—'}</div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 4, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                    <span><Mail size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{user?.email || '—'}</span>
                    <span>
                      <Shield size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
                      {{
                        ADMIN: isEn ? 'Administrator' : 'Quản trị viên',
                        SHOP_OWNER: isEn ? 'Store Owner' : 'Chủ cửa hàng',
                        WAREHOUSE_STAFF: isEn ? 'Warehouse Staff' : 'Nhân viên kho',
                      }[user?.role] || user?.role || '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Form chỉnh sửa thông tin cá nhân */}
            <div className="st-card" style={{ padding: 26 }}>
              <div style={{ marginBottom: 18, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
                <div className="st-section-title"><User size={16} color="#0284c7" /> {isEn ? 'Personal Information' : 'Thông tin cá nhân'}</div>
                <div className="st-section-desc">{isEn ? 'Update full name displayed across system.' : 'Cập nhật họ tên hiển thị trong toàn bộ hoạt động của hệ thống.'}</div>
              </div>
              <form onSubmit={handleUpdateProfile}>
                <div style={{ marginBottom: 16, maxWidth: 600 }}>
                  <label className="st-label">{isEn ? 'Profile Photo' : 'Ảnh đại diện'}</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', borderRadius: 14, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'linear-gradient(135deg,#2563eb,#4f46e5)', color: '#fff', fontWeight: 800, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                      {avatarUrl ? (
                        <img src={avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        (fullName || user?.email || 'U')[0].toUpperCase()
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 10, background: '#fff', border: '1px solid #cbd5e1', fontSize: 12, fontWeight: 700, color: '#334155', cursor: uploadingAvatar ? 'not-allowed' : 'pointer' }}>
                          {uploadingAvatar ? <Loader2 size={13} className="st-spinning" /> : <Upload size={13} color="#2563eb" />}
                          <span>{uploadingAvatar ? (isEn ? 'Uploading...' : 'Đang tải...') : (isEn ? 'Upload Photo' : 'Tải ảnh lên')}</span>
                          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={handleSettingsAvatarUpload} disabled={uploadingAvatar} style={{ display: 'none' }} />
                        </label>
                        {avatarUrl && (
                          <button type="button" onClick={() => setAvatarUrl('')} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 10, background: '#fff', border: '1px solid #fecdd3', fontSize: 12, fontWeight: 700, color: '#e11d48', cursor: 'pointer' }}>
                            <Trash2 size={13} /> {isEn ? 'Remove' : 'Xóa ảnh'}
                          </button>
                        )}
                      </div>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>{isEn ? 'JPG, PNG or WEBP up to 10MB.' : 'Hỗ trợ JPG, PNG, WEBP tối đa 10MB.'}</span>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16, maxWidth: 600 }}>
                  <div>
                    <label className="st-label" htmlFor="settings-full-name">{isEn ? 'Full Name' : 'Họ và tên'}</label>
                    <input id="settings-full-name" name="fullName" autoComplete="name" className="st-input" value={fullName} onChange={e => setFullName(e.target.value)} placeholder={isEn ? "Enter your full name…" : "Nhập họ và tên của bạn…"} required />
                  </div>
                  <div>
                    <label className="st-label" htmlFor="settings-account-email">{isEn ? 'Account Email (immutable)' : 'Email tài khoản (không thể đổi)'}</label>
                    <input id="settings-account-email" name="email" autoComplete="email" type="email" className="st-input" value={user?.email || ''} disabled />
                  </div>
                </div>
                <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="st-btn-primary" disabled={savingProfile}>
                    {savingProfile ? <Loader2 size={14} className="st-spinning" /> : <Save size={14} />} {isEn ? 'Save Name' : 'Lưu họ tên'}
                  </button>
                </div>
              </form>
            </div>

            <div className="st-card" style={{ padding: 22 }}>
              <div className="st-section-title" style={{ marginBottom: 14 }}><Shield size={16} color="#0284c7" /> {isEn ? 'Active Session & Credentials' : 'Phiên đăng nhập & Thông tin tài khoản'}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
                {[
                  {
                    label: isEn ? 'Role' : 'Vai trò',
                    value: {
                      ADMIN: isEn ? 'Administrator' : 'Quản trị viên',
                      SHOP_OWNER: isEn ? 'Store Owner' : 'Chủ cửa hàng',
                      WAREHOUSE_STAFF: isEn ? 'Staff' : 'Nhân viên kho',
                    }[user?.role] || user?.role || '—',
                    icon: <Shield size={14} color="#7c3aed" />
                  },
                  { label: isEn ? 'Store' : 'Cửa hàng', value: user?.storeName || user?.store?.name || '—', icon: <Store size={14} color="#0284c7" /> },
                  { label: isEn ? 'Store Code' : 'Mã cửa hàng', value: user?.storeCode || user?.store?.code || '—', icon: <Building2 size={14} color="#059669" /> },
                  { label: 'Email', value: user?.email || '—', icon: <Mail size={14} color="#f59e0b" /> },
                ].map((item, i) => (
                  <div key={i} className="st-kpi-card">
                    <div style={{ width: 34, height: 34, borderRadius: 10, background: '#f8fafc', border: '1px solid #edf2f7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {item.icon}
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em' }}>{item.label}</div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginTop: 2, wordBreak: 'break-all' }}>{item.value}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quản lý tài khoản nhân viên nội bộ của cửa hàng (Chỉ Chủ Shop & Admin) */}
            {(user?.role === 'SHOP_OWNER' || user?.role === 'ADMIN') && (
              <div className="st-card" style={{ padding: 26 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, paddingBottom: 16, borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div className="st-section-title"><Users size={16} color="#0284c7" /> {isEn ? 'Store Staff Management (WAREHOUSE_STAFF)' : 'Quản lý nhân viên cửa hàng (WAREHOUSE_STAFF)'}</div>
                    <div className="st-section-desc">{isEn ? 'Store owners can create and manage cashier/warehouse staff accounts directly.' : 'Chủ shop chủ động Tạo & Khóa tài khoản nhân viên kho/thu ngân thuộc cửa hàng của mình, không phụ thuộc Admin hệ thống.'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddStaffModalOpen(true)}
                    className="st-btn-primary"
                    style={{ fontSize: 12, padding: '8px 16px' }}
                  >
                    <Plus size={14} /> {isEn ? '+ Add New Staff' : 'Thêm nhân viên mới'}
                  </button>
                </div>

                {loadingStaff ? (
                  <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <Loader2 size={16} className="st-spinning" /> {isEn ? 'Loading store staff members...' : 'Đang tải danh sách nhân viên cửa hàng...'}
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, textAlign: 'left' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '.05em' }}>
                          <th style={{ padding: '10px 12px' }}>{isEn ? 'Staff' : 'Nhân viên'}</th>
                          <th style={{ padding: '10px 12px' }}>{isEn ? 'Role' : 'Vai trò'}</th>
                          <th style={{ padding: '10px 12px' }}>{isEn ? 'Status' : 'Trạng thái'}</th>
                          <th style={{ padding: '10px 12px' }}>{isEn ? 'Created At' : 'Ngày tạo'}</th>
                          <th style={{ padding: '10px 12px', textAlign: 'right' }}>{isEn ? 'Actions' : 'Thao tác'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {staffList.filter(u => u.role === 'WAREHOUSE_STAFF' || u.role === 'SHOP_OWNER').length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ padding: '24px 12px', textAlign: 'center', color: '#94a3b8' }}>
                              {isEn ? 'No staff members created yet. Click "+ Add New Staff" above to start!' : 'Chưa có tài khoản nhân viên nào được tạo cho cửa hàng này. Bấm nút "Thêm nhân viên mới" ở trên để bắt đầu!'}
                            </td>
                          </tr>
                        ) : (
                          staffList.map((member) => (
                            <tr key={member.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '12px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <div style={{
                                    width: 32, height: 32, borderRadius: '50%',
                                    background: member.role === 'WAREHOUSE_STAFF' ? '#ecfdf5' : '#eff6ff',
                                    border: member.role === 'WAREHOUSE_STAFF' ? '1px solid #a7f3d0' : '1px solid #bfdbfe',
                                    color: member.role === 'WAREHOUSE_STAFF' ? '#059669' : '#0284c7',
                                    fontWeight: 800, fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden'
                                  }}>
                                    {member.avatarUrl ? (
                                      <img src={member.avatarUrl} alt={member.fullName || 'Avatar'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    ) : (
                                      (member.fullName || member.email || 'U')[0].toUpperCase()
                                    )}
                                  </div>
                                  <div>
                                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{member.fullName || (isEn ? 'Staff' : 'Nhân viên')}</div>
                                    <div style={{ fontSize: 11, color: '#64748b' }}>{member.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td style={{ padding: '12px' }}>
                                <span style={{
                                  display: 'inline-flex', alignItems: 'center', gap: 4,
                                  padding: '2px 8px', borderRadius: 99, fontSize: 11, fontWeight: 700,
                                  background: member.role === 'WAREHOUSE_STAFF' ? '#f0fdf4' : '#eff6ff',
                                  color: member.role === 'WAREHOUSE_STAFF' ? '#166534' : '#1d4ed8',
                                  border: member.role === 'WAREHOUSE_STAFF' ? '1px solid #bbf7d0' : '1px solid #bfdbfe',
                                }}>
                                  {member.role === 'WAREHOUSE_STAFF' ? (isEn ? 'Staff / Cashier' : 'Nhân viên kho / Thu ngân') : (isEn ? 'Store Owner' : 'Chủ shop')}
                                </span>
                              </td>
                              <td style={{ padding: '12px' }}>
                                <span style={{
                                  display: 'inline-flex', alignItems: 'center', gap: 5,
                                  padding: '2px 8px', borderRadius: 99, fontSize: 11, fontWeight: 700,
                                  background: member.isActive ? '#f0fdf4' : '#fef2f2',
                                  color: member.isActive ? '#15803d' : '#b91c1c',
                                  border: member.isActive ? '1px solid #bbf7d0' : '1px solid #fecaca',
                                }}>
                                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: member.isActive ? '#22c55e' : '#ef4444' }} />
                                  {member.isActive ? (isEn ? 'Active' : 'Đang hoạt động') : (isEn ? 'Locked' : 'Đã khóa')}
                                </span>
                              </td>
                              <td style={{ padding: '12px', color: '#64748b', fontSize: 11 }}>
                                {formatDateVN(member.createdAt)}
                              </td>
                              <td style={{ padding: '12px', textAlign: 'right' }}>
                                {member.role === 'WAREHOUSE_STAFF' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStaffStatus(member)}
                                    disabled={updatingStaffId === member.id}
                                    style={{
                                      padding: '5px 12px', borderRadius: 8, fontSize: 11, fontWeight: 700,
                                      cursor: 'pointer', transition: 'all .15s',
                                      border: member.isActive ? '1px solid #fca5a5' : '1px solid #86efac',
                                      background: member.isActive ? '#fff' : '#f0fdf4',
                                      color: member.isActive ? '#dc2626' : '#15803d',
                                    }}
                                  >
                                    {updatingStaffId === member.id ? (
                                      <Loader2 size={12} className="st-spinning" />
                                    ) : member.isActive ? (
                                      isEn ? 'Lock Account' : 'Khóa tài khoản'
                                    ) : (
                                      isEn ? 'Unlock' : 'Mở khóa'
                                    )}
                                  </button>
                                ) : (
                                  <span style={{ color: '#94a3b8', fontSize: 11, fontStyle: 'italic' }}>{isEn ? 'Primary Account' : 'Tài khoản chính'}</span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="st-card" style={{ padding: 26 }}>
              <div style={{ marginBottom: 18, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
                <div className="st-section-title"><Lock size={16} color="#dc2626" /> {isEn ? 'Change Password' : 'Đổi mật khẩu'}</div>
                <div className="st-section-desc">{isEn ? 'Use a strong password with at least 8 characters to protect your account.' : 'Sử dụng mật khẩu mạnh với ít nhất 8 ký tự để bảo vệ tài khoản.'}</div>
              </div>
              <form onSubmit={handleChangePassword}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 440 }}>
                  <div>
                    <label className="st-label" htmlFor="settings-current-password">{isEn ? 'Current Password' : 'Mật khẩu hiện tại'}</label>
                    <div className="st-input-wrap">
                      <input id="settings-current-password" name="currentPassword" className="st-input" type={showOld ? 'text' : 'password'} value={oldPwd} onChange={e => setOldPwd(e.target.value)} placeholder={isEn ? "Enter current password…" : "Nhập mật khẩu hiện tại…"} autoComplete="current-password" />
                      <button type="button" className="st-eye-btn" aria-label={showOld ? (isEn ? 'Hide current password' : 'Ẩn mật khẩu hiện tại') : (isEn ? 'Show current password' : 'Hiện mật khẩu hiện tại')} onClick={() => setShowOld(v => !v)}>{showOld ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button>
                    </div>
                  </div>
                  <div>
                    <label className="st-label" htmlFor="settings-new-password">{isEn ? 'New Password' : 'Mật khẩu mới'}</label>
                    <div className="st-input-wrap">
                      <input id="settings-new-password" name="newPassword" className="st-input" type={showNew ? 'text' : 'password'} value={newPwd} onChange={e => setNewPwd(e.target.value)} placeholder={isEn ? "Minimum 8 characters…" : "Tối thiểu 8 ký tự…"} autoComplete="new-password" />
                      <button type="button" className="st-eye-btn" aria-label={showNew ? (isEn ? 'Hide new password' : 'Ẩn mật khẩu mới') : (isEn ? 'Show new password' : 'Hiện mật khẩu mới')} onClick={() => setShowNew(v => !v)}>{showNew ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button>
                    </div>
                    {newPwd && (
                      <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {[1, 2, 3].map(i => <div key={i} style={{ flex: 1, height: 4, borderRadius: 99, background: pwdStr >= i ? pwdColors[pwdStr] : '#e2e8f0', transition: 'background .25s' }} />)}
                        <span style={{ fontSize: 11, fontWeight: 700, color: pwdColors[pwdStr], flexShrink: 0, minWidth: 60 }}>{pwdLabels[pwdStr]}</span>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="st-label" htmlFor="settings-confirm-password">{isEn ? 'Confirm New Password' : 'Xác nhận mật khẩu mới'}</label>
                    <div className="st-input-wrap">
                      <input id="settings-confirm-password" name="confirmPassword" className="st-input" type={showConfirm ? 'text' : 'password'} value={confirmPwd} onChange={e => setConfirmPwd(e.target.value)} placeholder={isEn ? "Re-enter new password…" : "Nhập lại mật khẩu mới…"} autoComplete="new-password" style={confirmPwd && newPwd !== confirmPwd ? { borderColor: '#ef4444' } : {}} />
                      <button type="button" className="st-eye-btn" aria-label={showConfirm ? (isEn ? 'Hide confirmation password' : 'Ẩn mật khẩu xác nhận') : (isEn ? 'Show confirmation password' : 'Hiện mật khẩu xác nhận')} onClick={() => setShowConfirm(v => !v)}>{showConfirm ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button>
                    </div>
                    {confirmPwd && newPwd !== confirmPwd && <p style={{ color: '#dc2626', fontSize: 11, marginTop: 5, fontWeight: 600 }}>{isEn ? '⚠ Passwords do not match' : '⚠ Mật khẩu không khớp'}</p>}
                  </div>
                </div>
                <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="st-btn-primary" disabled={saving}>
                    {saving ? <Loader2 size={14} className="st-spinning" /> : <Lock size={14} />} {isEn ? 'Change Password' : 'Đổi mật khẩu'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Thêm nhân viên mới */}
        {isAddStaffModalOpen && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 460, boxShadow: '0 20px 40px -10px rgba(0,0,0,0.2)', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: '#eff6ff', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <UserPlus size={18} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>{isEn ? 'Create Staff Account' : 'Tạo tài khoản Nhân viên'}</h3>
                    <p style={{ margin: 0, fontSize: 11.5, color: '#64748b' }}>{isEn ? 'Assign Warehouse Staff / Cashier permissions' : 'Phân quyền Nhân viên kho / Thu ngân cho cửa hàng'}</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={isEn ? 'Close create staff dialog' : 'Đóng hộp thoại tạo nhân viên'}
                  onClick={() => setIsAddStaffModalOpen(false)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: 4 }}
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateStaff} style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label className="st-label" htmlFor="settings-new-staff-name">{isEn ? 'Staff Full Name' : 'Họ và tên nhân viên'}</label>
                  <input
                    id="settings-new-staff-name"
                    name="staffName"
                    autoComplete="name"
                    className="st-input"
                    value={newStaffName}
                    onChange={e => setNewStaffName(e.target.value)}
                    placeholder={isEn ? "E.g.: John Doe…" : "Ví dụ: Nguyễn Văn Kho…"}
                    required
                  />
                </div>

                <div>
                  <label className="st-label" htmlFor="settings-new-staff-email">{isEn ? 'Login Email' : 'Email đăng nhập'}</label>
                  <input
                    id="settings-new-staff-email"
                    name="staffEmail"
                    autoComplete="email"
                    className="st-input"
                    type="email"
                    value={newStaffEmail}
                    onChange={e => setNewStaffEmail(e.target.value)}
                    placeholder="nhanvien@cuahang.vn"
                    required
                  />
                </div>

                <div>
                  <label className="st-label" htmlFor="settings-new-staff-password">{isEn ? 'Initial Password' : 'Mật khẩu khởi tạo'}</label>
                  <input
                    id="settings-new-staff-password"
                    name="staffPassword"
                    autoComplete="new-password"
                    className="st-input"
                    type="password"
                    value={newStaffPassword}
                    onChange={e => setNewStaffPassword(e.target.value)}
                    placeholder={isEn ? "Minimum 6 characters…" : "Tối thiểu 6 ký tự…"}
                    required
                  />
                </div>

                <div className="st-info-box" style={{ marginTop: 4 }}>
                  <span>{isEn ? 'New account will automatically receive WAREHOUSE_STAFF permissions for your store. Staff can log in immediately for POS checkout and inventory operations.' : 'Tài khoản mới sẽ tự động được gán quyền WAREHOUSE_STAFF thuộc cửa hàng của bạn. Nhân viên có thể đăng nhập ngay để bán hàng POS và quản lý kho vận.'}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12, paddingTop: 16, borderTop: '1px solid #f1f5f9' }}>
                  <button
                    type="button"
                    onClick={() => setIsAddStaffModalOpen(false)}
                    className="st-btn-secondary"
                  >
                    {isEn ? 'Cancel' : 'Hủy bỏ'}
                  </button>
                  <button
                    type="submit"
                    className="st-btn-primary"
                    disabled={creatingStaff}
                  >
                    {creatingStaff ? <Loader2 size={14} className="st-spinning" /> : <UserPlus size={14} />} {isEn ? 'Create Staff' : 'Tạo nhân viên'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </>
  );
}
