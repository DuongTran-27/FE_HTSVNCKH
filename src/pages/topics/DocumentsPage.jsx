import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, FileText, Lock, Upload, X } from 'lucide-react';
import { DEFAULT_ROUND_CONFIG, DOCUMENT_STAGE_LABEL, MILESTONE_EVAL_LABEL, documentDraftUpdateSchema, documentLinkSchema, documentUploadFieldsSchema } from '@nckh/shared';
import { ApiError, api } from '../../lib/api.js';
import { execSubmit, fileError, fmtSize, useMilestones } from '../../lib/execution.js';
import { fmtDateTime, qs } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import { useCooldown } from '../../lib/useCooldown.js';
import { ExecShell } from '../../components/ExecShell.jsx';
import { FeedbackForm, FeedbackList } from '../../components/Feedback.jsx';
import { FormField } from '../../components/FormField.jsx';
import { PdfPreviewDialog, isPdfFile } from '../../components/PdfPreviewDialog.jsx';
import { Label } from '@/components/ui/label';
import { Badge, FormError, Options, Pager, QueryBox, btnGhost, btnPrimary } from '../../components/ui.jsx';

// Tab Tài liệu – FR11, FR24 (API_GD45 §5), nhận xét bản nộp + đánh giá mốc FR12 (§6.1)
export function DocumentsPage() {
  return <ExecShell title="Tài liệu">{(t) => <Documents topic={t} />}</ExecShell>;
}

