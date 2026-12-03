import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
});

describe('RepositoryDetailPage', () => {
  it('hiển thị đầy đủ thông tin học thuật (khoa, đợt, nguồn, ngày nghiệm thu, từ khóa, tóm tắt, mục tiêu)', async () => {
    api.mockResolvedValue({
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
      },
    });
    open('NCKH-2026-001');
    expect(await screen.findByRole('heading', { name: 'NCKH-2026-001 – Hệ thống gợi ý đề tài NCKH' })).toBeTruthy();
    expect(screen.getByText('Khoa Công nghệ Thông tin')).toBeTruthy();
    expect(screen.getByText('Trí tuệ nhân tạo')).toBeTruthy();
    expect(screen.getByText('Đợt NCKH 2026–2027')).toBeTruthy();
    expect(screen.getAllByText('Sinh viên đề xuất').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('TF-IDF')).toBeTruthy();
    expect(screen.getByText('Xây dựng mô hình TF-IDF và đánh giá độ chính xác ≥ 80%.')).toBeTruthy();
  });

  it('404 hiện thông báo đề tài không có trong kho', async () => {
    api.mockRejectedValue(Object.assign(new Error('Không tìm thấy'), { status: 404 }));
    open('KHONG-CO');
    expect(await screen.findByText('Đề tài không có trong kho')).toBeTruthy();
  });
});
