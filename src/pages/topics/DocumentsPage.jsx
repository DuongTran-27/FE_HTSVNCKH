import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Upload, X } from 'lucide-react';
import { DEFAULT_ROUND_CONFIG, DOCUMENT_STAGE_LABEL, MILESTONE_EVAL_LABEL, documentLinkSchema, documentUploadFieldsSchema } from '@nckh/shared';
import { ApiError, api } from '../../lib/api.js';
import { execSubmit, fileError, fmtSize, useMilestones } from '../../lib/execution.js';
import { fmtDateTime, qs } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import { useCooldown } from '../../lib/useCooldown.js';
import { ExecShell } from '../../components/ExecShell.jsx';
import { FeedbackForm, FeedbackList } from '../../components/Feedback.jsx';
import { FormField } from '../../components/FormField.jsx';
import { Label } from '@/components/ui/label';
import { Badge, FormError, Options, Pager, QueryBox, btnGhost, btnPrimary } from '../../components/ui.jsx';

// Tab Tài liệu – FR11, FR24 (API_GD45 §5), nhận xét bản nộp + đánh giá mốc FR12 (§6.1)
export function DocumentsPage() {
  return <ExecShell title="Tài liệu">{(t) => <Documents topic={t} />}</ExecShell>;
}

function Documents({ topic: t }) {
  const p = t.permissions ?? {};
  const docs = useQuery({ queryKey: ['documents', t.id], queryFn: () => api(`/topics/${t.id}/documents`) });
  const ms = useMilestones(t.id);
  const milestones = ms.data ?? [];
  const docItems = docs.data?.items ?? [];
  const directUpload = Boolean(docs.data?.directUpload);
  // Chuỗi phiên bản: đề cương hoặc theo mốc (§5.1); API đã sắp theo mốc rồi version giảm dần
  const groups = new Map();
  for (const d of docItems) {
    const key = d.milestoneId ?? 'PROPOSAL';
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const groupTitle = (key) => (key === 'PROPOSAL' ? DOCUMENT_STAGE_LABEL.PROPOSAL : `Mốc: ${milestones.find((m) => m.id === key)?.name ?? '…'}`);
  return (
    <div className="space-y-4">
      {(p.uploadProposal || p.uploadMilestone) && <SubmitForm topic={t} milestones={milestones} directUpload={directUpload} />}
      <QueryBox query={docs} empty="Chưa có tài liệu nào được nộp." isEmpty={(d) => (d?.items ?? []).length === 0}>
        {() => [...groups].map(([key, items]) => (
          <section key={key} className="space-y-2">
            <h2 className="break-words font-bold">{groupTitle(key)}</h2>
            <ul className="space-y-2">
              {items.map((d) => <DocumentRow key={d.id} topic={t} d={d} milestone={milestones.find((m) => m.id === d.milestoneId)} />)}
            </ul>
          </section>
        ))}
      </QueryBox>
    </div>
  );
}

function DocumentRow({ topic: t, d, milestone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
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
    <li className="space-y-2 rounded-xl border bg-card p-4 shadow-sm">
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
        {d.kind === 'FILE' && <button type="button" className={btnGhost} disabled={busy} onClick={download}>{busy ? 'Đang xử lý…' : 'Tải về'}</button>}
        {safeLink && <a href={safeLink} target="_blank" rel="noopener noreferrer" className={btnGhost}>Mở đường dẫn</a>}
        <button type="button" className={btnGhost} aria-expanded={open} onClick={() => setOpen((v) => !v)}>Nhận xét ({d.feedbackCount ?? 0})</button>
      </div>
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
  const uploadMultipart = async (v) => {
    const fd = new FormData();
    fd.append('stage', v.stage);
    if (v.milestoneId) fd.append('milestoneId', v.milestoneId);
    fd.append('file', v.file);
    await api(`/topics/${t.id}/documents`, { method: 'POST', body: fd });
  };
  const uploadDirect = async (v) => {
    const init = await api(`/topics/${t.id}/documents/upload-url`, {
      method: 'POST',
      body: { stage: v.stage, ...(v.milestoneId && { milestoneId: v.milestoneId }), fileName: v.file.name, sizeBytes: v.file.size },
    });
    if (!init?.direct) return uploadMultipart(v);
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
    await api(`/topics/${t.id}/documents/confirm`, { method: 'POST', body: { uploadToken: init.uploadToken } });
  };
  const submit = async (v) => {
    const err = await execSubmit(qc, t.id, setError, FIELDS, async () => {
      if (kind === 'LINK') {
        await api(`/topics/${t.id}/documents/links`, { method: 'POST', body: v });
      } else if (directUpload) {
        await uploadDirect(v);
      } else {
        await uploadMultipart(v);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
      reset({ stage: v.stage, milestoneId: v.milestoneId ?? '', title: '', url: '' });
      toast('Đã nộp tài liệu', { type: 'success' });
    });
    if (err?.status === 429) cd.start(err.retryAfter);
  };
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
      <button type="submit" disabled={isSubmitting || cd.active} className={btnPrimary}>{isSubmitting ? 'Đang tải lên…' : 'Nộp'}</button>
    </form>
  );
}