function Documents({ topic: t }) {
  const p = t.permissions ?? {};
  const canUpload = Boolean(p.uploadProposal || p.uploadMilestone);
  const docs = useQuery({ queryKey: ['documents', t.id], queryFn: () => api(`/topics/${t.id}/documents`) });
  const drafts = useQuery({
    queryKey: ['document-drafts', t.id],
    enabled: canUpload,
    queryFn: async () => (await api(`/topics/${t.id}/document-drafts`)).items,
  });
  const ms = useMilestones(t.id);
  const milestones = ms.data ?? [];
  const docItems = docs.data?.items ?? [];
  const draftItems = drafts.data ?? [];
  const directUpload = Boolean(docs.data?.directUpload);
  // Chuỗi phiên bản: đề cương hoặc theo mốc (§5.1); API đã sắp theo mốc rồi version giảm dần
  const groups = new Map();
  for (const d of docItems) {
    const key = d.milestoneId ?? 'PROPOSAL';
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const groupTitle = (key) => (key === 'PROPOSAL' ? DOCUMENT_STAGE_LABEL.PROPOSAL : `Mốc: ${milestones.find((m) => m.id === key)?.name ?? '…'}`);
  return (
    <div className={canUpload ? 'grid gap-6 xl:grid-cols-12 xl:items-start' : 'space-y-5'}>
      {canUpload && (
        <div className="xl:col-span-5 xl:sticky xl:top-20">
          <SubmitForm topic={t} milestones={milestones} directUpload={directUpload} />
        </div>
      )}
      <div className={canUpload ? 'space-y-5 xl:col-span-7' : 'space-y-5'}>
        {canUpload && draftItems.length > 0 && (
          <section className="space-y-3 rounded-2xl border border-amber-300/90 bg-amber-50/45 p-4 shadow-xs sm:p-5" aria-label="Bản nháp tài liệu">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 font-bold text-amber-950">
                  <Lock aria-hidden="true" className="size-4 text-amber-700" />
                  Bản nháp của nhóm ({draftItems.length})
                </h2>
                <p className="mt-0.5 text-sm text-amber-900/90">Chỉ thành viên trong nhóm nhìn thấy. Giảng viên hướng dẫn chưa nhận được cho tới khi bạn bấm Nộp chính thức.</p>
              </div>
              <Badge tone="amber">Riêng tư</Badge>
            </div>
            <ul className="space-y-2.5">
              {draftItems.map((d) => <DraftRow key={d.id} topic={t} d={d} milestones={milestones} />)}
            </ul>
          </section>
        )}
        <QueryBox query={docs} empty="Chưa có tài liệu nào được nộp." isEmpty={(d) => (d?.items ?? []).length === 0}>
          {() => [...groups].map(([key, items]) => (
            <section key={key} className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <h2 className="break-words text-base font-bold">{groupTitle(key)}</h2>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">{items.length} phiên bản</span>
              </div>
              <ul className="space-y-3 border-l-2 border-border/80 pl-4">
                {items.map((d) => <DocumentRow key={d.id} topic={t} d={d} milestone={milestones.find((m) => m.id === d.milestoneId)} />)}
              </ul>
            </section>
          ))}
        </QueryBox>
      </div>
    </div>
  );
}

function DraftRow({ topic: t, d, milestones }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(null);
  const [preview, setPreview] = useState(false);
  const milestone = milestones.find((m) => m.id === d.milestoneId);
  const safeLink = d.externalUrl?.startsWith('https://') ? d.externalUrl : null;
  const stages = t.permissions?.uploadProposal ? ['PROPOSAL'] : ['MIDTERM', 'FINAL', 'OTHER'];

  const runAction = async (kind, fn, okMsg) => {
    setBusy(kind);
    try {
      await fn();
      if (okMsg) toast(okMsg, { type: 'success' });
    } catch (err) {
      if (!err.sessionExpired) toast(err.message, { type: 'error' });
    } finally {
      setBusy(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['document-drafts', t.id] }),
        qc.invalidateQueries({ queryKey: ['documents', t.id] }),
        qc.invalidateQueries({ queryKey: ['milestones', t.id] }),
      ]);
    }
  };

  const downloadDraft = () => runAction('download', async () => {
    const { url } = await api(`/document-drafts/${d.id}/download-url`, { method: 'POST', body: {} });
    window.location.assign(url);
  });

  const submitDraft = () => runAction('submit', () => api(`/document-drafts/${d.id}/submit`, { method: 'POST', body: {} }), 'Đã nộp tài liệu chính thức');

  const deleteDraft = () => runAction('delete', () => api(`/document-drafts/${d.id}`, { method: 'DELETE' }), 'Đã xóa bản nháp');

  return (
    <li className="space-y-2 rounded-xl border border-amber-200/90 bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="amber">Bản nháp</Badge>
        <Badge>{DOCUMENT_STAGE_LABEL[d.stage] ?? d.stage}</Badge>
        {milestone && <span className="text-sm font-medium text-slate-700">Mốc: {milestone.name}</span>}
        {d.kind === 'LINK' && <Badge>Đường dẫn</Badge>}
      </div>
      <p className="break-all font-medium">{d.fileName}{d.sizeBytes != null && ` · ${fmtSize(d.sizeBytes)}`}</p>
      <p className="break-words text-sm text-slate-600">Lưu bởi {d.createdBy?.fullName} · {fmtDateTime(d.updatedAt)}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} disabled={!!busy} onClick={submitDraft}>{busy === 'submit' ? 'Đang nộp…' : 'Nộp chính thức'}</button>
        {isPdfFile(d) && <button type="button" className={btnGhost} disabled={!!busy} onClick={() => setPreview(true)}><Eye aria-hidden="true" className="size-4" />Xem trước</button>}
        {d.kind === 'FILE' && <button type="button" className={btnGhost} disabled={!!busy} onClick={downloadDraft}>{busy === 'download' ? 'Đang xử lý…' : 'Tải xem thử'}</button>}
        {safeLink && <a href={safeLink} target="_blank" rel="noopener noreferrer" className={btnGhost}>Mở đường dẫn</a>}
        <button type="button" className={btnGhost} disabled={!!busy} onClick={() => setEditing((v) => !v)}>{editing ? 'Đóng sửa' : 'Sửa'}</button>
        <button type="button" className={`${btnGhost} text-red-700 hover:bg-red-50`} disabled={!!busy} onClick={deleteDraft}>{busy === 'delete' ? 'Đang xóa…' : 'Xóa nháp'}</button>
      </div>
      {preview && (
        <PdfPreviewDialog
          file={d}
          getUrl={async () => (await api(`/document-drafts/${d.id}/download-url`, { method: 'POST', body: {} })).url}
          onClose={() => setPreview(false)}
        />
      )}
      {editing && <DraftEditForm topicId={t.id} d={d} stages={stages} milestones={milestones} onDone={() => setEditing(false)} />}
    </li>
  );
}

