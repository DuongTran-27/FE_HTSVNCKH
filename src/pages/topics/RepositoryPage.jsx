import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { DOCUMENT_STAGE_LABEL, FINAL_RESULT_LABEL, REPOSITORY_RESULTS, TOPIC_ORIGIN_LABEL } from '@nckh/shared';
import { api } from '../../lib/api.js';
import { fmtSize } from '../../lib/execution.js';
import { fmtDateTime, fmtScore, qs, searchTerm } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import { useCatalog } from '../../lib/queries.js';
import { pickEnum, pickPage, pickYear, useUrlParams } from '../../lib/urlParams.js';
import { DebouncedInput, FilterSelect } from '../../components/ListFilters.jsx';
import { Badge, Pager, QueryBox, btnGhost } from '../../components/ui.jsx';

// R25 – API_GD2 §9.2. Chỉ hiện đúng các trường API trả (không thành viên, GVHD, file)
export function RepositoryPage() {
  const u = useUrlParams();
  const fields = useCatalog('fields');
  const params = {
    academicYear: pickYear(u.get('academicYear')), fieldId: u.get('fieldId'),
    result: pickEnum(u.get('result'), REPOSITORY_RESULTS), q: u.get('q').slice(0, 200), page: pickPage(u.get('page')),
  };
  const query = useQuery({ queryKey: ['repository', params], queryFn: () => api(`/repository${qs({ ...params, q: searchTerm(params.q), pageSize: 20 })}`), placeholderData: keepPreviousData });
  const yearBad = u.get('academicYear') && !params.academicYear;
  return (
    <section>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Kho đề tài</h1>
      <div className="mt-4 grid gap-3 rounded-xl border bg-card p-4 shadow-sm sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
        <DebouncedInput label="Tìm kiếm" value={params.q} onCommit={(v) => u.set('q', v)} placeholder="Mã, tên, từ khóa" />
        <div>
          <DebouncedInput label="Năm học" value={u.get('academicYear')} onCommit={(v) => u.set('academicYear', v)} placeholder="2026-2027" maxLength={9} />
          {yearBad && <p className="mt-1 text-sm text-red-700">Năm học dạng 2026-2027</p>}
        </div>
        <FilterSelect label="Lĩnh vực" value={params.fieldId} onChange={(v) => u.set('fieldId', v)} placeholder="Mọi lĩnh vực"
          options={(fields.data ?? []).map((f) => ({ value: f.id, label: f.name }))} />
        <FilterSelect label="Kết quả" value={params.result} onChange={(v) => u.set('result', v)} placeholder="Mọi kết quả"
          options={REPOSITORY_RESULTS.map((r) => ({ value: r, label: FINAL_RESULT_LABEL[r] }))} />
      </div>
      {u.any && <button type="button" className={`${btnGhost} mt-2`} onClick={u.clear}>Xóa bộ lọc</button>}
      <div className="mt-3">
        <QueryBox query={query} empty={u.any ? 'Không có đề tài nào khớp bộ lọc.' : 'Kho chưa có đề tài nào đã đóng đạt.'} isEmpty={(d) => d.items.length === 0}>
          {(d) => (
            <>
              <ul className="space-y-2">
                {d.items.map((t) => (
                  <li key={t.code} className="rounded-xl border bg-card p-4 shadow-sm">
                    <Link to={`/kho/${encodeURIComponent(t.code)}`} className="break-words font-medium text-blue-700 underline-offset-4 hover:underline">{t.code} – {t.title}</Link>
                    <p className="mt-1 break-words text-sm text-slate-800">{t.summaryExcerpt}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                      {t.field?.name} · {t.academicYear} <Badge tone="green">{FINAL_RESULT_LABEL[t.result] ?? t.result}</Badge>
                    </p>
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

export function RepositoryDetailPage() {
  const { code } = useParams();
  const [downloadingId, setDownloadingId] = useState(null);
  const query = useQuery({ queryKey: ['repository', 'item', code], queryFn: async () => (await api(`/repository/${encodeURIComponent(code)}`)).topic });
  const downloadDoc = async (docId) => {
    setDownloadingId(docId);
    try {
      const { url } = await api(`/repository/${encodeURIComponent(code)}/documents/${docId}/download-url`, { method: 'POST', body: {} });
      window.location.assign(url);
    } catch (err) {
      if (!err.sessionExpired) toast(err.message, { type: 'error' });
    } finally {
      setDownloadingId(null);
    }
  };
  return (
    <section>
      {query.error?.status === 404 ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          <p>Đề tài không có trong kho</p>
          <Link to="/kho" className={`${btnGhost} mt-2`}>Về kho đề tài</Link>
        </div>
      ) : (
        <QueryBox query={query}>
          {(t) => (
            <div className="space-y-4">
              <Link to="/kho" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 underline-offset-4 hover:underline">
                <ArrowLeft className="size-4" aria-hidden="true" /> Về kho đề tài
              </Link>
              <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="green">{FINAL_RESULT_LABEL[t.result] ?? t.result}</Badge>
                  {t.origin && <Badge tone="blue">{TOPIC_ORIGIN_LABEL[t.origin] ?? t.origin}</Badge>}
                  {t.finalScore != null && <Badge tone="amber">Điểm tổng: {fmtScore(t.finalScore)} / 10</Badge>}
                </div>
                <h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">{t.code} – {t.title}</h1>
                <dl className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div><dt className="text-slate-500">Khoa</dt><dd className="font-medium text-slate-900">{t.faculty?.name ?? '—'}</dd></div>
                  <div><dt className="text-slate-500">Lĩnh vực</dt><dd className="font-medium text-slate-900">{t.field?.name ?? '—'}</dd></div>
                  <div><dt className="text-slate-500">Năm học</dt><dd className="font-medium text-slate-900">{t.academicYear ?? '—'}</dd></div>
                  <div><dt className="text-slate-500">Đợt thực hiện</dt><dd className="font-medium text-slate-900">{t.roundName ?? '—'}</dd></div>
                  <div><dt className="text-slate-500">Giảng viên hướng dẫn</dt><dd className="font-medium text-slate-900">{t.advisor?.fullName ?? '—'}</dd></div>
                  <div><dt className="text-slate-500">Ngày nghiệm thu</dt><dd className="font-medium text-slate-900">{t.closedAt ? fmtDateTime(t.closedAt) : '—'}</dd></div>
                  <div><dt className="text-slate-500">Điểm tổng (hội đồng)</dt><dd className="font-medium text-slate-900">{t.finalScore != null ? `${fmtScore(t.finalScore)} / 10` : 'Chưa chấm qua hội đồng'}</dd></div>
                  <div><dt className="text-slate-500">Điểm quá trình</dt><dd className="font-medium text-slate-900">{t.processScore != null ? `${fmtScore(t.processScore)} / 10` : '—'}</dd></div>
                  <div><dt className="text-slate-500">Nguồn đề tài</dt><dd className="font-medium text-slate-900">{TOPIC_ORIGIN_LABEL[t.origin] ?? '—'}</dd></div>
                </dl>
                {!!t.members?.length && (
                  <div className="space-y-1.5">
                    <h2 className="text-sm font-semibold text-slate-700">Người thực hiện ({t.members.length})</h2>
                    <ul className="flex flex-wrap gap-2">
                      {t.members.map((m, idx) => (
                        <li key={`${m.fullName}-${idx}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm">
                          <span className="font-medium text-slate-900">{m.fullName}</span>
                          <Badge tone={m.role === 'LEADER' ? 'blue' : 'slate'}>{m.role === 'LEADER' ? 'Trưởng nhóm' : 'Thành viên'}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {!!t.keywords?.length && (
                  <div className="space-y-1.5">
                    <h2 className="text-sm font-semibold text-slate-700">Từ khóa</h2>
                    <div className="flex flex-wrap gap-1.5">
                      {t.keywords.map((kw) => <Badge key={kw}>{kw}</Badge>)}
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm sm:p-6">
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold">Tóm tắt đề tài</h2>
                  <p className="whitespace-pre-wrap break-words leading-relaxed text-slate-800">{t.summary || 'Chưa có tóm tắt.'}</p>
                </div>
                <div className="space-y-1.5 border-t pt-4">
                  <h2 className="text-lg font-bold">Mục tiêu nghiên cứu</h2>
                  <p className="whitespace-pre-wrap break-words leading-relaxed text-slate-800">{t.objectives || 'Chưa có mô tả mục tiêu.'}</p>
                </div>
              </div>
              <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm sm:p-6">
                <h2 className="text-lg font-bold">Tài liệu đã nộp của dự án ({t.documents?.length ?? 0})</h2>
                {!t.documents?.length ? (
                  <p className="text-sm text-slate-600">Chưa có tài liệu nào được nộp.</p>
                ) : (
                  <ul className="space-y-2">
                    {t.documents.map((d) => {
                      const safeLink = d.externalUrl?.startsWith('https://') ? d.externalUrl : null;
                      return (
                        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold">Phiên bản {d.version}</span>
                              <Badge>{DOCUMENT_STAGE_LABEL[d.stage] ?? d.stage}</Badge>
                              {d.milestoneName && <span className="text-xs font-medium text-slate-600">Mốc: {d.milestoneName}</span>}
                              {d.isLatest && <Badge tone="green">Mới nhất</Badge>}
                              {d.kind === 'LINK' && <Badge>Đường dẫn</Badge>}
                            </div>
                            <p className="break-all text-sm text-slate-900">{d.fileName}{d.sizeBytes != null && ` · ${fmtSize(d.sizeBytes)}`}</p>
                            <p className="text-xs text-slate-500">Nộp lúc {fmtDateTime(d.uploadedAt)}</p>
                          </div>
                          <div className="shrink-0">
                            {d.kind === 'FILE' && (
                              <button type="button" className={btnGhost} disabled={downloadingId === d.id} onClick={() => downloadDoc(d.id)}>
                                {downloadingId === d.id ? 'Đang xử lý…' : 'Tải về'}
                              </button>
                            )}
                            {safeLink && <a href={safeLink} target="_blank" rel="noopener noreferrer" className={btnGhost}>Mở đường dẫn</a>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </QueryBox>
      )}
    </section>
  );
}
