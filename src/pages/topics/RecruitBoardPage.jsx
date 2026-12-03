import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { qs, searchTerm } from '../../lib/format.js';
import { useCatalog } from '../../lib/queries.js';
import { pickPage, useUrlParams } from '../../lib/urlParams.js';
import { ArrowUpRight, Layers, Plus, UserRound } from 'lucide-react';
import { DebouncedInput, FilterSelect } from '../../components/ListFilters.jsx';
import { Badge, PageHeader, Pager, QueryBox, btnGhost, btnPrimary, initials } from '../../components/ui.jsx';

// Nhãn và màu của đơn ứng tuyển "của tôi" (UI §12.6); dùng chung với trang chi tiết và "Đơn ứng tuyển"
export const APPLICATION_LABEL = { PENDING: 'Đang chờ duyệt', ACCEPTED: 'Đã được nhận', DECLINED: 'Bị từ chối', WITHDRAWN: 'Đã rút' };
export const APPLICATION_TONE = { PENDING: 'blue', ACCEPTED: 'green', DECLINED: 'red', WITHDRAWN: 'slate' };

// R26 – UI §12.6, API_GD7 §4.2: bảng tin đề tài giảng viên đang tuyển. Lọc/tìm/phân trang ở server, trạng thái nằm trên URL.
export function RecruitBoardPage() {
  const { user } = useAuth();
  const u = useUrlParams();
  const params = { roundId: u.get('roundId'), fieldId: u.get('fieldId'), lecturerId: u.get('lecturerId'), q: u.get('q').slice(0, 200), page: pickPage(u.get('page')) };
  const rounds = useQuery({ queryKey: ['rounds', 'all'], queryFn: async () => (await api('/rounds?pageSize=100')).items });
  const fields = useCatalog('fields');
  // API danh sách giảng viên tính hạn mức theo đợt → chỉ lọc theo giảng viên khi đã chọn đợt
  const lecturers = useQuery({
    queryKey: ['lecturers', 'board-filter', params.roundId], enabled: Boolean(params.roundId),
    queryFn: async () => (await api(`/lecturers${qs({ roundId: params.roundId, pageSize: 100 })}`)).items,
  });
  const query = useQuery({
    queryKey: ['recruitments', 'list', params],
    queryFn: () => api(`/recruitments${qs({ ...params, q: searchTerm(params.q), pageSize: 12 })}`),
    placeholderData: keepPreviousData,
  });
  return (
    <section>
      <PageHeader
        eyebrow="Tuyển thành viên"
        title="Đề tài tuyển sinh viên"
        description="Khám phá các đề tài do giảng viên đề xuất đang tìm sinh viên đồng hành."
      >
        {user?.role === 'LECTURER' && <Link to="/de-tai/moi" className={btnPrimary}><Plus aria-hidden="true" className="size-4" />Công bố đề tài tuyển sinh viên</Link>}
      </PageHeader>
      <div className="grid gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
        <DebouncedInput label="Tìm kiếm" value={params.q} onCommit={(v) => u.set('q', v)} placeholder="Tên, từ khóa" />
        <FilterSelect label="Đợt" value={params.roundId} onChange={(v) => { u.set('roundId', v); if (params.lecturerId) u.set('lecturerId', ''); }} placeholder="Mọi đợt"
          options={(rounds.data ?? []).map((r) => ({ value: r.id, label: `${r.name} (${r.academicYear})` }))} />
        <FilterSelect label="Lĩnh vực" value={params.fieldId} onChange={(v) => u.set('fieldId', v)} placeholder="Mọi lĩnh vực"
          options={(fields.data ?? []).map((f) => ({ value: f.id, label: f.name }))} />
        <FilterSelect label="Giảng viên" value={params.lecturerId} onChange={(v) => u.set('lecturerId', v)} placeholder={params.roundId ? 'Mọi giảng viên' : 'Chọn đợt trước'}
          options={(lecturers.data ?? []).map((l) => ({ value: l.id, label: `${l.code} – ${l.fullName}` }))} />
      </div>
      {u.any && <button type="button" className={`${btnGhost} mt-3`} onClick={u.clear}>Xóa bộ lọc</button>}
      <div className="mt-4">
        <QueryBox query={query} empty={u.any ? 'Không có đề tài nào khớp bộ lọc.' : 'Hiện chưa có đề tài nào đang tuyển sinh viên.'} isEmpty={(d) => d.items.length === 0}>
          {(d) => (
            <>
              <ul className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
                {d.items.map((t) => <RecruitCard key={t.topicId} item={t} />)}
              </ul>
              <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => u.set('page', p > 1 ? String(p) : '')} />
            </>
          )}
        </QueryBox>
      </div>
    </section>
  );
}

// Thẻ một đề tài đang tuyển: mã, tên, giảng viên, số chỗ còn lại và trạng thái đơn của tôi.
function RecruitCard({ item: t }) {
  const left = Math.max(t.recruitSlots - t.acceptedCount, 0);
  return (
    <li className="bento-tile bento-tile-interactive group flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-muted-foreground tabular-nums">{t.code}</span>
        <Badge tone={left > 0 ? 'green' : 'amber'}>Còn {left} chỗ</Badge>
      </div>
      <Link to={`/tuyen-sinh/${t.topicId}`} className="flex items-start justify-between gap-2 break-words text-base font-bold text-blue-900 underline-offset-4 group-hover:text-blue-700 group-hover:underline">
        <span><span className="sr-only">{t.code} – </span>{t.title}</span>
        <ArrowUpRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-700" />
      </Link>
      <p className="line-clamp-3 break-words text-sm leading-relaxed text-muted-foreground">{t.summaryExcerpt}</p>
      <div className="mt-auto space-y-2 border-t border-border/70 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-blue-50 text-[10px] font-bold text-blue-800">{initials(t.lecturer?.fullName ?? '')}</span>
            {t.lecturer?.fullName ? `Giảng viên ${t.lecturer.fullName}` : <><UserRound aria-hidden="true" className="size-3.5" />Chưa rõ</>}
          </span>
          {t.field?.name && <span className="inline-flex items-center gap-1"><Layers aria-hidden="true" className="size-3.5" />{t.field.name}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">{t.round?.name}</span>
          {t.round?.registrationOpen === false && <Badge tone="amber">Đã đóng đăng ký</Badge>}
          {t.myApplication && <Badge tone={APPLICATION_TONE[t.myApplication.status]}>{APPLICATION_LABEL[t.myApplication.status] ?? t.myApplication.status}</Badge>}
        </div>
      </div>
    </li>
  );
}
