import React, { useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

export function getTodayVN() {
  const vnNow = new Date(Date.now() + 7 * 3600000);
  const y = vnNow.getUTCFullYear();
  const m = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnNow.getUTCDate()).padStart(2, '0');
  return {
    dateStr: `${y}-${m}-${d}`,
    monthStr: `${y}-${m}`,
    year: y,
    monthIndex: vnNow.getUTCMonth(),
  };
}

function getDaysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function getFirstDayOfWeekVN(year, monthIndex) {
  const day = new Date(year, monthIndex, 1).getDay();
  return (day + 6) % 7; // Monday = 0, Sunday = 6
}

/**
 * Vietnamese-first day picker popover matching StockPilot's custom calendar style.
 */
export function VietnameseDayPicker({
  value,
  onChange,
  isEn = false,
  disabled = false,
  hasError = false,
  fullWidth = false,
  placeholder,
  mode = 'default',
  popoverPosition = 'bottom',
  minDate,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [pastDateNotice, setPastDateNotice] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => getTodayVN().year);
  const [pickerMonthIndex, setPickerMonthIndex] = useState(() => getTodayVN().monthIndex);

  const todayVN = getTodayVN();
  const selectedDate = value || (mode === 'expiry' ? '' : todayVN.dateStr);
  const yest = new Date(Date.now() + 7 * 3600000 - 86400000);
  const yestYear = yest.getUTCFullYear();
  const yestMonth = String(yest.getUTCMonth() + 1).padStart(2, '0');
  const yestDay = String(yest.getUTCDate()).padStart(2, '0');
  const yestStr = `${yestYear}-${yestMonth}-${yestDay}`;

  const handleToggle = () => {
    if (disabled) return;
    setPastDateNotice(false);
    const seedDate = selectedDate || todayVN.dateStr;
    const [y, m] = seedDate.split('-').map(Number);
    if (y && m) {
      setPickerYear(y);
      setPickerMonthIndex(m - 1);
    }
    setIsOpen((prev) => !prev);
  };

  const displayLabel = selectedDate
    ? mode === 'expiry'
      ? selectedDate.split('-').reverse().join('/')
      : `${isEn ? 'Date' : 'Ngày'} ${selectedDate.split('-').reverse().join('/')}`
    : placeholder || (isEn ? 'Select date...' : 'dd/mm/yyyy');

  return (
    <div className={`relative ${fullWidth ? 'w-full' : ''}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-label={isEn ? 'Select date' : 'Chọn ngày'}
        className={`${
          fullWidth
            ? 'w-full justify-between px-3.5 py-2.5 text-sm rounded-xl border'
            : 'px-3.5 py-1.5 rounded-xl border text-xs shadow-xs'
        } flex items-center gap-2 font-bold transition-all group whitespace-nowrap ${
          disabled
            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
            : hasError
            ? 'bg-rose-50/40 border-rose-400 text-slate-800 cursor-pointer'
            : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-800 cursor-pointer'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Calendar className={`w-4 h-4 shrink-0 ${disabled ? 'text-slate-400' : 'text-blue-600 group-hover:scale-110 transition-transform'}`} />
          <span className={selectedDate ? '' : 'font-normal text-slate-400'}>{displayLabel}</span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 shrink-0" />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div
            className={`absolute left-0 ${
              popoverPosition === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
            } z-50 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-4 w-[min(310px,calc(100vw-2rem))] animate-in fade-in-0 zoom-in-95 duration-150`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <button
                type="button"
                onClick={() => {
                  if (pickerMonthIndex === 0) {
                    setPickerMonthIndex(11);
                    setPickerYear((y) => y - 1);
                  } else {
                    setPickerMonthIndex((m) => m - 1);
                  }
                }}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-all cursor-pointer"
                title={isEn ? 'Previous month' : 'Tháng trước'}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="font-extrabold text-xs sm:text-sm text-slate-900">
                {isEn ? `Month ${pickerMonthIndex + 1}, Year ${pickerYear}` : `Tháng ${pickerMonthIndex + 1}, Năm ${pickerYear}`}
              </span>

              <button
                type="button"
                onClick={() => {
                  if (pickerMonthIndex === 11) {
                    setPickerMonthIndex(0);
                    setPickerYear((y) => y + 1);
                  } else {
                    setPickerMonthIndex((m) => m + 1);
                  }
                }}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-all cursor-pointer"
                title={isEn ? 'Next month' : 'Tháng sau'}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 pt-3 pb-2 text-center text-[10px] font-extrabold text-slate-400">
              <span>{isEn ? 'Mon' : 'T2'}</span>
              <span>{isEn ? 'Tue' : 'T3'}</span>
              <span>{isEn ? 'Wed' : 'T4'}</span>
              <span>{isEn ? 'Thu' : 'T5'}</span>
              <span>{isEn ? 'Fri' : 'T6'}</span>
              <span className="text-blue-500">{isEn ? 'Sat' : 'T7'}</span>
              <span className="text-rose-500">{isEn ? 'Sun' : 'CN'}</span>
            </div>

            <div className="grid grid-cols-7 gap-1 text-xs">
              {Array.from({ length: getFirstDayOfWeekVN(pickerYear, pickerMonthIndex) }).map((_, i) => (
                <div key={`empty-${i}`} />
              ))}

              {Array.from({ length: getDaysInMonth(pickerYear, pickerMonthIndex) }).map((_, i) => {
                const d = i + 1;
                const dateStr = `${pickerYear}-${String(pickerMonthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                const isSelected = selectedDate === dateStr;
                const isBeforeMin = Boolean(minDate && dateStr < minDate);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-disabled={isBeforeMin}
                    title={
                      isBeforeMin
                        ? (isEn ? 'Cannot select a date before today' : 'Không được chọn ngày trước hôm nay')
                        : undefined
                    }
                    onClick={() => {
                      if (isBeforeMin) {
                        setPastDateNotice(true);
                        return;
                      }
                      setPastDateNotice(false);
                      onChange(dateStr);
                      setIsOpen(false);
                    }}
                    className={`w-8 h-8 rounded-lg font-bold flex items-center justify-center transition-all ${
                      isBeforeMin
                        ? 'text-slate-300 bg-slate-50/60 cursor-not-allowed'
                        : isSelected
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30 scale-105 cursor-pointer'
                        : 'text-slate-700 hover:bg-blue-50 hover:text-blue-600 cursor-pointer'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>

            {pastDateNotice && (
              <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 text-[11px] font-semibold">
                {isEn
                  ? 'Expiration date cannot be before today.'
                  : 'Không được chọn ngày hạn trước ngày hôm nay.'}
              </div>
            )}

            <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100 text-[11px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onChange(todayVN.dateStr);
                    setPickerYear(todayVN.year);
                    setPickerMonthIndex(todayVN.monthIndex);
                    setIsOpen(false);
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  {`${isEn ? 'Today' : 'Hôm nay'} (${todayVN.dateStr.slice(8, 10)}/${todayVN.dateStr.slice(5, 7)})`}
                </button>
                {mode === 'expiry' ? (
                  <button
                    type="button"
                    onClick={() => {
                      onChange('');
                      setIsOpen(false);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    {isEn ? 'Clear' : 'Xóa ngày'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(yestStr);
                      setPickerYear(yestYear);
                      setPickerMonthIndex(yest.getUTCMonth());
                      setIsOpen(false);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    {`${isEn ? 'Yesterday' : 'Hôm qua'} (${yestDay}/${yestMonth})`}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-semibold px-1.5 py-1 cursor-pointer"
              >
                {isEn ? 'Close' : 'Đóng'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Vietnamese-first month picker popover matching StockPilot's custom calendar style.
 */
export function VietnameseMonthPicker({ value, onChange, isEn = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => getTodayVN().year);

  const selectedMonth = value || getTodayVN().monthStr;
  const [selYear, selMonth] = selectedMonth.split('-');
  const todayVN = getTodayVN();

  const handleToggle = () => {
    const [y] = selectedMonth.split('-').map(Number);
    if (y) setPickerYear(y);
    setIsOpen((prev) => !prev);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={isEn ? 'Select month' : 'Chọn tháng'}
        className="flex items-center gap-2 bg-white hover:bg-slate-50 px-3.5 py-1.5 rounded-xl border border-slate-200/90 shadow-xs font-bold text-slate-800 text-xs transition-all cursor-pointer group whitespace-nowrap"
      >
        <Calendar className="w-3.5 h-3.5 text-blue-600 group-hover:scale-110 transition-transform" />
        <span>{isEn ? 'Month' : 'Tháng'} {selMonth} / {selYear}</span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600" />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute left-0 top-full mt-2 z-50 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-4 w-[min(310px,calc(100vw-2rem))] animate-in fade-in-0 zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setPickerYear((y) => y - 1)}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-all cursor-pointer"
                title={isEn ? 'Previous year' : 'Năm trước'}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="font-extrabold text-xs sm:text-sm text-slate-900">
                {isEn ? `Year ${pickerYear}` : `Năm ${pickerYear}`}
              </span>

              <button
                type="button"
                onClick={() => setPickerYear((y) => y + 1)}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-all cursor-pointer"
                title={isEn ? 'Next year' : 'Năm sau'}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-3 pb-1">
              {Array.from({ length: 12 }).map((_, i) => {
                const m = i + 1;
                const monthStr = `${pickerYear}-${String(m).padStart(2, '0')}`;
                const isSelected = selectedMonth === monthStr;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      onChange(monthStr);
                      setIsOpen(false);
                    }}
                    className={`py-2 px-2.5 rounded-xl font-bold text-xs flex items-center justify-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30 scale-102'
                        : 'bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-600'
                    }`}
                  >
                    {isEn ? `Month ${m}` : `Tháng ${m}`}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  onChange(todayVN.monthStr);
                  setPickerYear(todayVN.year);
                  setIsOpen(false);
                }}
                className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold cursor-pointer"
              >
                {isEn
                  ? `Month ${todayVN.monthIndex + 1}/${todayVN.year} (Current)`
                  : `Tháng ${todayVN.monthIndex + 1}/${todayVN.year} (Hiện tại)`}
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-semibold px-2 py-1 cursor-pointer"
              >
                {isEn ? 'Close' : 'Đóng'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
