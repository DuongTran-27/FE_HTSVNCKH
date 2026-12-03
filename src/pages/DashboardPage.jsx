import { useQueries, useQuery } from '@tanstack/react-query';
import { ROLE_LABEL, TOPIC_STATUS_LABEL } from '@nckh/shared';
import { Link } from 'react-router';
import {
  Archive, ArrowUpRight, BarChart3, CalendarRange, ClipboardCheck, Compass, FileStack, GitPullRequestArrow, Mail,
  PencilLine, PlayCircle, Plus, Sparkles, UserCheck, Users,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { fmtDateTime } from '../lib/format.js';
import { Badge, PageHeader, QueryBox, STATUS_TONE, btnPrimary, card } from '../components/ui.jsx';
import { cn } from '@/lib/utils';

// Ô số liệu theo vai trò: [nhãn, API danh sách (lấy total, pageSize=1), trang đích, biểu tượng, tông màu nhấn].
// Chỉ dùng API danh sách sẵn có nên phạm vi dữ liệu do backend lọc theo người gọi (FR25).
const PENDING_CR = ['Yêu cầu thay đổi đang chờ', '/change-requests?status=PENDING&pageSize=1', '/yeu-cau', GitPullRequestArrow, 'amber'];
const TILES = {
  STUDENT: [
    ['Đề tài của tôi', '/topics?pageSize=1', '/de-tai', FileStack, 'blue'],
    ['Cần chỉnh sửa', '/topics?status=NEEDS_REVISION&pageSize=1', '/de-tai?status=NEEDS_REVISION', PencilLine, 'amber'],
    ['Lời mời đang chờ', '/invitations?status=PENDING&pageSize=1', '/loi-moi', Mail, 'green'],
    PENDING_CR,
  ],
  LECTURER: [
    ['Đề nghị chờ phản hồi', '/advisor-requests?status=PENDING&pageSize=1', '/de-nghi-huong-dan', UserCheck, 'amber'],
    ['Đề tài hướng dẫn', '/topics?pageSize=1', '/de-tai', FileStack, 'blue'],
    ['Đang thực hiện', '/topics?status=IN_PROGRESS&pageSize=1', '/de-tai?status=IN_PROGRESS', PlayCircle, 'green'],
    PENDING_CR,
  ],
  STAFF: [
    ['Hồ sơ chờ xét duyệt', '/topics?status=UNDER_REVIEW&pageSize=1', '/xet-duyet', ClipboardCheck, 'amber'],
    ['Đề tài', '/topics?pageSize=1', '/de-tai', FileStack, 'blue'],
    ['Đang thực hiện', '/topics?status=IN_PROGRESS&pageSize=1', '/de-tai?status=IN_PROGRESS', PlayCircle, 'green'],
    PENDING_CR,
  ],
  ADMIN: [
    ['Tài khoản', '/users?pageSize=1', '/quan-ly/tai-khoan', Users, 'blue'],
    ['Kho đề tài', '/repository?pageSize=1', '/kho', Archive, 'green'],
  ],
};

const TONE_STYLE = {
  blue: { icon: 'bg-blue-50 text-blue-700 ring-1 ring-blue-100', bar: 'bg-blue-600', fill: 'fill-blue-600' },
  amber: { icon: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70', bar: 'bg-amber-500', fill: 'fill-amber-500' },
  green: { icon: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70', bar: 'bg-emerald-500', fill: 'fill-emerald-500' },
};

// Lối tắt thao tác nhanh theo vai trò (chỉ dẫn đường, không gọi thêm API)
const QUICK_ACTIONS = {
  STUDENT: [
    { to: '/de-tai/moi', label: 'Đăng ký đề tài mới', desc: 'Khởi tạo hồ sơ ý tưởng NCKH', icon: Plus, accent: true },
    { to: '/tuyen-sinh', label: 'Tìm đề tài tuyển thành viên', desc: 'Ứng tuyển vào nhóm đang mở', icon: Compass },
    { to: '/kho', label: 'Khám phá kho lưu trữ', desc: 'Tham khảo đề tài đã nghiệm thu', icon: Archive },
  ],
  LECTURER: [
    { to: '/de-tai/moi', label: 'Đề xuất đề tài mới', desc: 'Tạo đề tài và mở tuyển sinh viên', icon: Plus, accent: true },
    { to: '/cham-bao-ve', label: 'Chấm điểm bảo vệ', desc: 'Xem lịch hội đồng được phân công', icon: ClipboardCheck },
    { to: '/thong-ke', label: 'Thống kê hướng dẫn', desc: 'Tổng hợp tiến độ theo đợt', icon: BarChart3 },
  ],
  STAFF: [
    { to: '/xet-duyet', label: 'Mở hàng đợi duyệt', desc: 'Xử lý các hồ sơ đang chờ thẩm định', icon: ClipboardCheck, accent: true },
    { to: '/hoi-dong', label: 'Điều phối hội đồng', desc: 'Thành lập hội đồng và phân công', icon: Users },
    { to: '/quan-ly/dot', label: 'Quản lý đợt nghiên cứu', desc: 'Cấu hình hạn nộp và quy trình', icon: CalendarRange },
  ],
  ADMIN: [
    { to: '/quan-ly/tai-khoan/moi', label: 'Cấp tài khoản mới', desc: 'Tạo đơn lẻ hoặc nhập từ CSV', icon: Plus, accent: true },
    { to: '/quan-ly/danh-muc/khoa', label: 'Danh mục đơn vị', desc: 'Quản lý danh sách khoa trực thuộc', icon: Compass },
  ],
};

// Danh sách đề tài cần để ý (5 dòng) dưới các ô số liệu; ADMIN không có quyền nghiệp vụ nên không có
const RECENT = {
  STUDENT: ['Đề tài cập nhật gần đây', '/topics?sort=updatedAt_desc&pageSize=5', (t) => `/de-tai/${t.id}`, '/de-tai'],
  LECTURER: ['Đề tài hướng dẫn cập nhật gần đây', '/topics?sort=updatedAt_desc&pageSize=5', (t) => `/de-tai/${t.id}`, '/de-tai'],
  STAFF: ['Hồ sơ chờ xét duyệt lâu nhất', '/topics?status=UNDER_REVIEW&sort=updatedAt_asc&pageSize=5', (t) => `/xet-duyet/${t.id}`, '/xet-duyet'],
};

function RecentTopics({ spec: [title, url, linkOf, all] }) {
  const query = useQuery({ queryKey: ['dashboard', url], queryFn: () => api(url) });
  return (
    <section className={`${card} h-full`}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">Hiển thị tối đa 5 hồ sơ ưu tiên gần nhất</p>
        </div>
        <Link to={all} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50">
          Xem tất cả<ArrowUpRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
      <QueryBox query={query} empty="Chưa có đề tài nào." isEmpty={(d) => d.items.length === 0}>
        {(d) => (
          <div className="divide-y">
            {d.items.map((t) => (
              <Link key={t.id} to={linkOf(t)} className="-mx-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl px-3 py-3 transition-colors hover:bg-muted/70">
                <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">{t.code}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">{t.title}</span>
                <Badge tone={STATUS_TONE[t.status]}>{TOPIC_STATUS_LABEL[t.status]}</Badge>
                <span className="w-32 shrink-0 text-right text-xs text-muted-foreground">{fmtDateTime(t.updatedAt)}</span>
              </Link>
            ))}
          </div>
        )}
      </QueryBox>
    </section>
  );
}

function BentoDistribution({ tiles, results }) {
  const counts = tiles.map(([label, , , , tone], i) => ({
    label,
    tone,
    value: typeof results[i]?.data === 'number' ? results[i].data : 0,
  }));
  const sum = counts.reduce((acc, c) => acc + c.value, 0);
  const segments = counts.reduce((acc, c) => {
    if (sum <= 0 || c.value <= 0) return acc;
    const x = acc.offset;
    const w = (c.value / sum) * 100;
    acc.offset += w;
    acc.items.push({ ...c, x, w });
    return acc;
  }, { offset: 0, items: [] }).items;
  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Tỷ trọng khối lượng công việc</h2>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">{sum} mục</span>
      </div>
      <svg aria-hidden="true" viewBox="0 0 100 6" preserveAspectRatio="none" className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-muted">
        {segments.map((s) => (
          <rect key={s.label} x={s.x} y={0} width={s.w} height={6} className={TONE_STYLE[s.tone]?.fill ?? 'fill-blue-600'} />
        ))}
      </svg>
      <div className="mt-3 space-y-1.5">
        {counts.map((c) => (
          <div key={c.label} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
              <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', TONE_STYLE[c.tone]?.bar ?? 'bg-blue-600')} />
              <span className="truncate">{c.label}</span>
            </span>
            <span className="font-semibold text-foreground tabular-nums">{sum > 0 ? `${Math.round((c.value / sum) * 100)}%` : '0%'}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// /tong-quan – trang tổng quan sau đăng nhập (Bento Grid)
export function DashboardPage() {
  const { user } = useAuth();
  const role = user?.role;
  const tiles = TILES[role] ?? [];
  const actions = QUICK_ACTIONS[role] ?? [];
  const results = useQueries({
    queries: tiles.map(([, url]) => ({ queryKey: ['dashboard', url], queryFn: async () => (await api(url)).total })),
  });
  const primaryAction = actions.find((a) => a.accent);
  return (
    <section className="space-y-6">
      <PageHeader
        eyebrow={ROLE_LABEL[role] ?? 'Không gian làm việc'}
        title={`Xin chào, ${user?.fullName ?? ''}`}
        description="Tóm tắt những việc đang chờ bạn."
      >
        {primaryAction && (
          <Link to={primaryAction.to} className={btnPrimary}>
            <primaryAction.icon aria-hidden="true" className="size-4" />
            {primaryAction.label}
          </Link>
        )}
      </PageHeader>

      <ul className={cn('grid gap-4 sm:grid-cols-2', tiles.length > 2 && 'xl:grid-cols-4')}>
        {tiles.map(([label, url, to, Icon, tone], i) => {
          const q = results[i];
          const style = TONE_STYLE[tone] ?? TONE_STYLE.blue;
          return (
            <li key={url}>
              <Link
                to={to}
                className="group bento-tile bento-tile-interactive relative flex h-full items-center gap-4 overflow-hidden p-5"
              >
                <span aria-hidden="true" className={cn('absolute inset-y-4 left-0 w-1 rounded-r-full', style.bar)} />
                <span className={cn('grid size-12 shrink-0 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-105', style.icon)}>
                  <Icon aria-hidden="true" className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-muted-foreground">{label}</span>
                  {q.isPending ? (
                    <span role="status" className="mt-1.5 block h-8 w-14 animate-pulse rounded-md bg-muted"><span className="sr-only">Đang tải…</span></span>
                  ) : (
                    <span className={cn('mt-0.5 block text-3xl font-bold tracking-tight tabular-nums', q.isError && 'text-base font-medium text-red-700')}>
                      {q.isError ? 'Không tải được' : q.data}
                    </span>
                  )}
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-700" />
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="grid gap-6 lg:grid-cols-12">
        {RECENT[role] && (
          <div className="lg:col-span-8">
            <RecentTopics spec={RECENT[role]} />
          </div>
        )}
        <div className={cn('space-y-6', RECENT[role] ? 'lg:col-span-4' : 'lg:col-span-12')}>
          <BentoDistribution tiles={tiles} results={results} />
          {actions.length > 0 && (
            <section className={card}>
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles aria-hidden="true" className="size-4 text-vlu-red" />
                Thao tác nhanh
              </h2>
              <div className={cn('mt-3 grid gap-2.5', !RECENT[role] && 'sm:grid-cols-2')}>
                {actions.map((a) => (
                  <Link
                    key={a.to}
                    to={a.to}
                    className="group flex items-center gap-3 rounded-xl border bg-muted/35 p-3 transition-colors hover:border-blue-200 hover:bg-blue-50/70"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-blue-700 shadow-xs ring-1 ring-border/70">
                      <a.icon aria-hidden="true" className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">{a.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{a.desc}</span>
                    </span>
                    <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
