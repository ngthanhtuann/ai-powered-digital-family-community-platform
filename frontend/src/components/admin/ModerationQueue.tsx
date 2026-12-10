'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { PAGE_SIZE, type ContentReport, type ContentType, type ReportStatus, type ReviewAction } from '@/services/admin';
import { formatDateTime } from '@/lib/datetime';
import { useConfirm } from '@/components/ui/ConfirmDialog';

const selectClass = 'h-[42px] w-full rounded-control border border-border-strong bg-surface-muted px-3 text-body '
  + 'text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-info';
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Có lỗi xảy ra, vui lòng thử lại.');
const dateText = (value?: string | null) => formatDateTime(value, 'Chưa có');
const TYPE_LABEL: Record<ContentType, string> = {
  POST: 'Bài đăng', COMMENT: 'Bình luận', EVENT: 'Sự kiện', ANNOUNCEMENT: 'Thông báo',
};
const STATUS_LABEL: Record<ReportStatus, string> = { PENDING: 'Chờ xử lý', HIDDEN: 'Đã ẩn', DISMISSED: 'Đã bỏ qua' };

export function Pager({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  if (total <= PAGE_SIZE) return null;
  return (
    <nav className="flex items-center justify-between gap-2" aria-label="Phân trang">
      <Button fullWidth={false} variant="secondary" disabled={page === 0} onClick={() => onChange(page - 1)}>Trang trước</Button>
      <span className="text-caption text-text-secondary">Trang {page + 1}/{Math.ceil(total / PAGE_SIZE)}</span>
      <Button fullWidth={false} variant="secondary" disabled={(page + 1) * PAGE_SIZE >= total}
        onClick={() => onChange(page + 1)}>Trang sau</Button>
    </nav>
  );
}

/** Một dòng hàng đợi: ContentReport của trang quản trị, hoặc ModerationReport (không có tên dòng họ) của trưởng họ, trưởng chi. */
export type QueueReport = Omit<ContentReport, 'familyName'> & { familyName?: string | null };
export type ReportQuery = { status: ReportStatus; targetType?: ContentType; page: number };

/** UC-AUTH-09: hàng đợi báo cáo, ẩn nội dung, bỏ qua hoặc khôi phục. Dùng chung cho /admin và /kiem-duyet. */
export function ModerationQueue({ queryKey, list: listReports, review: reviewReport, showFamily }: {
  queryKey: string;
  list: (params: ReportQuery) => Promise<{ items: QueueReport[]; meta: { total: number } }>;
  review: (id: string, action: ReviewAction) => Promise<unknown>;
  showFamily: boolean;
}) {
  const cache = useQueryClient();
  const [status, setStatus] = useState<ReportStatus>('PENDING');
  const [targetType, setTargetType] = useState<ContentType | undefined>();
  const [page, setPage] = useState(0);
  const list = useQuery({
    queryKey: [queryKey, status, targetType, page],
    queryFn: () => listReports({ status, targetType, page }),
  });
  const review = useMutation({
    mutationFn: ({ id, action }: { id: string; action: ReviewAction }) => reviewReport(id, action),
    onSuccess: () => cache.invalidateQueries({ queryKey: [queryKey] }),
  });

  const [confirm, confirmDialog] = useConfirm();
  return (
    <section id="kiem-duyet" aria-labelledby="kiem-duyet-title"
      className="scroll-mt-4 space-y-4 rounded-card border border-border bg-surface p-5">
      <h2 id="kiem-duyet-title" className="sr-only">Kiểm duyệt nội dung</h2>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1.5 text-label">Trạng thái báo cáo
          <select className={selectClass} value={status}
            onChange={(e) => { setPage(0); setStatus(e.target.value as ReportStatus); }}>
            {(Object.keys(STATUS_LABEL) as ReportStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-label">Loại nội dung
          <select className={selectClass} value={targetType ?? ''}
            onChange={(e) => { setPage(0); setTargetType((e.target.value || undefined) as ContentType | undefined); }}>
            <option value="">Tất cả</option>
            {(Object.keys(TYPE_LABEL) as ContentType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
      </div>
      {list.isPending && <p className="text-body text-text-secondary">Đang tải báo cáo...</p>}
      {list.isError && <p role="alert" className="text-body text-error">{errorText(list.error)}</p>}
      {review.isError && <p role="alert" className="text-body text-error">{errorText(review.error)}</p>}
      {list.isSuccess && list.data.items.length === 0 && (
        <p className="rounded-card bg-surface-muted p-5 text-body text-text-secondary">
          {status === 'PENDING' ? 'Không có báo cáo nào chờ xử lý.' : 'Chưa có báo cáo ở trạng thái này.'}
        </p>
      )}
      <ul className="space-y-3">
        {list.data?.items.map((r) => (
          <li key={r.id} className="space-y-3 rounded-card border border-border p-4">
            <div className="flex flex-wrap items-center gap-2 text-caption text-text-secondary">
              <span className="rounded-full bg-surface-muted px-3 py-1 font-medium text-text-primary">{TYPE_LABEL[r.targetType]}</span>
              <span>{STATUS_LABEL[r.status]}</span>
              <span className={r.reportCount > 1 ? 'font-semibold text-error' : ''}>· {r.reportCount} lượt báo cáo</span>
              <span>· Báo cáo đầu lúc {dateText(r.createdAt)}</span>
            </div>
            <p className="text-caption text-text-secondary">
              Người đăng: <span className="text-text-primary">{r.contentOwnerName ?? 'Tài khoản đã xóa'}</span>
              {showFamily && <>{' · '}Dòng họ: <span className="text-text-primary">{r.familyName ?? 'Không xác định'}</span></>}
            </p>
            <blockquote className="whitespace-pre-wrap break-words border-l-4 border-secondary pl-3 text-body">
              {r.contentSnippet || '(Không có nội dung văn bản)'}
            </blockquote>
            <p className="text-body"><span className="font-semibold">Lý do{r.reportCount > 1 ? ' (báo cáo đầu tiên)' : ''}:</span> {r.reason}</p>
            {r.status === 'HIDDEN' && (
              <Button fullWidth={false} variant="secondary"
                loading={review.isPending && review.variables?.id === r.id}
                onClick={async () => { if (await confirm({ title: 'Khôi phục nội dung?', message: 'Nội dung sẽ hiện lại trên bảng tin.', confirmText: 'Khôi phục' })) review.mutate({ id: r.id, action: 'RESTORE_CONTENT' }); }}>
                Khôi phục
              </Button>
            )}
            {r.status === 'PENDING' && (
              <div className="flex flex-wrap gap-2">
                <Button fullWidth={false} variant="danger"
                  loading={review.isPending && review.variables?.id === r.id && review.variables.action === 'HIDE_CONTENT'}
                  onClick={async () => { if (await confirm({ title: 'Ẩn nội dung?', message: 'Nội dung sẽ bị ẩn khỏi bảng tin. Có thể khôi phục lại trong danh sách đã ẩn.', confirmText: 'Ẩn nội dung', danger: true })) review.mutate({ id: r.id, action: 'HIDE_CONTENT' }); }}>
                  Ẩn nội dung
                </Button>
                <Button fullWidth={false} variant="secondary"
                  loading={review.isPending && review.variables?.id === r.id && review.variables.action === 'DISMISS'}
                  onClick={() => review.mutate({ id: r.id, action: 'DISMISS' })}>
                  Bỏ qua
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {confirmDialog}
      {list.isSuccess && <Pager page={page} total={list.data.meta.total} onChange={setPage} />}
    </section>
  );
}
