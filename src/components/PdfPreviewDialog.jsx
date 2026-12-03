import { useEffect, useState } from 'react';
import { Download, FileWarning, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { btnGhost, btnPrimary, useReturnFocus } from './ui.jsx';

export const isPdfFile = (d) => d?.kind === 'FILE' && (d.mimeType === 'application/pdf' || /\.pdf$/i.test(d.fileName ?? ''));

/**
 * Hộp thoại xem trước PDF trực tiếp qua Blob URL:
 * 1. Xin signed URL từ API (`getUrl`).
 * 2. Tải bytes từ Supabase qua `fetch` (thuộc `connect-src https://*.supabase.co` trong CSP).
 * 3. Tạo `blob:` URL ép MIME `application/pdf` để `<iframe src="blob:..." />` hiển thị trực tiếp (dù URL ký có `&download=`).
 * Nếu không tải xem trước được, cho phép tải thẳng về máy bằng signed URL.
 */
export function PdfPreviewDialog({ file, getUrl, onClose }) {
  const returnFocus = useReturnFocus();
  const [state, setState] = useState({ status: 'loading', blobUrl: null, signedUrl: null, error: '' });

  useEffect(() => {
    let cancelled = false;
    let createdUrl = null;
    (async () => {
      try {
        const signedUrl = await getUrl();
        if (cancelled) return;
        const res = await fetch(signedUrl);
        if (!res.ok) throw new Error(`Không tải được tệp xem trước (${res.status})`);
        const bytes = await res.arrayBuffer();
        if (cancelled) return;
        createdUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        setState({ status: 'ready', blobUrl: createdUrl, signedUrl, error: '' });
      } catch (err) {
        if (cancelled) return;
        setState((prev) => ({
          status: 'error',
          blobUrl: null,
          signedUrl: prev.signedUrl,
          error: err?.message || 'Không thể mở xem trước trực tiếp tệp này.',
        }));
      }
    })();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [file.id, getUrl]);

  const fallbackDownload = async () => {
    try {
      const url = state.signedUrl ?? (await getUrl());
      window.location.assign(url);
    } catch {
      /* getUrl đã tự báo lỗi nếu cần */
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent {...returnFocus} className="flex h-[85vh] max-h-[85vh] flex-col gap-3 sm:max-w-5xl">
        <DialogHeader className="flex-row flex-wrap items-center justify-between gap-2 pr-8 text-left">
          <div className="min-w-0">
            <DialogTitle className="truncate text-base sm:text-lg">{file.fileName}</DialogTitle>
            <DialogDescription>Xem trước tài liệu PDF trực tiếp trên trình duyệt.</DialogDescription>
          </div>
          {state.blobUrl ? (
            <a href={state.blobUrl} download={file.fileName} className={btnGhost}>
              <Download aria-hidden="true" className="size-4" />Tải về
            </a>
          ) : (
            <button type="button" onClick={fallbackDownload} className={btnGhost}>
              <Download aria-hidden="true" className="size-4" />Tải về
            </button>
          )}
        </DialogHeader>

        {state.status === 'loading' && (
          <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border bg-muted/40 text-sm text-muted-foreground">
            <Loader2 aria-hidden="true" className="size-7 animate-spin text-blue-700" />
            <span>Đang tải bản xem trước PDF…</span>
          </div>
        )}

        {state.status === 'error' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted/30 p-6 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-amber-50 text-amber-700">
              <FileWarning aria-hidden="true" className="size-6" />
            </span>
            <p className="max-w-md text-sm text-muted-foreground">{state.error}</p>
            <button type="button" onClick={fallbackDownload} className={btnPrimary}>
              <Download aria-hidden="true" className="size-4" />Tải tệp xuống máy
            </button>
          </div>
        )}

        {state.status === 'ready' && state.blobUrl && (
          <iframe
            title={`Xem trước ${file.fileName}`}
            src={state.blobUrl}
            className="min-h-0 w-full flex-1 rounded-xl border bg-muted"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
