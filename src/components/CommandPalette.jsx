import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { TOPIC_STATUS_LABEL } from '@nckh/shared';
import { Archive, ArrowRight, FileStack, KeyRound, Loader2, Search, UserRound } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { api } from '../lib/api.js';
import { qs, searchTerm } from '../lib/format.js';
import { SCREENS } from '../lib/nav.js';
import { cn } from '@/lib/utils';

/**
 * Bảng điều hướng nhanh (Ctrl+K / Cmd+K):
 * - Lọc nhanh các màn hình hợp lệ theo vai trò người dùng.
 * - Khi mở và nhập >= 2 ký tự, truy vấn thêm đề tài (/topics) và kho lưu trữ (/repository).
 */
export function CommandPalette({ open, onOpenChange, menu, role, iconMap }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setDebouncedQuery('');
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedQuery(trimmed), 220);
    return () => clearTimeout(timer);
  }, [open, query]);

  const term = searchTerm(debouncedQuery);
  const canSearchTopics = open && Boolean(term) && role !== 'ADMIN';
  const canSearchRepo = open && Boolean(term);

  const topicSearch = useQuery({
    queryKey: ['palette', 'topics', term],
    enabled: canSearchTopics,
    retry: false,
    staleTime: 15_000,
    queryFn: async () => (await api(`/topics${qs({ q: term, pageSize: 5 })}`)).items ?? [],
  });

  const repoSearch = useQuery({
    queryKey: ['palette', 'repository', term],
    enabled: canSearchRepo,
    retry: false,
    staleTime: 15_000,
    queryFn: async () => (await api(`/repository${qs({ q: term, pageSize: 4 })}`)).items ?? [],
  });

  const screenItems = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const m of menu) {
      seen.add(m.to);
      list.push({ id: `nav:${m.to}`, to: m.to, label: m.label, group: 'Menu chính', kind: 'screen' });
    }
    for (const [pattern, roles, title] of SCREENS) {
      if (pattern.includes(':')) continue;
      const to = `/${pattern}`;
      if (!roles.includes(role) || seen.has(to)) continue;
      seen.add(to);
      list.push({ id: `nav:${to}`, to, label: title, group: 'Màn hình khác', kind: 'screen' });
    }
    if (!seen.has('/ho-so')) list.push({ id: 'nav:/ho-so', to: '/ho-so', label: 'Hồ sơ cá nhân', group: 'Tài khoản', kind: 'screen' });
    if (!seen.has('/doi-mat-khau')) list.push({ id: 'nav:/doi-mat-khau', to: '/doi-mat-khau', label: 'Đổi mật khẩu', group: 'Tài khoản', kind: 'screen' });
    return list;
  }, [menu, role]);

  const filteredScreens = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return screenItems;
    return screenItems.filter((item) => item.label.toLowerCase().includes(q) || item.to.toLowerCase().includes(q));
  }, [screenItems, query]);

  const liveItems = useMemo(() => {
    if (!term) return [];
    const list = [];
    for (const t of topicSearch.data ?? []) {
      list.push({
        id: `topic:${t.id}`,
        to: `/de-tai/${t.id}`,
        label: `${t.code} – ${t.title}`,
        group: TOPIC_STATUS_LABEL[t.status] ?? 'Đề tài',
        kind: 'topic',
      });
    }
    for (const r of repoSearch.data ?? []) {
      list.push({
        id: `repo:${r.code}`,
        to: `/kho/${encodeURIComponent(r.code)}`,
        label: `${r.code} – ${r.title}`,
        group: `Kho đề tài · ${r.academicYear ?? ''}`.trim(),
        kind: 'repo',
      });
    }
    return list;
  }, [term, topicSearch.data, repoSearch.data]);

  const items = useMemo(() => [...liveItems, ...filteredScreens], [liveItems, filteredScreens]);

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
      setDebouncedQuery('');
      setActiveIndex(0);
    }
    onOpenChange(nextOpen);
  };

  const go = (to) => {
    handleOpenChange(false);
    navigate(to);
  };

  const clampedIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;

  const onInputKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[clampedIndex]) {
      e.preventDefault();
      go(items[clampedIndex].to);
    }
  };

  const searching = Boolean(term) && (topicSearch.isFetching || repoSearch.isFetching);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} className="top-[16%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Tìm nhanh màn hình và đề tài</DialogTitle>
        <DialogDescription className="sr-only">Nhập tên màn hình, mã đề tài hoặc từ khóa để mở nhanh.</DialogDescription>
        <div className="flex items-center gap-2.5 border-b px-4 py-3">
          {searching
            ? <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin text-blue-700" />
            : <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveIndex(0); }}
            onKeyDown={onInputKeyDown}
            placeholder="Tìm màn hình, mã đề tài hoặc tên đề tài… (gõ từ 2 ký tự)"
            aria-label="Tìm nhanh màn hình"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-block">Esc</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              {searching ? 'Đang tìm kiếm…' : 'Không tìm thấy màn hình hoặc đề tài phù hợp.'}
            </p>
          ) : (
            <div role="listbox" aria-label="Kết quả điều hướng" className="space-y-0.5">
              {items.map((item, idx) => {
                const Icon = item.kind === 'topic'
                  ? FileStack
                  : item.kind === 'repo'
                    ? Archive
                    : (iconMap[item.to] ?? (item.to === '/ho-so' ? UserRound : item.to === '/doi-mat-khau' ? KeyRound : Search));
                const selected = idx === clampedIndex;
                return (
                  <button
                    key={item.id}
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
                    <span className="hidden max-w-44 truncate text-xs text-muted-foreground sm:inline">{item.group}</span>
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
