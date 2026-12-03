import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FINAL_RESULT_LABEL, TOPIC_STATUS_LABEL } from '@nckh/shared';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { fmtDateTime, qs, searchTerm } from '../../lib/format.js';
import { useCatalog } from '../../lib/queries.js';
import { pickEnum, pickPage, pickYear, useUrlParams } from '../../lib/urlParams.js';
import { DebouncedInput, FilterSelect } from '../../components/ListFilters.jsx';
import { SimilarityLevelCell } from '../../components/SimilarityPanel.jsx';
import { ArrowUpRight, CalendarRange, Layers, LayoutGrid, List, Mail, Plus, SlidersHorizontal, UserRound, Users } from 'lucide-react';
import { Badge, PageHeader, Pager, QueryBox, STATUS_TONE, btnGhost, btnPrimary } from '../../components/ui.jsx';

const TITLE = { STUDENT: 'Đề tài của tôi', LECTURER: 'Đề tài hướng dẫn', STAFF: 'Đề tài của khoa' };
const SORTS = { updatedAt_desc: 'Mới cập nhật', updatedAt_asc: 'Cập nhật cũ nhất', code_asc: 'Mã đề tài', title_asc: 'Tên đề tài' };
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const STUCK = ['DRAFT', 'WAITING_ADVISOR', 'HAS_ADVISOR'];

