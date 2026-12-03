import { Link, useLocation, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { fmtDateTime, qs, searchTerm } from '../../lib/format.js';
import { useCatalog } from '../../lib/queries.js';
import { inputClass } from '../../components/FormField.jsx';
import { SimilarityLevelCell } from '../../components/SimilarityPanel.jsx';
import { ChevronRight, Clock, Search, Send } from 'lucide-react';
import { Badge, Options, PageHeader, Pager, QueryBox, btnGhost } from '../../components/ui.jsx';

// R16 – API_GD2 §9.1. Thứ tự đúng như server trả (updatedAt_asc), không sắp phía client
export function ReviewQueuePage() {
  const [sp, setSp] = useSearchParams();
  const here = useLocation();
  const roundId = sp.get('roundId') ?? '';
  const fieldId = sp.get('fieldId') ?? '';
  const q = sp.get('q') ?? '';
  const page = Number(sp.get('page')) || 1;
  const set = (k, v) => setSp((old) => {
    const n = new URLSearchParams(old);
    if (v) n.set(k, v); else n.delete(k);
    if (k !== 'page') n.delete('page');
    return n;
  });
  const rounds = useQuery({ queryKey: ['rounds', 'all'], queryFn: async () => (await api('/rounds?pageSize=100')).items });
  const fields = useCatalog('fields');
  const query = useQuery({
    queryKey: ['topics', 'review-queue', roundId, fieldId, q, page],
    queryFn: () => api(`/topics${qs({ status: 'UNDER_REVIEW', sort: 'updatedAt_asc', roundId, fieldId, q: searchTerm(q), page, pageSize: 20 })}`),
  });
  const now = Date.now();
  return (
    <section>
      <PageHeader eyebrow="Thẩm định hồ sơ" title="Hàng chờ xét duyệt" description="Hồ sơ gửi sớm nhất nằm trên cùng. Hồ sơ quá hạn xét duyệt được đánh dấu đỏ." />
      <div className="grid gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:grid-cols-3 sm:p-5">
        <select aria-label="Đợt" className={inputClass} value={roundId} onChange={(e) => set('roundId', e.target.value)}>
          <Options placeholder="Mọi đợt" options={(rounds.data ?? []).map((r) => ({ value: r.id, label: `${r.name} (${r.academicYear})` }))} />
        </select>
        <select aria-label="Lĩnh vực" className={inputClass} value={fieldId} onChange={(e) => set('fieldId', e.target.value)}>
          <Options placeholder="Mọi lĩnh vực" options={(fields.data ?? []).map((f) => ({ value: f.id, label: f.name }))} />
        </select>
        <form onSubmit={(e) => { e.preventDefault(); set('q', String(new FormData(e.currentTarget).get('q')).trim().slice(0, 200)); }} className="flex gap-2">
          <input name="q" aria-label="Tìm kiếm" defaultValue={q} maxLength={200} placeholder="Mã, tên, từ khóa" className={inputClass} />
          <button type="submit" className={btnGhost}><Search aria-hidden="true" className="size-4" />Tìm</button>
        </form>
      </div>
      <div className="mt-4">
        <QueryBox query={query} empty="Không có hồ sơ nào chờ xét duyệt." isEmpty={(d) => d.items.length === 0}>
          {(d) => (
            <>
              <ul className="space-y-3">
                {d.items.map((t) => {
                  const late = t.round.reviewDeadline && new Date(t.round.reviewDeadline).getTime() < now;
                  return (
                    <li key={t.id} className={`bento-tile bento-tile-interactive group relative p-5 pr-12 ${late ? 'border-red-200 border-l-4 border-l-red-600 bg-red-50/20' : 'border-l-4 border-l-blue-600'}`}>
                      <ChevronRight aria-hidden="true" className="absolute top-1/2 right-4 size-5 -translate-y-1/2 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700" />
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="blue">Lần gửi {t.latestSubmission?.seq}</Badge>
                        {late && <Badge tone="red">Quá hạn</Badge>}
                        <SimilarityLevelCell level={t.latestSimilarityLevel} status={t.latestSimilarityStatus} unchecked={t.latestSubmission?.unchecked} />
                      </div>
                      <Link to={`/xet-duyet/${t.id}`} state={{ from: here.pathname + here.search }} className="mt-2 block break-words text-base font-bold text-blue-900 underline-offset-4 group-hover:text-blue-700 group-hover:underline">
                        {t.code} – {t.title}
                      </Link>
                      <p className="mt-1.5 text-sm text-muted-foreground">{t.round.name} · Trưởng nhóm: <span className="font-medium text-foreground">{t.leader?.fullName}</span> ({t.memberCount} thành viên) · GVHD: <span className="font-medium text-foreground">{t.advisor?.fullName ?? 'Chưa có'}</span></p>
                      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Send aria-hidden="true" className="size-3.5" />Gửi lúc {fmtDateTime(t.latestSubmission?.createdAt)}</span>
                        <span className={`inline-flex items-center gap-1.5 tabular-nums ${late ? 'font-semibold text-red-700' : 'text-muted-foreground'}`}><Clock aria-hidden="true" className="size-3.5" />Hạn xét duyệt {fmtDateTime(t.round.reviewDeadline)}</span>
                      </p>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">Thứ tự gần đúng theo thời điểm gửi.</p>
              <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => set('page', String(p))} />
            </>
          )}
        </QueryBox>
      </div>
    </section>
  );
}
