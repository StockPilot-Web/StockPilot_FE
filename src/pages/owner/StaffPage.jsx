import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Users, UserPlus, Search, Trash2, CheckCircle2, X, AlertTriangle, Loader2,
  ShoppingBag, DollarSign, Eye, EyeOff, FileSpreadsheet,
  Trophy, Filter, ChevronLeft, ChevronRight, Check, Shield, Calendar, Upload
} from 'lucide-react';
import { apiGetStaffList, apiCreateStaff, apiUpdateStaff, apiDeleteStaff } from '../../services/staffService';
import { uploadImageToCloudinary } from '../../services/uploadService';
import { useAuthStore } from '../../components/store/authStore';
import { useTranslation } from '../../i18n/useTranslation';
import { useToast } from '../../components/common/Toast';
import { cn } from '../../components/lib/utils';
import { useEnterSearch } from '../../hooks/useEnterSearch';
import { formatVND, formatDateVN } from '../../utils/formatters';
import { ErrorState } from '../../components/common/StandardUI';

function getStaffInitials(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function StaffPage() {
  const { language } = useTranslation();
  const isEn = language === 'en';
  const { toast } = useToast();

  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const { draft: searchDraft, query: searchQuery, setDraft: setSearchDraft, apply: applySearch, clear: clearSearch } = useEnterSearch();
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'locked'
  const [roleFilter, setRoleFilter] = useState('all'); // 'all' | 'SHOP_OWNER' | 'STAFF'

  // Selected staff for Right Drawer/Panel
  const [selectedStaff, setSelectedStaff] = useState(null);

  // Right Panel State
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [panelMode, setPanelMode] = useState('edit'); // 'edit' | 'add'
  const [panelTab, setPanelTab] = useState('general'); // 'general' | 'performance'

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [showEditPassword, setShowEditPassword] = useState(false);

  // Add form state
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addAvatar, setAddAvatar] = useState('');
  const [addPassword, setAddPassword] = useState('');
  const [addIsActive, setAddIsActive] = useState(true);
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const editAvatarInputRef = useRef(null);
  const addAvatarInputRef = useRef(null);

  // Delete confirmation modal state
  const [deletingStaff, setDeletingStaff] = useState(null);

  // Submitting state
  const [submitting, setSubmitting] = useState(false);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const fetchStaff = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const data = await apiGetStaffList();
      const list = Array.isArray(data) ? [...data].sort((a, b) => (a.id || 0) - (b.id || 0)) : [];
      setStaffList(list);

      setSelectedStaff((prev) => {
        if (list.length === 0) return null;
        if (prev) {
          const found = list.find((s) => s.id === prev.id);
          if (found) return found;
        }
        const firstStaff = list.find((s) => s.role !== 'SHOP_OWNER') || list[0];
        return firstStaff;
      });
    } catch (err) {
      console.error('Failed to load staff list:', err);
      const errMsg = err?.response?.data?.error?.message || err?.message || (isEn ? 'Failed to load staff list' : 'Không thể tải danh sách nhân viên');
      setFetchError(errMsg);
      toast({
        type: 'error',
        title: isEn ? 'Failed to load staff' : 'Lỗi tải danh sách nhân viên',
        message: errMsg,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStaff();
    const onProfileUpdated = () => fetchStaff();
    window.addEventListener('stockpilot_profile_updated', onProfileUpdated);
    return () => window.removeEventListener('stockpilot_profile_updated', onProfileUpdated);
  }, []);

  // Sync edit form whenever selectedStaff changes
  useEffect(() => {
    if (selectedStaff) {
      setEditName(selectedStaff.fullName || '');
      setEditEmail(selectedStaff.email || '');
      setEditAvatar(selectedStaff.avatarUrl || '');
      setEditPassword('');
      setEditIsActive(Boolean(selectedStaff.isActive));
      setShowEditPassword(false);
    }
  }, [selectedStaff]);

  const handleSelectStaff = (staff) => {
    setSelectedStaff(staff);
    setPanelMode('edit');
    setIsPanelOpen(true);
  };

  const handleOpenAddMode = () => {
    setAddName('');
    setAddEmail('');
    setAddAvatar('');
    setAddPassword('');
    setAddIsActive(true);
    setShowAddPassword(false);
    setPanelMode('add');
    setIsPanelOpen(true);
  };

  const handleStaffAvatarUpload = async (file, target) => {
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const url = await uploadImageToCloudinary(file);
      if (target === 'edit') setEditAvatar(url);
      else setAddAvatar(url);
    } catch (err) {
      toast({
        type: 'error',
        title: isEn ? 'Upload failed' : 'Tải ảnh thất bại',
        message: err?.message || (isEn ? 'Could not upload photo.' : 'Không thể tải ảnh lên.'),
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleClosePanel = () => {
    setIsPanelOpen(false);
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (!addName.trim()) {
      toast({ type: 'error', title: isEn ? 'Missing information' : 'Thiếu thông tin', message: isEn ? 'Please enter staff full name.' : 'Vui lòng nhập họ và tên nhân viên.' });
      return;
    }
    if (!addEmail.trim() || !addEmail.includes('@')) {
      toast({ type: 'error', title: isEn ? 'Invalid email' : 'Email không hợp lệ', message: isEn ? 'Please enter a valid email address.' : 'Vui lòng nhập địa chỉ email hợp lệ.' });
      return;
    }
    if (!addPassword || addPassword.length < 6) {
      toast({ type: 'error', title: isEn ? 'Weak password' : 'Mật khẩu yếu', message: isEn ? 'Password must be at least 6 characters.' : 'Mật khẩu phải có tối thiểu 6 ký tự.' });
      return;
    }

    setSubmitting(true);
    try {
      let created = await apiCreateStaff({
        fullName: addName.trim(),
        email: addEmail.trim(),
        password: addPassword,
        ...(addAvatar.trim() ? { avatarUrl: addAvatar.trim() } : {}),
      });

      if (!addIsActive && created?.id) {
        created = await apiUpdateStaff(created.id, { isActive: false });
      }

      toast({
        type: 'success',
        title: isEn ? 'Staff created' : 'Thêm nhân viên thành công',
        message: isEn
          ? `Staff account ${created.fullName} has been created.`
          : `Đã tạo tài khoản nhân viên ${created.fullName} thành công.`,
      });

      await fetchStaff();
      setSelectedStaff(created);
      setPanelMode('edit');
      setPanelTab('general');
    } catch (err) {
      console.error('Failed to create staff:', err);
      toast({
        type: 'error',
        title: isEn ? 'Creation failed' : 'Thêm nhân viên thất bại',
        message: err?.response?.data?.error?.message || err?.message || 'Error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStaff = async (e) => {
    e.preventDefault();
    if (!selectedStaff) return;

    if (!editName.trim()) {
      toast({ type: 'error', title: isEn ? 'Missing information' : 'Thiếu thông tin', message: isEn ? 'Please enter full name.' : 'Vui lòng nhập họ và tên.' });
      return;
    }

    if (!editEmail.trim() || !editEmail.includes('@')) {
      toast({ type: 'error', title: isEn ? 'Invalid email' : 'Email không hợp lệ', message: isEn ? 'Please enter a valid email address.' : 'Vui lòng nhập email hợp lệ.' });
      return;
    }

    if (editPassword && editPassword.trim().length > 0 && editPassword.trim().length < 6) {
      toast({
        type: 'error',
        title: isEn ? 'Password too short' : 'Mật khẩu quá ngắn',
        message: isEn ? 'The new password needs at least 6 characters.' : 'Mật khẩu mới cần ít nhất 6 ký tự.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        fullName: editName.trim(),
        email: editEmail.trim(),
        avatarUrl: editAvatar.trim() || null,
        isActive: editIsActive,
      };

      if (editPassword && editPassword.trim().length >= 6) {
        payload.password = editPassword.trim();
      }

      const updated = await apiUpdateStaff(selectedStaff.id, payload);
      const authUser = useAuthStore.getState().user;
      if (authUser && Number(authUser.id) === Number(selectedStaff.id)) {
        useAuthStore.setState((state) => ({
          user: {
            ...state.user,
            fullName: updated.fullName,
            name: updated.fullName,
            avatarUrl: updated.avatarUrl ?? null,
          },
        }));
      }

      toast({
        type: 'success',
        title: isEn ? 'Updated successfully' : 'Cập nhật thành công',
        message: isEn
          ? `Staff ${updated.fullName} has been updated.`
          : `Đã cập nhật thông tin nhân viên ${updated.fullName}.`,
      });

      await fetchStaff();
      setSelectedStaff(updated);
    } catch (err) {
      console.error('Failed to update staff:', err);
      toast({
        type: 'error',
        title: isEn ? 'Update failed' : 'Cập nhật thất bại',
        message: err?.response?.data?.error?.message || err?.message || 'Error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingStaff) return;

    setSubmitting(true);
    try {
      await apiDeleteStaff(deletingStaff.id);
      toast({
        type: 'success',
        title: isEn ? 'Staff deleted' : 'Xóa nhân viên thành công',
        message: isEn
          ? `Staff ${deletingStaff.fullName} has been deleted.`
          : `Đã xóa tài khoản nhân viên ${deletingStaff.fullName}.`,
      });

      const deletedId = deletingStaff.id;
      setDeletingStaff(null);
      await fetchStaff();

      if (selectedStaff?.id === deletedId) {
        setSelectedStaff(null);
      }
    } catch (err) {
      console.error('Failed to delete staff:', err);
      toast({
        type: 'error',
        title: isEn ? 'Deletion failed' : 'Xóa nhân viên thất bại',
        message: err?.response?.data?.error?.message || err?.message || 'Error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Export to Excel / CSV format
  const handleExportExcel = () => {
    try {
      const headers = ['Mã NV', 'Họ và tên', 'Email', 'Vai trò', 'Trạng thái', 'Đơn hoàn thành', 'Tiền đã thanh toán (VNĐ)', 'Ngày tham gia'];
      const rows = staffList.map((s) => [
        `NV-${String(s.id).padStart(3, '0')}`,
        `"${(s.fullName || '').replace(/"/g, '""')}"`,
        `"${(s.email || '').replace(/"/g, '""')}"`,
        s.role === 'SHOP_OWNER' ? (isEn ? 'Store Owner' : 'Chủ shop') : (isEn ? 'Staff' : 'Nhân viên'),
        s.isActive ? (isEn ? 'Active' : 'Hoạt động') : (isEn ? 'Locked' : 'Tạm khóa'),
        s.completedOrdersCount || 0,
        s.totalAmountPaid || 0,
        s.createdAt ? formatDateVN(s.createdAt) : '',
      ]);

      const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `danh_sach_nhan_vien_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast({
        type: 'success',
        title: isEn ? 'Export completed' : 'Xuất file thành công',
        message: isEn ? 'Staff list exported to CSV/Excel.' : 'Đã xuất danh sách nhân viên thành file Excel/CSV thành công.',
      });
    } catch (e) {
      console.error('Export error:', e);
      toast({
        type: 'error',
        title: isEn ? 'Export failed' : 'Xuất file thất bại',
        message: isEn ? 'Could not generate CSV file.' : 'Không thể xuất danh sách nhân viên.',
      });
    }
  };

  const formatStaffId = (id) => `NV-${String(id || 1).padStart(3, '0')}`;

  // Filtered and searched staff list
  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      if (statusFilter === 'active' && !s.isActive) return false;
      if (statusFilter === 'locked' && s.isActive) return false;

      if (roleFilter === 'SHOP_OWNER' && s.role !== 'SHOP_OWNER') return false;
      if (roleFilter === 'STAFF' && s.role === 'SHOP_OWNER') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const idStr = formatStaffId(s.id).toLowerCase();
        const matchName = (s.fullName || '').toLowerCase().includes(q);
        const matchEmail = (s.email || '').toLowerCase().includes(q);
        const matchId = idStr.includes(q);
        if (!matchName && !matchEmail && !matchId) return false;
      }

      return true;
    });
  }, [staffList, statusFilter, roleFilter, searchQuery]);

  // Paginated list
  const totalPages = Math.ceil(filteredStaff.length / pageSize) || 1;
  const paginatedStaff = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredStaff.slice(start, start + pageSize);
  }, [filteredStaff, currentPage, pageSize]);

  // KPI Calculations
  const totalStaff = staffList.length;
  const ownerCount = staffList.filter((s) => s.role === 'SHOP_OWNER').length;
  const memberCount = Math.max(0, totalStaff - ownerCount);
  const activeStaff = staffList.filter((s) => s.isActive).length;
  const lockedStaff = totalStaff - activeStaff;
  const totalCompletedOrders = staffList.reduce((acc, s) => acc + (s.completedOrdersCount || 0), 0);
  const totalAmountPaidAll = staffList.reduce((acc, s) => acc + (s.totalAmountPaid || 0), 0);
  const avgOrderVal = totalCompletedOrders > 0 ? Math.round(totalAmountPaidAll / totalCompletedOrders) : 0;

  const getAvatarGradient = (idOrIdx) => {
    const gradients = [
      'from-blue-600 to-indigo-600',
      'from-sky-500 to-blue-600',
      'from-emerald-500 to-teal-600',
      'from-indigo-500 to-blue-700',
      'from-slate-600 to-slate-800',
    ];
    return gradients[Math.abs(Number(idOrIdx) || 0) % gradients.length];
  };

  const getRoleBadge = (role) => {
    if (role === 'SHOP_OWNER') {
      return {
        label: isEn ? 'Store Owner' : 'Chủ shop',
        className: 'bg-blue-50 text-blue-700 border-blue-200/90',
      };
    }
    return {
      label: isEn ? 'Staff' : 'Nhân viên',
      className: 'bg-slate-100 text-slate-700 border-slate-200/90',
    };
  };

  const startIdx = filteredStaff.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(currentPage * pageSize, filteredStaff.length);

  return (
    <div className="space-y-4 pb-20 font-sans text-slate-800 max-w-7xl w-full min-w-0 mx-auto">
      {/* 1. TOP HERO BANNER */}
      <div
        style={{
          background: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 50%, #7dd3fc 100%)',
          border: '1px solid #7dd3fc',
          borderRadius: 18,
          padding: '18px 24px',
          color: '#082f49',
          boxShadow: '0 8px 22px -5px rgba(14, 165, 233, 0.22), 0 2px 6px -1px rgba(0, 0, 0, .04)',
        }}
        className="page-hero flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden"
      >
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-white/40 rounded-full blur-2xl pointer-events-none" />

        <div className="flex items-center gap-3.5 relative z-10 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-white/90 text-blue-600 hidden sm:flex items-center justify-center border border-blue-200/80 shrink-0 shadow-xs">
            <Users className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[#082f49] m-0">
                {isEn ? 'Staff Management' : 'Quản lý nhân viên'}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/85 text-blue-700 border border-blue-200/80 shadow-2xs">
                {totalStaff} {isEn ? 'members' : 'nhân sự'}
              </span>
            </div>
            <p className="text-xs text-[#0c4a6e] mt-1 font-medium leading-relaxed max-w-2xl">
              {isEn
                ? 'Manage staff accounts, roles, active status, and track completed orders & sales.'
                : 'Quản lý tài khoản nhân sự, phân quyền hoạt động và theo dõi hiệu suất đơn hàng, doanh số.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 relative z-10 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            className="h-9 px-3.5 rounded-xl font-bold text-xs text-slate-700 bg-white/95 hover:bg-white border border-sky-200 shadow-xs inline-flex items-center gap-1.5 cursor-pointer transition-all"
            title={isEn ? 'Export to Excel/CSV' : 'Xuất danh sách ra file Excel / CSV'}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
            <span>{isEn ? 'Export Excel' : 'Xuất Excel'}</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAddMode}
            className="h-9 px-4 rounded-xl font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/25 inline-flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{isEn ? 'Add Staff' : 'Thêm nhân viên'}</span>
          </button>
        </div>
      </div>

      {/* 2. KPI SUMMARY METRIC CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-2xs flex items-center gap-3.5 hover:shadow-sm transition-shadow">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 border border-blue-100">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 block truncate">
              {isEn ? 'Total Staff' : 'Tổng nhân sự'}
            </span>
            <span className="text-xl font-extrabold text-slate-900 tabular-nums block mt-0.5">
              {totalStaff} <span className="text-xs font-medium text-slate-400">{isEn ? 'people' : 'người'}</span>
            </span>
            <span className="text-[11px] text-slate-400 block truncate">
              {isEn ? `${ownerCount} owner • ${memberCount} staff` : `${ownerCount} chủ shop • ${memberCount} nhân viên`}
            </span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-2xs flex items-center gap-3.5 hover:shadow-sm transition-shadow">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-100">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 block truncate">
              {isEn ? 'Active Accounts' : 'Đang hoạt động'}
            </span>
            <span className="text-xl font-extrabold text-emerald-600 tabular-nums block mt-0.5">
              {activeStaff} <span className="text-sm font-semibold text-slate-400">/ {totalStaff}</span>
            </span>
            <span className="text-[11px] text-slate-400 block truncate">
              {lockedStaff > 0
                ? (isEn ? `${lockedStaff} locked` : `${lockedStaff} tài khoản tạm khóa`)
                : (isEn ? 'All accounts active' : 'Tất cả đang mở')}
            </span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-2xs flex items-center gap-3.5 hover:shadow-sm transition-shadow">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 border border-indigo-100">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 block truncate">
              {isEn ? 'Orders Completed' : 'Đơn hoàn thành'}
            </span>
            <span className="text-xl font-extrabold text-slate-900 tabular-nums block mt-0.5">
              {totalCompletedOrders} <span className="text-xs font-medium text-slate-400">{isEn ? 'orders' : 'đơn'}</span>
            </span>
            <span className="text-[11px] text-slate-400 block truncate">
              {isEn ? 'Store-wide fulfilled orders' : 'Tổng đơn toàn cửa hàng'}
            </span>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-2xs flex items-center gap-3.5 hover:shadow-sm transition-shadow">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 border border-amber-100">
            <DollarSign className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 block truncate">
              {isEn ? 'Total Sales Collected' : 'Tổng doanh số'}
            </span>
            <span className="text-xl font-extrabold text-slate-900 truncate block mt-0.5 tabular-nums">
              {formatVND(totalAmountPaidAll)}
            </span>
            <span className="text-[11px] text-slate-400 block truncate tabular-nums">
              {isEn ? `Avg: ${formatVND(avgOrderVal)}/order` : `TB: ${formatVND(avgOrderVal)}/đơn`}
            </span>
          </div>
        </div>
      </div>

      {/* 3. MAIN WORKSPACE: TABLE (LEFT) + INSPECTOR PANEL (RIGHT) */}
      <div className="flex flex-col lg:flex-row items-start gap-4">
        {/* LEFT COLUMN: STAFF ROSTER */}
        <div className="flex-1 min-w-0 w-full bg-white rounded-2xl border border-slate-200/85 shadow-2xs overflow-hidden">
          {/* Card Header + Unified Filter Bar */}
          <div className="p-4 sm:px-5 sm:py-4 border-b border-slate-100 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-bold text-slate-900">
                  {isEn ? 'Staff Roster & Performance' : 'Danh sách nhân viên & Hiệu suất'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isEn
                    ? 'Select a member to view performance or update account details'
                    : 'Chọn một nhân sự để xem hiệu suất hoặc cập nhật thông tin tài khoản'}
                </p>
              </div>

              {!isPanelOpen && (
                <button
                  type="button"
                  onClick={handleOpenAddMode}
                  className="self-start sm:self-auto px-3 py-1.5 rounded-xl text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{isEn ? 'New Staff' : 'Thêm mới'}</span>
                </button>
              )}
            </div>

            {/* Unified Segmented Status Pills + Search + Role Dropdown */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100/90 rounded-xl self-start">
                {[
                  { key: 'all', label: isEn ? 'All' : 'Tất cả', count: totalStaff },
                  { key: 'active', label: isEn ? 'Active' : 'Hoạt động', count: activeStaff },
                  { key: 'locked', label: isEn ? 'Locked' : 'Tạm khóa', count: lockedStaff },
                ].map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => { setStatusFilter(tab.key); setCurrentPage(1); }}
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5',
                        active
                          ? 'bg-white text-blue-700 font-bold shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          'text-[10.5px] px-1.5 py-0.5 rounded-md tabular-nums font-bold',
                          active ? 'bg-blue-50 text-blue-600' : 'bg-slate-200/70 text-slate-500'
                        )}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 w-full xl:w-auto">
                <div className="relative flex-1 xl:w-60">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchDraft}
                    onChange={(e) => setSearchDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applySearch(); setCurrentPage(1); } }}
                    placeholder={isEn ? 'Search name, email, ID...' : 'Tìm tên, email, mã NV...'}
                    className="w-full h-9 pl-8 pr-7 text-xs rounded-xl bg-white border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  />
                  {searchDraft && (
                    <button
                      type="button"
                      onClick={() => { clearSearch(); setCurrentPage(1); }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="relative shrink-0">
                  <select
                    value={roleFilter}
                    onChange={(e) => { setRoleFilter(e.target.value); setCurrentPage(1); }}
                    className="h-9 appearance-none pl-3 pr-7 text-xs rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition-all"
                  >
                    <option value="all">{isEn ? 'All Roles' : 'Vai trò: Tất cả'}</option>
                    <option value="SHOP_OWNER">{isEn ? 'Store Owner' : 'Chủ shop'}</option>
                    <option value="STAFF">{isEn ? 'Staff' : 'Nhân viên'}</option>
                  </select>
                  <Filter className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>
          </div>

          {/* MOBILE CARDS (< 768px) */}
          <div className="md:hidden p-3 space-y-2.5">
            {loading ? (
              <div className="py-10 text-center text-slate-400">
                <div className="flex items-center justify-center gap-2 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>{isEn ? 'Loading staff roster...' : 'Đang tải danh sách nhân viên...'}</span>
                </div>
              </div>
            ) : fetchError && staffList.length === 0 ? (
              <ErrorState
                title={isEn ? 'Unable to load staff list' : 'Không thể tải danh sách nhân viên'}
                message={fetchError}
                onRetry={fetchStaff}
                retryLabel={isEn ? 'Retry' : 'Thử lại'}
              />
            ) : paginatedStaff.length === 0 ? (
              <div className="py-10 text-center text-slate-400 px-4">
                <p className="font-bold text-slate-600">{isEn ? 'No staff found' : 'Không tìm thấy nhân viên nào'}</p>
                <p className="text-xs text-slate-400 mt-1">
                  {isEn ? 'Try adjusting your search query or filters.' : 'Thử đổi từ khóa tìm kiếm hoặc bỏ bộ lọc.'}
                </p>
              </div>
            ) : (
              paginatedStaff.map((staff) => {
                const isSelected = selectedStaff?.id === staff.id && panelMode === 'edit' && isPanelOpen;
                const roleInfo = getRoleBadge(staff.role);
                const staffIdStr = formatStaffId(staff.id);

                return (
                  <div
                    key={staff.id}
                    onClick={() => handleSelectStaff(staff)}
                    className={cn(
                      'rounded-xl border p-3.5 bg-white space-y-2.5 transition-all cursor-pointer',
                      isSelected ? 'border-blue-500 bg-blue-50/40 shadow-xs' : 'border-slate-200/80 hover:border-slate-300'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            'w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-2xs overflow-hidden bg-gradient-to-br',
                            getAvatarGradient(staff.id)
                          )}
                        >
                          {staff.avatarUrl ? (
                            <img src={staff.avatarUrl} alt={staff.fullName} className="w-full h-full object-cover" />
                          ) : (
                            getStaffInitials(staff.fullName)
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-sm truncate">{staff.fullName}</div>
                          <div className="text-xs text-slate-500 truncate">{staff.email}</div>
                          <span className="inline-block mt-1 text-[10.5px] font-mono font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/70">
                            {staffIdStr}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className={cn('px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap', roleInfo.className)}>
                          {roleInfo.label}
                        </span>
                        {staff.isActive ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {isEn ? 'Active' : 'Hoạt động'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            {isEn ? 'Locked' : 'Tạm khóa'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
                      <span>
                        <span className="text-slate-400">{isEn ? 'Orders:' : 'Đơn:'} </span>
                        <strong className="text-blue-600 tabular-nums">{staff.completedOrdersCount || 0}</strong>
                      </span>
                      <span>
                        <span className="text-slate-400">{isEn ? 'Sales:' : 'Doanh số:'} </span>
                        <strong className="text-slate-900 tabular-nums">{formatVND(staff.totalAmountPaid || 0)}</strong>
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* DESKTOP TABLE (>= 768px) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 text-slate-500 uppercase tracking-wider text-[10.5px] font-bold border-b border-slate-200/80 whitespace-nowrap">
                  <th className="py-3 pl-5 pr-3 font-bold w-24">{isEn ? 'Staff ID' : 'Mã NV'}</th>
                  <th className="py-3 px-3 font-bold">{isEn ? 'Staff Member' : 'Nhân viên'}</th>
                  <th className="py-3 px-3 font-bold">{isEn ? 'Role' : 'Vai trò'}</th>
                  <th className="py-3 px-3 font-bold">{isEn ? 'Status' : 'Trạng thái'}</th>
                  <th className="py-3 px-3 font-bold text-center">{isEn ? 'Orders' : 'Đơn hàng'}</th>
                  <th className="py-3 pl-3 pr-5 font-bold text-right">{isEn ? 'Sales' : 'Doanh số'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-14 text-center text-slate-400">
                      <div className="flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                        <span>{isEn ? 'Loading staff roster...' : 'Đang tải danh sách nhân viên...'}</span>
                      </div>
                    </td>
                  </tr>
                ) : fetchError && staffList.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <ErrorState
                        title={isEn ? 'Unable to load staff list' : 'Không thể tải danh sách nhân viên'}
                        message={fetchError}
                        onRetry={fetchStaff}
                        retryLabel={isEn ? 'Retry' : 'Thử lại'}
                      />
                    </td>
                  </tr>
                ) : paginatedStaff.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-14 text-center text-slate-400">
                      <p className="font-bold text-slate-600">
                        {isEn ? 'No staff found' : 'Không tìm thấy nhân viên nào'}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        {isEn ? 'Try adjusting your search query or filters.' : 'Thử đổi từ khóa tìm kiếm hoặc bỏ bộ lọc.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedStaff.map((staff) => {
                    const isSelected = selectedStaff?.id === staff.id && panelMode === 'edit' && isPanelOpen;
                    const roleInfo = getRoleBadge(staff.role);
                    const staffIdStr = formatStaffId(staff.id);

                    return (
                      <tr
                        key={staff.id}
                        onClick={() => handleSelectStaff(staff)}
                        className={cn(
                          'transition-colors cursor-pointer group',
                          isSelected
                            ? 'bg-blue-50/60 shadow-[inset_3px_0_0_#2563eb]'
                            : 'hover:bg-slate-50/80'
                        )}
                      >
                        {/* ID */}
                        <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                          <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-md">
                            {staffIdStr}
                          </span>
                        </td>

                        {/* Avatar + Name + Email */}
                        <td className="py-3.5 px-3 min-w-[200px]">
                          <div className="flex items-center gap-3">
                            <div
                              className={cn(
                                'w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-[11px] shrink-0 shadow-2xs overflow-hidden bg-gradient-to-br',
                                getAvatarGradient(staff.id)
                              )}
                            >
                              {staff.avatarUrl ? (
                                <img src={staff.avatarUrl} alt={staff.fullName} className="w-full h-full object-cover" />
                              ) : (
                                getStaffInitials(staff.fullName)
                              )}
                            </div>
                            <div className="min-w-0">
                              <span className="font-semibold text-[13px] text-slate-900 block truncate group-hover:text-blue-600 transition-colors">
                                {staff.fullName}
                              </span>
                              <span className="text-[11.5px] text-slate-500 truncate block">
                                {staff.email}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Role */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span
                            className={cn(
                              'px-2.5 py-0.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1 whitespace-nowrap',
                              roleInfo.className
                            )}
                          >
                            {staff.role === 'SHOP_OWNER' && <Shield className="w-3 h-3 text-blue-600" />}
                            {roleInfo.label}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {staff.isActive ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/90 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              {isEn ? 'Active' : 'Hoạt động'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                              {isEn ? 'Locked' : 'Tạm khóa'}
                            </span>
                          )}
                        </td>

                        {/* Orders */}
                        <td className="py-3.5 px-3 text-center whitespace-nowrap">
                          <span className="inline-flex items-center justify-center min-w-8 font-bold text-blue-600 text-xs px-2 py-0.5 rounded-lg bg-blue-50/80 border border-blue-100 tabular-nums">
                            {staff.completedOrdersCount || 0}
                          </span>
                        </td>

                        {/* Sales */}
                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <span className="font-bold text-[13px] text-slate-900 tabular-nums">
                            {formatVND(staff.totalAmountPaid || 0)}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* TABLE FOOTER & PAGINATION */}
          <div className="px-4 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
            <span>
              {isEn
                ? `Showing ${startIdx}-${endIdx} of ${filteredStaff.length} members`
                : `Hiển thị ${startIdx}–${endIdx} trên ${filteredStaff.length} nhân sự`}
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="w-7 h-7 rounded-lg text-xs bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
                <button
                  key={pg}
                  type="button"
                  onClick={() => setCurrentPage(pg)}
                  className={cn(
                    'w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer',
                    currentPage === pg
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  )}
                >
                  {pg}
                </button>
              ))}
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="w-7 h-7 rounded-lg text-xs bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: INSPECTOR & FORM PANEL */}
        {isPanelOpen && (
          <div className="w-full lg:w-[360px] xl:w-[385px] shrink-0 bg-white rounded-2xl border border-slate-200/85 shadow-2xs overflow-hidden self-start sticky top-4">
            {/* Panel Header */}
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h3 className="text-[15px] font-bold text-slate-900">
                {panelMode === 'add'
                  ? (isEn ? 'Add New Staff' : 'Thêm nhân viên mới')
                  : (isEn ? 'Staff Profile & Edit' : 'Hồ sơ & Chỉnh sửa')}
              </h3>
              <button
                type="button"
                onClick={handleClosePanel}
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 inline-flex items-center justify-center transition-colors cursor-pointer"
                title={isEn ? 'Close panel' : 'Đóng khung chi tiết'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Segmented Switch Tabs (Edit mode) */}
              {panelMode === 'edit' && selectedStaff && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100/90 rounded-xl text-xs">
                  <button
                    type="button"
                    onClick={() => setPanelTab('general')}
                    className={cn(
                      'py-1.5 px-2.5 rounded-lg transition-all cursor-pointer text-center',
                      panelTab === 'general'
                        ? 'bg-white text-blue-600 font-bold shadow-2xs'
                        : 'text-slate-600 font-medium hover:text-slate-900'
                    )}
                  >
                    {isEn ? 'General Info' : 'Thông tin chung'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanelTab('performance')}
                    className={cn(
                      'py-1.5 px-2.5 rounded-lg transition-all cursor-pointer text-center',
                      panelTab === 'performance'
                        ? 'bg-white text-blue-600 font-bold shadow-2xs'
                        : 'text-slate-600 font-medium hover:text-slate-900'
                    )}
                  >
                    {isEn ? 'Performance' : 'Hiệu suất bán'}
                  </button>
                </div>
              )}

              {/* MODE 1: EDIT STAFF - GENERAL TAB */}
              {panelMode === 'edit' && panelTab === 'general' && selectedStaff && (
                <div className="space-y-4">
                  {/* Profile Card */}
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-slate-50 to-blue-50/40 border border-slate-200/80 space-y-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          'w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-xs ring-2 ring-white overflow-hidden bg-gradient-to-br',
                          getAvatarGradient(selectedStaff.id)
                        )}
                      >
                        {(editAvatar || selectedStaff.avatarUrl) ? (
                          <img src={editAvatar || selectedStaff.avatarUrl} alt={selectedStaff.fullName} className="w-full h-full object-cover" />
                        ) : (
                          getStaffInitials(selectedStaff.fullName)
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-slate-900 text-sm truncate">
                          {selectedStaff.fullName}
                        </h4>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {selectedStaff.email}
                        </p>
                        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                          <span className="px-2 py-0.5 rounded-md font-mono text-[10.5px] font-semibold bg-white text-slate-600 border border-slate-200/80">
                            {formatStaffId(selectedStaff.id)}
                          </span>
                          <span className={cn('px-2 py-0.5 rounded-full text-[10.5px] font-semibold border', getRoleBadge(selectedStaff.role).className)}>
                            {getRoleBadge(selectedStaff.role).label}
                          </span>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[10.5px] font-semibold inline-flex items-center gap-1 border',
                              selectedStaff.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            )}
                          >
                            <span className={cn('w-1.5 h-1.5 rounded-full', selectedStaff.isActive ? 'bg-emerald-500' : 'bg-slate-400')} />
                            {selectedStaff.isActive ? (isEn ? 'Active' : 'Hoạt động') : (isEn ? 'Locked' : 'Tạm khóa')}
                          </span>
                          <input
                            ref={editAvatarInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              handleStaffAvatarUpload(f, 'edit');
                            }}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={uploadingAvatar}
                            onClick={() => editAvatarInputRef.current?.click()}
                            className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            {uploadingAvatar ? <Loader2 className="w-3 h-3 animate-spin text-blue-600" /> : <Upload className="w-3 h-3 text-blue-600" />}
                            <span>{uploadingAvatar ? (isEn ? 'Uploading...' : 'Đang tải...') : (isEn ? 'Upload' : 'Tải ảnh')}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {selectedStaff.createdAt && (
                      <div className="pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {isEn ? 'Joined date' : 'Ngày tham gia'}
                        </span>
                        <span className="font-semibold text-slate-700 tabular-nums">
                          {formatDateVN(selectedStaff.createdAt)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 2 Balanced Metric Tiles */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-blue-50/55 border border-blue-100/90">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                        <ShoppingBag className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="truncate">{isEn ? 'Orders' : 'Đơn hoàn thành'}</span>
                      </div>
                      <span className="text-lg font-extrabold text-slate-900 block tabular-nums">
                        {selectedStaff.completedOrdersCount || 0}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-emerald-50/55 border border-emerald-100/90">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                        <Trophy className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">{isEn ? 'Sales Paid' : 'Doanh số thu'}</span>
                      </div>
                      <span className="text-base font-extrabold text-emerald-700 block truncate tabular-nums">
                        {formatVND(selectedStaff.totalAmountPaid || 0)}
                      </span>
                    </div>
                  </div>

                  {/* Clean Edit Form */}
                  <form onSubmit={handleUpdateStaff} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {isEn ? 'Full Name' : 'Họ và tên'} <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder={isEn ? 'e.g. Tran Thi Mai' : 'Ví dụ: Trần Thị Mai'}
                        className="w-full h-9 px-3 text-xs rounded-xl bg-white border border-slate-200 text-slate-800 font-medium hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {isEn ? 'Login Email' : 'Email đăng nhập'} <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="staff@stockpilot.vn"
                        className="w-full h-9 px-3 text-xs rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {isEn ? 'New Password' : 'Đặt lại mật khẩu mới'}
                      </label>
                      <div className="relative">
                        <input
                          type={showEditPassword ? 'text' : 'password'}
                          value={editPassword}
                          onChange={(e) => setEditPassword(e.target.value)}
                          placeholder={isEn ? 'Leave blank to keep current password' : 'Để trống nếu giữ nguyên mật khẩu'}
                          className="w-full h-9 pl-3 pr-8 text-xs rounded-xl bg-white border border-slate-200 text-slate-800 placeholder:text-slate-400 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditPassword(!showEditPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                        >
                          {showEditPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Account Active Toggle */}
                    <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className={cn('w-2 h-2 rounded-full', editIsActive ? 'bg-emerald-500' : 'bg-slate-400')} />
                          <span className="text-xs font-semibold text-slate-800">
                            {isEn ? 'Allow Login' : 'Cho phép đăng nhập'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {selectedStaff.role === 'SHOP_OWNER'
                            ? (isEn ? 'Owner account is always active' : 'Tài khoản chủ shop luôn mở')
                            : (editIsActive
                              ? (isEn ? 'Staff can access POS & Inventory' : 'Nhân viên được truy cập bán hàng & kho')
                              : (isEn ? 'Account is temporarily locked' : 'Tài khoản đang bị tạm khóa'))}
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={editIsActive}
                        disabled={selectedStaff.role === 'SHOP_OWNER'}
                        onClick={() => setEditIsActive(!editIsActive)}
                        style={{ width: 44, height: 24, padding: 3, outline: 'none' }}
                        className={cn(
                          'rounded-full inline-flex items-center shrink-0 transition-colors duration-200 cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500/25 disabled:opacity-50 disabled:cursor-not-allowed',
                          editIsActive ? 'bg-blue-600' : 'bg-slate-300'
                        )}
                      >
                        <span
                          style={{
                            width: 18,
                            height: 18,
                            transform: editIsActive ? 'translateX(20px)' : 'translateX(0px)',
                            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.22)',
                          }}
                          className="rounded-full bg-white transition-transform duration-200"
                        />
                      </button>
                    </div>

                    {/* Primary Save / Reset */}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 h-9 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        <span>{isEn ? 'Save Changes' : 'Lưu thay đổi'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectStaff(selectedStaff)}
                        className="h-9 px-3.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200/80 transition-colors cursor-pointer"
                      >
                        {isEn ? 'Reset' : 'Đặt lại'}
                      </button>
                    </div>
                  </form>

                  {/* Delete Staff Action */}
                  <div className="pt-3 border-t border-slate-100">
                    {selectedStaff.role === 'SHOP_OWNER' ? (
                      <div className="px-3 py-2 rounded-xl bg-amber-50/70 border border-amber-200/70 text-[11px] font-medium text-amber-800 flex items-center gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>{isEn ? 'Store Owner root account cannot be deleted.' : 'Tài khoản Chủ Cửa Hàng được bảo vệ, không thể xóa.'}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeletingStaff(selectedStaff)}
                        className="w-full h-9 rounded-xl text-xs font-semibold text-rose-600 bg-white hover:bg-rose-50 border border-rose-200/90 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Delete Staff Account' : 'Xóa tài khoản nhân viên'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* MODE 2: EDIT STAFF - PERFORMANCE TAB */}
              {panelMode === 'edit' && panelTab === 'performance' && selectedStaff && (
                <div className="space-y-3.5">
                  <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2.5">
                    <span className="text-xs font-bold text-slate-900 block">
                      {isEn ? 'Sales & Order Breakdown' : 'Chi tiết hiệu suất bán hàng'}
                    </span>
                    <div className="divide-y divide-slate-200/60 text-xs">
                      <div className="flex items-center justify-between py-2">
                        <span className="text-slate-500">{isEn ? 'Completed Orders' : 'Đơn hoàn thành'}</span>
                        <span className="font-bold text-blue-600 tabular-nums">{selectedStaff.completedOrdersCount || 0} {isEn ? 'orders' : 'đơn'}</span>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-slate-500">{isEn ? 'Total Revenue Collected' : 'Doanh số đã thu'}</span>
                        <span className="font-bold text-emerald-700 tabular-nums">{formatVND(selectedStaff.totalAmountPaid || 0)}</span>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-slate-500">{isEn ? 'Average Order Value' : 'Giá trị đơn trung bình'}</span>
                        <span className="font-bold text-slate-800 tabular-nums">
                          {selectedStaff.completedOrdersCount > 0
                            ? formatVND((selectedStaff.totalAmountPaid || 0) / selectedStaff.completedOrdersCount)
                            : '0 đ'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-2">
                        <span className="text-slate-500">{isEn ? 'Contribution Share' : 'Tỷ trọng doanh số'}</span>
                        <span className="font-bold text-slate-800 tabular-nums">
                          {totalAmountPaidAll > 0
                            ? `${(((selectedStaff.totalAmountPaid || 0) / totalAmountPaidAll) * 100).toFixed(1)}%`
                            : '0%'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-100 text-xs text-blue-900 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-blue-800">
                      <span>{isEn ? 'Performance Note' : 'Nhận xét hiệu suất'}</span>
                    </div>
                    <p className="text-xs text-blue-700 leading-relaxed">
                      {selectedStaff.completedOrdersCount > 0
                        ? (isEn
                          ? `${selectedStaff.fullName} has fulfilled ${selectedStaff.completedOrdersCount} orders accurately at POS & warehouse.`
                          : `${selectedStaff.fullName} đã xử lý hoàn tất ${selectedStaff.completedOrdersCount} đơn hàng tại quầy thu ngân và kho.`)
                        : (isEn
                          ? 'New account with no completed orders recorded yet.'
                          : 'Tài khoản chưa phát sinh đơn hàng hoàn thành nào.')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPanelTab('general')}
                    className="w-full h-9 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    ← {isEn ? 'Back to General Info' : 'Quay lại Thông tin chung'}
                  </button>
                </div>
              )}

              {/* MODE 3: ADD NEW STAFF */}
              {panelMode === 'add' && (
                <form onSubmit={handleCreateStaff} className="space-y-3.5">
                  <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-100 text-xs text-blue-900 flex items-start gap-2.5">
                    <UserPlus className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      {isEn
                        ? 'Create a new staff account for POS checkout and inventory operations.'
                        : 'Cấp tài khoản mới cho nhân viên sử dụng màn hình bán hàng POS và quản lý kho.'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isEn ? 'Profile Photo' : 'Ảnh đại diện'}
                    </label>
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0 overflow-hidden bg-gradient-to-br from-blue-600 to-indigo-600">
                        {addAvatar ? (
                          <img src={addAvatar} alt={addName || 'Avatar'} className="w-full h-full object-cover" />
                        ) : (
                          getStaffInitials(addName || 'NV')
                        )}
                      </div>
                      <input
                        ref={addAvatarInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          handleStaffAvatarUpload(f, 'add');
                        }}
                        className="hidden"
                      />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          disabled={uploadingAvatar}
                          onClick={() => addAvatarInputRef.current?.click()}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : <Upload className="w-3.5 h-3.5 text-blue-600" />}
                          <span>{uploadingAvatar ? (isEn ? 'Uploading...' : 'Đang tải...') : (isEn ? 'Upload' : 'Tải ảnh')}</span>
                        </button>
                        {addAvatar && (
                          <button
                            type="button"
                            disabled={uploadingAvatar}
                            onClick={() => setAddAvatar('')}
                            className="px-2 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-white hover:bg-rose-50 border border-rose-200 cursor-pointer"
                          >
                            {isEn ? 'Remove' : 'Xóa'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isEn ? 'Full Name' : 'Họ và tên nhân viên'} <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={addName}
                      onChange={(e) => setAddName(e.target.value)}
                      placeholder={isEn ? 'e.g. Tran Thi Mai' : 'Ví dụ: Trần Thị Mai'}
                      className="w-full h-9 px-3 text-xs rounded-xl bg-white border border-slate-200 text-slate-800 font-medium hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isEn ? 'Login Email' : 'Email đăng nhập'} <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={addEmail}
                      onChange={(e) => setAddEmail(e.target.value)}
                      placeholder="maitran@stockpilot.vn"
                      className="w-full h-9 px-3 text-xs rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isEn ? 'Initial Password' : 'Mật khẩu ban đầu'} <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showAddPassword ? 'text' : 'password'}
                        required
                        value={addPassword}
                        onChange={(e) => setAddPassword(e.target.value)}
                        placeholder={isEn ? 'Minimum 6 characters' : 'Tối thiểu 6 ký tự'}
                        className="w-full h-9 pl-3 pr-8 text-xs rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAddPassword(!showAddPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                      >
                        {showAddPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div>
                      <span className="text-xs font-semibold text-slate-800 block">
                        {isEn ? 'Activate Immediately' : 'Kích hoạt tài khoản ngay'}
                      </span>
                      <span className="text-[11px] text-slate-400 block">
                        {isEn ? 'Role: Store Staff' : 'Vai trò mặc định: Nhân viên'}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={addIsActive}
                      onClick={() => setAddIsActive(!addIsActive)}
                      style={{ width: 44, height: 24, padding: 3, outline: 'none' }}
                      className={cn(
                        'rounded-full inline-flex items-center shrink-0 transition-colors duration-200 cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500/25',
                        addIsActive ? 'bg-blue-600' : 'bg-slate-300'
                      )}
                    >
                      <span
                        style={{
                          width: 18,
                          height: 18,
                          transform: addIsActive ? 'translateX(20px)' : 'translateX(0px)',
                          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.22)',
                        }}
                        className="rounded-full bg-white transition-transform duration-200"
                      />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 h-9 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                      <span>{isEn ? 'Create Account' : 'Tạo tài khoản'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedStaff) setPanelMode('edit');
                        else setIsPanelOpen(false);
                      }}
                      className="h-9 px-3.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200/80 transition-colors cursor-pointer"
                    >
                      {isEn ? 'Cancel' : 'Hủy'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4. DELETE CONFIRMATION MODAL */}
      {deletingStaff && (
        <div
          data-modal-backdrop="true"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-150"
        >
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100 mx-auto shadow-xs">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center">
              <h3 className="text-lg font-bold text-slate-900">
                {isEn ? 'Confirm Staff Deletion' : 'Xác nhận xóa nhân viên'}
              </h3>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                {isEn
                  ? `Are you sure you want to permanently delete staff account ${deletingStaff.fullName} (${deletingStaff.email})? Active login sessions will be revoked immediately.`
                  : `Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản nhân sự ${deletingStaff.fullName} (${deletingStaff.email})? Mọi phiên đăng nhập sẽ bị thu hồi và không thể hoàn tác.`}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-500">
                <span>{isEn ? 'Staff ID' : 'Mã nhân viên'}:</span>
                <span className="font-mono font-bold text-slate-700">{formatStaffId(deletingStaff.id)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>{isEn ? 'Completed Orders' : 'Đơn hoàn thành'}:</span>
                <span className="font-bold text-blue-600 tabular-nums">{deletingStaff.completedOrdersCount || 0} {isEn ? 'orders' : 'đơn'}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>{isEn ? 'Sales Collected' : 'Tổng tiền thanh toán'}:</span>
                <span className="font-bold text-emerald-700 tabular-nums">{formatVND(deletingStaff.totalAmountPaid || 0)}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingStaff(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Hủy bỏ'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>{isEn ? 'Yes, Delete' : 'Đồng ý xóa'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default StaffPage;
