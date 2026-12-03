import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => vi.fn());
vi.mock('../lib/api.js', () => ({ api }));

import { CommandPalette } from './CommandPalette.jsx';
import { PdfPreviewDialog, isPdfFile } from './PdfPreviewDialog.jsx';

const withProviders = (ui) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/tong-quan']}>
        <Routes>
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  api.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('isPdfFile & PdfPreviewDialog', () => {
  it('nhận diện đúng file PDF qua mimeType hoặc đuôi .pdf', () => {
    expect(isPdfFile({ kind: 'FILE', mimeType: 'application/pdf', fileName: 'bao-cao' })).toBe(true);
    expect(isPdfFile({ kind: 'FILE', mimeType: 'application/octet-stream', fileName: 'DeCuong.PDF' })).toBe(true);
    expect(isPdfFile({ kind: 'FILE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', fileName: 'a.docx' })).toBe(false);
    expect(isPdfFile({ kind: 'LINK', fileName: 'link.pdf' })).toBe(false);
  });

  it('tải blob và render iframe xem trước PDF, dọn Blob URL khi đóng', async () => {
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
    });
    const getUrl = vi.fn().mockResolvedValue('https://demo.supabase.co/signed/bao-cao.pdf');
    const view = withProviders(<PdfPreviewDialog file={{ id: 'd1', fileName: 'bao-cao.pdf' }} getUrl={getUrl} onClose={vi.fn()} />);

    const frame = await screen.findByTitle('Xem trước bao-cao.pdf');
    expect(frame.getAttribute('src')).toBe('blob:mock-pdf');
    expect(createUrl).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(revokeUrl).toHaveBeenCalledWith('blob:mock-pdf');
  });

  it('khi fetch xem trước thất bại vẫn hiện thông báo và nút tải fallback', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 403 });
    const getUrl = vi.fn().mockResolvedValue('https://demo.supabase.co/signed/bao-cao.pdf');
    withProviders(<PdfPreviewDialog file={{ id: 'd1', fileName: 'bao-cao.pdf' }} getUrl={getUrl} onClose={vi.fn()} />);

    expect(await screen.findByText(/Không tải được tệp xem trước/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tải tệp xuống máy' })).toBeTruthy();
  });
});

describe('CommandPalette tìm kiếm nhanh', () => {
  it('tìm kiếm đề tài thật và kho lưu trữ khi nhập >= 2 ký tự', async () => {
    api.mockImplementation(async (url) => {
      if (String(url).startsWith('/topics')) {
        return { items: [{ id: 't99', code: 'NCKH-2026-099', title: 'Trí tuệ nhân tạo giáo dục', status: 'IN_PROGRESS' }] };
      }
      if (String(url).startsWith('/repository')) {
        return { items: [{ code: 'NCKH-2025-001', title: 'Chatbot hỗ trợ sinh viên', academicYear: '2025-2026' }] };
      }
      return { items: [] };
    });

    withProviders(
      <CommandPalette
        open
        onOpenChange={vi.fn()}
        menu={[{ to: '/tong-quan', label: 'Tổng quan' }, { to: '/de-tai', label: 'Đề tài của tôi' }]}
        role="STUDENT"
        iconMap={{}}
      />,
    );

    const input = screen.getByLabelText('Tìm nhanh màn hình');
    fireEvent.change(input, { target: { value: 'NCKH' } });

    expect(await screen.findByText('NCKH-2026-099 – Trí tuệ nhân tạo giáo dục')).toBeTruthy();
    expect(await screen.findByText('NCKH-2025-001 – Chatbot hỗ trợ sinh viên')).toBeTruthy();
  });
});
