import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowRight, KeyRound, Search, UserRound } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { SCREENS } from '../lib/nav.js';
import { cn } from '@/lib/utils';

/**
 * Bảng điều hướng nhanh (Ctrl+K / Cmd+K): lọc các màn hình hợp lệ theo vai trò người dùng
 * để nhảy nhanh giữa Tổng quan, Đề tài, Xét duyệt, Kho lưu trữ… mà không cần qua nhiều menu.
 */
export function CommandPalette({ open, onOpenChange, menu, role, iconMap }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const items = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const m of menu) {
      seen.add(m.to);
      list.push({ to: m.to, label: m.label, group: 'Menu chính' });
    }
    for (const [pattern, roles, title] of SCREENS) {
      if (pattern.includes(':')) continue;
      const to = `/${pattern}`;
      if (!roles.includes(role) || seen.has(to)) continue;
      seen.add(to);
      list.push({ to, label: title, group: 'Màn hình khác' });
    }
    if (!seen.has('/ho-so')) list.push({ to: '/ho-so', label: 'Hồ sơ cá nhân', group: 'Tài khoản' });
    if (!seen.has('/doi-mat-khau')) list.push({ to: '/doi-mat-khau', label: 'Đổi mật khẩu', group: 'Tài khoản' });
    return list;
  }, [menu, role]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.label.toLowerCase().includes(q) || item.to.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const handleOpenChange = (nextOpen) => {
    if (!nextOpen) {
      setQuery('');
      setActiveIndex(0);
    }
    onOpenChange(nextOpen);
  };

  const go = (to) => {
    handleOpenChange(false);
    navigate(to);
  };

  const clampedIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  const onInputKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[clampedIndex]) {
      e.preventDefault();
      go(filtered[clampedIndex].to);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} className="top-[18%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogTitle className="sr-only">Tìm nhanh màn hình</DialogTitle>
        <DialogDescription className="sr-only">Nhập tên màn hình để di chuyển nhanh bằng bàn phím.</DialogDescription>
        <div className="flex items-center gap-2.5 border-b px-4 py-3">
          <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveIndex(0); }}
            onKeyDown={onInputKeyDown}
            placeholder="Tìm màn hình… (vd: Kho đề tài, Tạo đề tài, Xét duyệt)"
            aria-label="Tìm nhanh màn hình"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-block">Esc</kbd>
        </div>
        <div className="max-h-72 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">Không tìm thấy màn hình phù hợp.</p>
          ) : (
            <div role="listbox" aria-label="Kết quả điều hướng" className="space-y-0.5">
              {filtered.map((item, idx) => {
                const Icon = iconMap[item.to] ?? (item.to === '/ho-so' ? UserRound : item.to === '/doi-mat-khau' ? KeyRound : Search);
                const selected = idx === clampedIndex;
                return (
                  <button
                    key={item.to}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => go(item.to)}
                    className={cn(
                      'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors',
                      selected ? 'bg-blue-50 text-blue-900' : 'text-foreground hover:bg-muted/70',
                    )}
                  >
                    <Icon aria-hidden="true" className={cn('size-4 shrink-0', selected ? 'text-vlu-red' : 'text-muted-foreground')} />
                    <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                    <span className="hidden text-xs text-muted-foreground sm:inline">{item.group}</span>
                    <ArrowRight aria-hidden="true" className={cn('size-3.5 shrink-0 transition-opacity', selected ? 'opacity-100' : 'opacity-0')} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