function DraftEditForm({ topicId, d, stages, milestones, onDone }) {
  const qc = useQueryClient();
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { stage: d.stage, milestoneId: d.milestoneId ?? '', title: d.fileName, url: d.externalUrl ?? '' },
  });
  const stage = watch('stage');
  const save = async (v) => {
    const payload = {
      stage: v.stage,
      milestoneId: v.stage === 'PROPOSAL' ? null : v.milestoneId || null,
      title: v.title,
      ...(d.kind === 'LINK' && { url: v.url }),
    };
    const parsed = documentDraftUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        setError(typeof key === 'string' ? key : 'root', { type: 'client', message: issue.message });
      }
      return;
    }
    if (stage !== 'PROPOSAL' && !payload.milestoneId) {
      setError('milestoneId', { type: 'client', message: 'Chọn mốc cho tài liệu' });
      return;
    }
    const err = await execSubmit(qc, topicId, setError, ['stage', 'milestoneId', 'title', 'url'], async () => {
      await api(`/document-drafts/${d.id}`, { method: 'PATCH', body: parsed.data });
      toast('Đã cập nhật bản nháp', { type: 'success' });
      onDone();
    });
    if (err && !err.sessionExpired && err.status === 404) onDone();
  };
  return (
    <form noValidate onSubmit={handleSubmit(save)} className="mt-2 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3" aria-label="Sửa bản nháp">
      <FormField label="Loại tài liệu" error={errors.stage?.message}>
        <select {...register('stage')}><Options options={stages.map((s) => ({ value: s, label: DOCUMENT_STAGE_LABEL[s] }))} /></select>
      </FormField>
      {stage !== 'PROPOSAL' && (
        <FormField label="Mốc" error={errors.milestoneId?.message}>
          <select {...register('milestoneId')}>
            <option value="">Chọn mốc</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id} disabled={m.evaluation === 'PASSED'}>
                {m.name}{m.evaluation === 'PASSED' ? ` (${MILESTONE_EVAL_LABEL.PASSED})` : ` – hạn ${fmtDateTime(m.dueAt)}`}
              </option>
            ))}
          </select>
        </FormField>
      )}
      <FormField label={d.kind === 'LINK' ? 'Tên tài liệu' : 'Tên hiển thị'} error={errors.title?.message}>
        <input type="text" {...register('title')} />
      </FormField>
      {d.kind === 'LINK' && (
        <FormField label="Đường dẫn (https)" error={errors.url?.message}>
          <input type="url" inputMode="url" {...register('url')} />
        </FormField>
      )}
      <FormError error={errors.root?.message} />
      <div className="flex gap-2">
        <button type="submit" disabled={isSubmitting} className={btnPrimary}>{isSubmitting ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
        <button type="button" className={btnGhost} onClick={onDone}>Hủy</button>
      </div>
    </form>
  );
}

