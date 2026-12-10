'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationsApi } from '@/services/notifications';
import { formatDateTime, formatRelative } from '@/lib/datetime';

/** Số chưa đọc dùng meta.total của bộ lọc isRead=false, không chỉ đếm 20 dòng trang đầu. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const cache = useQueryClient();
  const unread = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => notificationsApi.list(0, false),
    refetchInterval: 60_000,
  });
  const all = useQuery({
    queryKey: ['notifications', 'recent'],
    queryFn: () => notificationsApi.list(),
    enabled: open,
  });
  const mark = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);
  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        aria-label="Thông báo"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border hover:bg-surface-muted"
      >
        <Bell size={20} aria-hidden="true" />
        {(unread.data?.meta.total ?? 0) > 0 && (
          <span
            className="absolute -right-1 -top-1 rounded-full bg-error px-1.5 py-0.5 text-caption text-white"
            aria-label={`${unread.data!.meta.total} thông báo chưa đọc`}
          >
            {unread.data!.meta.total > 99 ? '99+' : unread.data!.meta.total}
          </span>
        )}
      </button>
      {open && (
        <section
          aria-label="Thông báo của bạn"
          className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-card border border-border bg-surface p-3 text-left shadow-lg"
        >
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Thông báo</h2>
            {(unread.data?.meta.total ?? 0) > 0 && (
              <span className="text-caption text-text-secondary">{unread.data!.meta.total} chưa đọc</span>
            )}
          </div>
          {(all.isPending || unread.isPending) && <p className="text-body">Đang tải...</p>}
          {(all.isError || unread.isError) && (
            <p role="alert" className="text-body text-error">
              Không tải được thông báo.
            </p>
          )}
          <ul className="max-h-96 space-y-1 overflow-y-auto">
            {all.data?.items.map((item) => (
              <li
                key={item.id}
                className={
                  'relative rounded-control p-3 pl-6 text-body ' +
                  (item.isRead ? 'text-text-secondary' : 'bg-background')
                }
              >
                {/* Chưa đọc: chấm màu + nền kem nhạt; đã đọc: chữ nhạt, không khung. */}
                {!item.isRead && (
                  <span aria-hidden="true" className="absolute left-2 top-[18px] h-2 w-2 rounded-full bg-info" />
                )}
                <p className={item.isRead ? '' : 'font-semibold'}>
                  {!item.isRead && <span className="sr-only">Chưa đọc: </span>}
                  {item.title}
                </p>
                <p className="mt-1 line-clamp-2 whitespace-pre-wrap">{item.content}</p>
                <p className="mt-1 text-caption text-text-secondary" title={formatDateTime(item.createdAt)}>
                  {formatRelative(item.createdAt)}
                </p>
                <div className="flex flex-wrap gap-x-4">
                {item.refType === 'POST' && item.refId && (
                  <Link href={`/community?item=${item.refId}`} className="mt-2 inline-flex min-h-9 items-center text-body text-info underline"
                    onClick={() => { if (!item.isRead) mark.mutate(item.id); setOpen(false); }}>
                    Xem bài viết
                  </Link>
                )}
                {item.refType === 'PERSON' && item.refId && (
                  <Link href={`/persons/${item.refId}`} className="mt-2 inline-flex min-h-9 items-center text-body text-info underline"
                    onClick={() => { if (!item.isRead) mark.mutate(item.id); setOpen(false); }}>
                    Xem hồ sơ
                  </Link>
                )}
                {!item.isRead && (
                  <button
                    type="button"
                    className="mt-2 min-h-9 text-body underline"
                    disabled={mark.isPending}
                    onClick={() => mark.mutate(item.id)}
                  >
                    Đánh dấu đã đọc
                  </button>
                )}
                </div>
              </li>
            ))}
          </ul>
          {all.data?.items.length === 0 && (
            <p className="text-body text-text-secondary">Chưa có thông báo.</p>
          )}
          {all.data && all.data.meta.total > all.data.items.length && (
            <p className="mt-2 text-caption text-text-secondary">
              Đang hiển thị 20 thông báo mới nhất.
            </p>
          )}
          {mark.isError && (
            <p role="alert" className="mt-2 text-body text-error">
              Không đánh dấu được đã đọc.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