// R4 – API_GD2 §9.1. Lọc, sắp xếp, phân trang ở server; trạng thái nằm trên URL
export function TopicListPage() {
  const { user } = useAuth();
  const here = useLocation();
  const u = useUrlParams();
  const isStaff = user?.role === 'STAFF';
  const isStudent = user?.role === 'STUDENT';
  const params = {
    roundId: u.get('roundId'), academicYear: pickYear(u.get('academicYear')), fieldId: u.get('fieldId'),
    lecturerId: isStaff ? u.get('lecturerId') : '',
    status: pickEnum(u.get('status'), Object.keys(TOPIC_STATUS_LABEL)), result: pickEnum(u.get('result'), Object.keys(FINAL_RESULT_LABEL)),
    q: u.get('q').slice(0, 200), sort: pickEnum(u.get('sort'), Object.keys(SORTS)), page: pickPage(u.get('page')),
  };
  const rounds = useQuery({ queryKey: ['rounds', 'all'], queryFn: async () => (await api('/rounds?pageSize=100')).items });
  const fields = useCatalog('fields');
  const [lecturerQ, setLecturerQ] = useState(''); // UI §4.4: ô tìm kiếm gọi API `q`, không giới hạn 100 GV đầu
  const lecturers = useQuery({ queryKey: ['users', 'lecturers-filter', lecturerQ], enabled: isStaff, queryFn: async () => (await api(`/users${qs({ role: 'LECTURER', q: lecturerQ, pageSize: 50 })}`)).items });
  const lecturerOptions = (lecturers.data ?? []).map((l) => ({ value: l.id, label: `${l.code} – ${l.fullName}` }));
  // GV đang lọc (từ URL) có thể không nằm trong kết quả tìm → vẫn giữ làm lựa chọn để ô chọn khớp bộ lọc
  if (params.lecturerId && !lecturerOptions.some((o) => o.value === params.lecturerId)) lecturerOptions.unshift({ value: params.lecturerId, label: 'Giảng viên đang lọc' });
  const invitations = useQuery({ queryKey: ['invitations', 'banner'], enabled: isStudent, queryFn: () => api('/invitations?status=PENDING&pageSize=1') });
  const query = useQuery({
    queryKey: ['topics', 'list', params],
    queryFn: () => api(`/topics${qs({ ...params, q: searchTerm(params.q), pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
  const pending = invitations.data?.total ?? 0;
  const yearBad = u.get('academicYear') && !params.academicYear;
  const [view, setView] = useState('grid');
  const filters = (
    <div className="mt-3 grid gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
      <DebouncedInput label="Tìm kiếm" value={params.q} onCommit={(v) => u.set('q', v)} placeholder="Mã, tên, từ khóa" />
      <FilterSelect label="Đợt" value={params.roundId} onChange={(v) => u.set('roundId', v)} placeholder="Mọi đợt"
        options={(rounds.data ?? []).map((r) => ({ value: r.id, label: `${r.name} (${r.academicYear})` }))} />
      <div>
        <DebouncedInput label="Năm học" value={u.get('academicYear')} onCommit={(v) => u.set('academicYear', v)} placeholder="2026-2027" maxLength={9} />
        {yearBad && <p className="mt-1 text-sm text-red-700">Năm học dạng 2026-2027</p>}
      </div>
      <FilterSelect label="Lĩnh vực" value={params.fieldId} onChange={(v) => u.set('fieldId', v)} placeholder="Mọi lĩnh vực"
        options={(fields.data ?? []).map((f) => ({ value: f.id, label: f.name }))} />
      {isStaff && (
        <div>
          <DebouncedInput label="Tìm giảng viên" value={lecturerQ} onCommit={setLecturerQ} placeholder="Mã hoặc họ tên" />
          <FilterSelect label="Giảng viên hướng dẫn" value={params.lecturerId} onChange={(v) => u.set('lecturerId', v)} placeholder="Mọi giảng viên" options={lecturerOptions} />
        </div>
      )}
      <FilterSelect label="Trạng thái" value={params.status} onChange={(v) => u.set('status', v)} placeholder="Mọi trạng thái" options={toOptions(TOPIC_STATUS_LABEL)} />
      <FilterSelect label="Kết quả" value={params.result} onChange={(v) => u.set('result', v)} placeholder="Mọi kết quả" options={toOptions(FINAL_RESULT_LABEL)} />
      <FilterSelect label="Sắp xếp" value={params.sort} onChange={(v) => u.set('sort', v)} placeholder="Mới cập nhật" options={toOptions(SORTS)} />
    </div>
  );
  return (
    <section>
      <PageHeader
        eyebrow="Quản lý đề tài"
        title={TITLE[user?.role] ?? 'Đề tài'}
        description={isStaff ? 'Theo dõi toàn bộ hồ sơ đề tài thuộc phạm vi khoa quản lý.' : 'Theo dõi tiến độ, hồ sơ và trạng thái xét duyệt từng đề tài.'}
      >
        <div className="inline-flex rounded-xl border bg-card p-1 shadow-xs" role="group" aria-label="Chế độ hiển thị">
          <button
            type="button"
            onClick={() => setView('grid')}
            aria-pressed={view === 'grid'}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${view === 'grid' ? 'bg-blue-50 text-blue-900' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <LayoutGrid aria-hidden="true" className="size-3.5" />Lưới
          </button>
          <button
            type="button"
            onClick={() => setView('list')}
            aria-pressed={view === 'list'}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${view === 'list' ? 'bg-blue-50 text-blue-900' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <List aria-hidden="true" className="size-3.5" />Danh sách
          </button>
        </div>
        {isStudent && <Link to="/de-tai/moi" className={btnPrimary}><Plus aria-hidden="true" className="size-4" />Tạo đề tài</Link>}
        {user?.role === 'LECTURER' && <Link to="/de-tai/moi" className={btnPrimary}><Plus aria-hidden="true" className="size-4" />Công bố đề tài tuyển sinh viên</Link>}
      </PageHeader>
      {isStudent && pending > 0 && (
        <p role="status" className="mb-4 flex items-center gap-2.5 rounded-2xl border border-blue-200 bg-blue-50/80 p-4 text-sm text-blue-900 shadow-xs">
          <Mail aria-hidden="true" className="size-4 shrink-0 text-blue-700" />
          <span>Bạn có {pending} lời mời đang chờ. <Link to="/loi-moi" className="font-semibold underline underline-offset-4">Xem lời mời</Link></span>
        </p>
      )}
      {isStaff && (
        <div className="mb-3 flex flex-wrap gap-2">
          <button type="button" className={`${btnGhost} rounded-full text-xs`} onClick={() => u.set('status', 'WAITING_ADVISOR')}>Đề tài chờ giảng viên hướng dẫn</button>
          <button type="button" className={`${btnGhost} rounded-full text-xs`} onClick={() => u.set('status', 'HAS_ADVISOR')}>Đề tài đã có giảng viên hướng dẫn, chưa gửi</button>
        </div>
      )}
      {isStaff ? filters : (
        <details className="mt-2" open={u.any}>
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-card px-3.5 text-sm font-semibold shadow-xs transition-colors hover:bg-muted/60">
            <SlidersHorizontal aria-hidden="true" className="size-4 text-blue-700" />Lọc
          </summary>
          {filters}
        </details>
      )}
      {u.any && <button type="button" className={`${btnGhost} mt-3`} onClick={u.clear}>Xóa bộ lọc</button>}
      <div className="mt-4">
        <QueryBox query={query} empty={u.any ? 'Không có đề tài nào khớp bộ lọc.' : (<>Chưa có đề tài nào.{isStudent && <Link to="/tuyen-sinh" className={`${btnGhost} mt-3 block`}>Xem đề tài giảng viên đang tuyển</Link>}</>)} isEmpty={(d) => d.items.length === 0}>
          {(d) => (
            <>
              <ul className={view === 'grid' ? 'grid gap-4 md:grid-cols-2' : 'space-y-3'}>
                {d.items.map((t) => (
                  <li key={t.id} className="bento-tile bento-tile-interactive group flex flex-col justify-between p-5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-muted-foreground tabular-nums">{t.code}</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={STATUS_TONE[t.status]}>{TOPIC_STATUS_LABEL[t.status]}</Badge>
                          {t.round?.registrationOpen === false && STUCK.includes(t.status) && <Badge tone="amber">Đã đóng đăng ký</Badge>}
                          {t.result && <Badge tone="green">{FINAL_RESULT_LABEL[t.result] ?? t.result}</Badge>}
                        </div>
                      </div>
                      <Link to={`/de-tai/${t.id}`} state={{ from: here.pathname + here.search }} className="mt-3 flex items-start justify-between gap-2 break-words text-base font-bold text-blue-900 underline-offset-4 group-hover:text-blue-700 group-hover:underline">
                        <span><span className="sr-only">{t.code} – </span>{t.title}</span>
                        <ArrowUpRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-700" />
                      </Link>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                        {t.round?.name && <span className="inline-flex items-center gap-1"><CalendarRange aria-hidden="true" className="size-3.5" />{t.round.name}</span>}
                        {t.field?.name && <span className="inline-flex items-center gap-1"><Layers aria-hidden="true" className="size-3.5" />{t.field.name}</span>}
                        <span className="inline-flex items-center gap-1"><UserRound aria-hidden="true" className="size-3.5" />GVHD: {t.advisor?.fullName ?? 'Chưa có'}</span>
                        <span className="inline-flex items-center gap-1"><Users aria-hidden="true" className="size-3.5" />{t.leader?.fullName} ({t.memberCount} thành viên)</span>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
                      <span>Trùng lặp: <SimilarityLevelCell level={t.latestSimilarityLevel} status={t.latestSimilarityStatus} unchecked={t.latestSubmission?.unchecked} /></span>
                      <span className="tabular-nums">Cập nhật {fmtDateTime(t.updatedAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
              <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => u.set('page', p > 1 ? String(p) : '')} />
            </>
          )}
        </QueryBox>
      </div>
    </section>
  );
}
