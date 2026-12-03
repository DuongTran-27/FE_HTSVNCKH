import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => vi.fn());
vi.mock('../../lib/api.js', () => ({ api }));

import { RepositoryDetailPage } from './RepositoryPage.jsx';

const open = (code) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/kho/${code}`]}>
        <Routes>
          <Route path="/kho/:code" element={<RepositoryDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  api.mockReset();
  vi.restoreAllMocks();
});

describe('RepositoryDetailPage', () => {
  it('hiển thị đầy đủ người thực hiện, GVHD, điểm tổng, thông tin học thuật và tải file đã nộp', async () => {
    api.mockImplementation(async (url) => {
      if (String(url).endsWith('/download-url'))
        return { url: 'https://demo.supabase.co/signed/bao-cao.pdf', expiresAt: '2026-11-20T08:05:00.000Z' };
      return {
        topic: {
          code: 'NCKH-2026-001',
          title: 'Hệ thống gợi ý đề tài NCKH',
          summary: 'Tóm tắt chi tiết phương pháp và kết quả thực nghiệm.',
          objectives: 'Xây dựng mô hình TF-IDF và đánh giá độ chính xác ≥ 80%.',
          keywords: ['TF-IDF', 'NLP', 'Khoa CNTT'],
          origin: 'STUDENT',
          faculty: { name: 'Khoa Công nghệ Thông tin' },
          field: { name: 'Trí tuệ nhân tạo' },
          roundName: 'Đợt NCKH 2026–2027',
          academicYear: '2026-2027',
          result: 'EXCELLENT',
          closedAt: '2026-11-20T08:00:00.000Z',
          advisor: { fullName: 'TS. Trần Thị Lan' },
          members: [
            { fullName: 'Nguyễn Văn An', role: 'LEADER' },
            { fullName: 'Lê Minh Bình', role: 'MEMBER' },
          ],
          processScore: '9.00',
          finalScore: '9.25',
          documents: [
            {
              id: 'doc1',
              stage: 'FINAL',
              kind: 'FILE',
              version: 2,
              fileName: 'bao-cao-tong-ket.pdf',
              sizeBytes: 204800,
              externalUrl: null,
              milestoneName: 'Báo cáo cuối kỳ',
              isLatest: true,
              uploadedAt: '2026-11-18T10:00:00.000Z',
            },
          ],
        },
      };
    });
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign });
    open('NCKH-2026-001');
    expect(await screen.findByRole('heading', { name: 'NCKH-2026-001 – Hệ thống gợi ý đề tài NCKH' })).toBeTruthy();
    expect(screen.getByText('Khoa Công nghệ Thông tin')).toBeTruthy();
    expect(screen.getByText('TS. Trần Thị Lan')).toBeTruthy();
    expect(screen.getByText('Nguyễn Văn An')).toBeTruthy();
    expect(screen.getByText('Lê Minh Bình')).toBeTruthy();
    expect(screen.getByText('9,25 / 10')).toBeTruthy();
    expect(screen.getByText('9,00 / 10')).toBeTruthy();
    expect(screen.getByText('bao-cao-tong-ket.pdf · 200 KB')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tải về' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/repository/NCKH-2026-001/documents/doc1/download-url', {
        method: 'POST',
        body: {},
      }),
    );
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://demo.supabase.co/signed/bao-cao.pdf'));
  });

  it('404 hiện thông báo đề tài không có trong kho', async () => {
    api.mockRejectedValue(Object.assign(new Error('Không tìm thấy'), { status: 404 }));
    open('KHONG-CO');
    expect(await screen.findByText('Đề tài không có trong kho')).toBeTruthy();
  });
});