function DocumentRow({ topic: t, d, milestone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  // FR24: xin URL ký mỗi lần bấm (kiểm quyền + ghi lịch sử ở server), không lưu URL
  const download = async () => {
    setBusy(true);
    try {
      const { url } = await api(`/documents/${d.id}/download-url`, { method: 'POST', body: {} });
      window.location.assign(url);
    } catch (err) {
      if (!err.sessionExpired) toast(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const canEvaluate = t.permissions?.giveFeedback && d.milestoneId && d.isLatest && milestone && milestone.evaluation !== 'PASSED';
  const safeLink = d.externalUrl?.startsWith('https://') ? d.externalUrl : null;
  return (
    <li className="space-y-2 rounded-xl border bg-muted/25 p-4 transition-colors hover:bg-muted/45">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Phiên bản {d.version}</span>
        <Badge>{DOCUMENT_STAGE_LABEL[d.stage] ?? d.stage}</Badge>
        {d.isLatest && <Badge tone="green">Mới nhất</Badge>}
        {d.isLate && <Badge tone="red">Nộp muộn</Badge>}
        {d.kind === 'LINK' && <Badge>Đường dẫn</Badge>}
      </div>
      <p className="break-all">{d.fileName}{d.sizeBytes != null && ` · ${fmtSize(d.sizeBytes)}`}</p>
      <p className="break-words text-sm text-slate-700">{d.uploadedBy?.fullName} · {fmtDateTime(d.uploadedAt)}</p>
      <div className="flex flex-wrap gap-2">
        {isPdfFile(d) && <button type="button" className={btnGhost} disabled={busy} onClick={() => setPreview(true)}><Eye aria-hidden="true" className="size-4" />Xem trước</button>}
        {d.kind === 'FILE' && <button type="button" className={btnGhost} disabled={busy} onClick={download}>{busy ? 'Đang xử lý…' : 'Tải về'}</button>}
        {safeLink && <a href={safeLink} target="_blank" rel="noopener noreferrer" className={btnGhost}>Mở đường dẫn</a>}
        <button type="button" className={btnGhost} aria-expanded={open} onClick={() => setOpen((v) => !v)}>Nhận xét ({d.feedbackCount ?? 0})</button>
      </div>
      {preview && (
        <PdfPreviewDialog
          file={d}
          getUrl={async () => (await api(`/documents/${d.id}/download-url`, { method: 'POST', body: {} })).url}
          onClose={() => setPreview(false)}
        />
      )}
      {open && (
        <div className="space-y-2">
          <DocFeedbacks topicId={t.id} documentId={d.id} />
          {t.permissions?.giveFeedback && (
            <FeedbackForm topicId={t.id} path={`/documents/${d.id}/feedbacks`} kind="document" evalMilestone={canEvaluate ? milestone : null} />
          )}
        </div>
      )}
    </li>
  );
}

function DocFeedbacks({ topicId, documentId }) {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['feedbacks', topicId, { documentId, page }], placeholderData: keepPreviousData,
    queryFn: () => api(`/topics/${topicId}/feedbacks${qs({ documentId, page, pageSize: 100 })}`),
  });
  return (
    <QueryBox query={q}>
      {(d) => (<><FeedbackList items={d.items} />{d.total > d.pageSize && <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}</>)}
    </QueryBox>
  );
}

const FIELDS = ['stage', 'milestoneId', 'file', 'title', 'url'];

/** Nộp file (upload trực tiếp lên Supabase Storage tới 50 MB hoặc multipart dự phòng) hoặc đường dẫn https (FR11). */
function SubmitForm({ topic: t, milestones, directUpload }) {
  const qc = useQueryClient();
  const cd = useCooldown();
  const fileId = useId();
  const fileInputRef = useRef(null);
  const [kind, setKind] = useState('FILE');
  const [dragging, setDragging] = useState(false);
  const cfg = t.round?.effectiveConfig ?? DEFAULT_ROUND_CONFIG;
  const stages = t.permissions?.uploadProposal ? ['PROPOSAL'] : ['MIDTERM', 'FINAL', 'OTHER'];
  const resolver = async (v, c, o) => {
    const base = { stage: v.stage, milestoneId: v.stage === 'PROPOSAL' ? undefined : v.milestoneId || undefined };
    if (kind === 'LINK') return zodResolver(documentLinkSchema)({ ...base, title: v.title, url: v.url }, c, o);
    const r = await zodResolver(documentUploadFieldsSchema)(base, c, o);
    const file = v.file?.[0];
    const fe = fileError(file, cfg);
    if (fe) return { values: {}, errors: { ...r.errors, file: { type: 'client', message: fe } } };
    return Object.keys(r.errors).length ? r : { values: { ...r.values, file }, errors: {} };
  };
  const { register, handleSubmit, setError, setValue, clearErrors, reset, watch, formState: { errors, isSubmitting } } = useForm({
    resolver, defaultValues: { stage: stages[0], milestoneId: '', title: '', url: '' },
  });
  const stage = watch('stage');
  const selectedFile = watch('file')?.[0] ?? null;
  const fileReg = register('file');
  const setPickedFiles = (files) => {
    setValue('file', files, { shouldValidate: false, shouldDirty: true });
    clearErrors('file');
  };
  const clearPickedFile = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    setPickedFiles(undefined);
  };
  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer?.files;
    if (dropped?.length) setPickedFiles(dropped);
  };
  const uploadMultipart = async (v, asDraft) => {
    const fd = new FormData();
    fd.append('stage', v.stage);
    if (v.milestoneId) fd.append('milestoneId', v.milestoneId);
    fd.append('file', v.file);
    await api(`/topics/${t.id}/${asDraft ? 'document-drafts' : 'documents'}`, { method: 'POST', body: fd });
  };
  const uploadDirect = async (v, asDraft) => {
    const init = await api(`/topics/${t.id}/documents/upload-url`, {
      method: 'POST',
      body: { stage: v.stage, ...(v.milestoneId && { milestoneId: v.milestoneId }), fileName: v.file.name, sizeBytes: v.file.size },
    });
    if (!init?.direct) return uploadMultipart(v, asDraft);
    let up;
    try {
      up = await fetch(init.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': v.file.type || 'application/octet-stream' },
        body: v.file,
      });
    } catch {
      throw new ApiError({ status: 0, code: 'NETWORK_ERROR' });
    }
    if (!up.ok) {
      throw new ApiError({
        status: up.status === 413 ? 413 : 503,
        code: up.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'STORAGE_UNAVAILABLE',
      });
    }
    await api(`/topics/${t.id}/${asDraft ? 'document-drafts' : 'documents'}/confirm`, { method: 'POST', body: { uploadToken: init.uploadToken } });
  };
  const submitWithMode = async (v, asDraft) => {
    const err = await execSubmit(qc, t.id, setError, FIELDS, async () => {
      if (kind === 'LINK') {
        await api(`/topics/${t.id}/${asDraft ? 'document-drafts' : 'documents'}/links`, { method: 'POST', body: v });
      } else if (directUpload) {
        await uploadDirect(v, asDraft);
      } else {
        await uploadMultipart(v, asDraft);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
      reset({ stage: v.stage, milestoneId: v.milestoneId ?? '', title: '', url: '' });
      toast(asDraft ? 'Đã lưu bản nháp' : 'Đã nộp tài liệu', { type: 'success' });
    });
    if (err?.status === 429) cd.start(err.retryAfter);
  };
  const submit = (v) => submitWithMode(v, false);
  const saveDraft = handleSubmit((v) => submitWithMode(v, true));
  const hintId = `${fileId}-hint`;
  const errorId = errors.file ? `${fileId}-error` : undefined;
  return (
    <form noValidate onSubmit={handleSubmit(submit)} className="max-w-xl space-y-4 rounded-xl border bg-card p-5 shadow-sm" aria-label="Nộp tài liệu">
      <h2 className="font-bold">Nộp tài liệu</h2>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">Hình thức nộp</legend>
        <label className="inline-flex min-h-11 items-center gap-2"><input type="radio" className="size-5" checked={kind === 'FILE'} onChange={() => setKind('FILE')} /> Tải file lên</label>
        <label className="inline-flex min-h-11 items-center gap-2"><input type="radio" className="size-5" checked={kind === 'LINK'} onChange={() => setKind('LINK')} /> Đường dẫn (mã nguồn, video…)</label>
      </fieldset>
      <FormField label="Loại tài liệu" error={errors.stage?.message}>
        <select {...register('stage')}><Options options={stages.map((s) => ({ value: s, label: DOCUMENT_STAGE_LABEL[s] }))} /></select>
      </FormField>
      {stage !== 'PROPOSAL' && (
        <FormField label="Mốc" error={errors.milestoneId?.message}>
          <select {...register('milestoneId')}>
            <option value="">Chọn mốc</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id} disabled={m.evaluation === 'PASSED'}>
                {m.name}{m.evaluation === 'PASSED' ? ` (${MILESTONE_EVAL_LABEL.PASSED})` : ` – hạn ${fmtDateTime(m.dueAt)}`}
              </option>
            ))}
          </select>
        </FormField>
      )}
      {kind === 'FILE' ? (
        <div>
          <Label htmlFor={fileId} className="mb-1.5">File</Label>
          <input
            id={fileId}
            type="file"
            accept={cfg.allowedFileTypes.map((x) => `.${x}`).join(',')}
            className="sr-only"
            aria-invalid={errors.file ? true : undefined}
            aria-describedby={[hintId, errorId].filter(Boolean).join(' ')}
            {...fileReg}
            ref={(el) => {
              fileReg.ref(el);
              fileInputRef.current = el;
            }}
          />
          {selectedFile ? (
            <div className={`flex items-center justify-between gap-3 rounded-xl border bg-slate-50 p-4 ${errors.file ? 'border-destructive' : 'border-slate-300'}`}>
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <FileText className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{selectedFile.name}</p>
                  <p className="text-xs text-slate-600">{fmtSize(selectedFile.size)}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" className={btnGhost} onClick={() => fileInputRef.current?.click()}>Đổi file</button>
                <button type="button" className="inline-flex size-9 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100" aria-label="Bỏ chọn file" onClick={clearPickedFile}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors ${
                errors.file
                  ? 'border-destructive bg-red-50/40'
                  : dragging
                    ? 'border-primary bg-primary/5'
                    : 'border-slate-300 bg-slate-50/60 hover:border-primary/60 hover:bg-slate-50'
              }`}
            >
              <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Upload className="size-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-slate-900">Nhấn để chọn file hoặc kéo thả vào đây</p>
              <p className="text-xs text-slate-600">
                Hỗ trợ {cfg.allowedFileTypes.join(', ').toUpperCase()} · Tối đa {cfg.maxFileSizeMB} MB
              </p>
              <span className="mt-1 inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs">
                Chọn file từ máy
              </span>
            </div>
          )}
          <p id={hintId} className="mt-1.5 text-sm text-muted-foreground">
            {`${cfg.allowedFileTypes.join(', ').toUpperCase()}, tối đa ${cfg.maxFileSizeMB} MB. Nộp sau hạn mốc sẽ bị gắn nhãn nộp muộn.`}
          </p>
          {errors.file?.message && <p id={errorId} className="mt-1 text-sm text-red-700 break-words">{errors.file.message}</p>}
        </div>
      ) : (
        <>
          <FormField label="Tên tài liệu" error={errors.title?.message}><input type="text" {...register('title')} /></FormField>
          <FormField label="Đường dẫn (https)" error={errors.url?.message}><input type="url" inputMode="url" {...register('url')} /></FormField>
        </>
      )}
      <FormError error={errors.root?.message} />
      {cd.active && <p role="status" className="text-sm text-amber-800">{cd.message}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={isSubmitting || cd.active} className={btnPrimary}>{isSubmitting ? 'Đang xử lý…' : 'Nộp'}</button>
        <button type="button" disabled={isSubmitting || cd.active} className={btnGhost} onClick={saveDraft}>Lưu bản nháp</button>
      </div>
    </form>
  );
}
