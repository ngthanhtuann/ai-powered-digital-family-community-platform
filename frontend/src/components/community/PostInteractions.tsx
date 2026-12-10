'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, LoaderCircle, MessageSquare, SendHorizontal } from 'lucide-react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { communityApi, type Comment, type Post, type ReactionType } from '@/services/community/posts';
import { formatDateTime, formatRelative } from '@/lib/datetime';
import Link from 'next/link';
import { Avatar } from '@/components/genealogy/PersonNode';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { ActionMenu } from '@/components/ui/ActionMenu';

// Bình luận, báo cáo vi phạm và cảm xúc dùng chung cho Bảng tin và trang cá nhân (SCRUM-120).

export const reactions: { type: ReactionType; label: string }[] = [
  { type: 'LIKE', label: '👍 Thích' },
  { type: 'LOVE', label: '❤️ Yêu thích' },
  { type: 'HAHA', label: '😄 Vui' },
  { type: 'SAD', label: '😢 Buồn' },
];

export const dateText = (value: string) => formatRelative(value);
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Có lỗi xảy ra.';
// Cùng kiểu ô nhập với TextField và StoryForm (design-system.md mục 4).
export const inputClass = 'w-full rounded-control border border-border-strong bg-surface-muted px-3 py-2 text-body '
  + 'text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-info';
// Nút dạng chữ vẫn đủ vùng chạm 44px.
export const linkButtonClass = 'min-h-11 px-1 text-sm font-medium underline-offset-2 hover:underline disabled:opacity-60';

export type ReportTarget = { targetType: 'POST' | 'COMMENT'; targetId: string; label: string };

/** Hộp thoại nhập lý do báo cáo; mở từ mục "Báo cáo" trong menu "⋯" của bài viết và bình luận. */
export function ReportDialog({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const report = useMutation({
    mutationFn: () => communityApi.report(target.targetType, target.targetId, reason.trim()),
  });
  const close = onClose;
  return (
        <Modal open title={`Báo cáo ${target.label}`} onClose={close}
          description="Trưởng họ, trưởng chi hoặc quản trị hệ thống sẽ xem xét và ẩn nội dung nếu vi phạm.">
          {report.isSuccess ? (
            <div className="space-y-4">
              <p role="status" className="text-body">Đã gửi báo cáo. Cảm ơn bạn.</p>
              <Button onClick={close}>Đóng</Button>
            </div>
          ) : (
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); report.mutate(); }}>
              <label htmlFor={'report-' + target.targetId} className="block font-medium">Lý do</label>
              <textarea id={'report-' + target.targetId} className={inputClass} maxLength={255} required
                value={reason} onChange={(event) => setReason(event.target.value)}
                placeholder="Ví dụ: quảng cáo, nội dung xúc phạm..." />
              <p className="text-xs text-text-secondary">{reason.length}/255</p>
              {report.isError && <p role="alert" className="text-error">{errorText(report.error)}</p>}
              <Button type="submit" loading={report.isPending} disabled={!reason.trim()}>Gửi báo cáo</Button>
            </form>
          )}
        </Modal>
  );
}

/** Ô viết bình luận một dòng, tự giãn khi gõ dài; Enter gửi, Shift+Enter xuống dòng. */
function CommentComposer({ id, label, value, onChange, onSubmit, pending, autoFocus, onCancel }: {
  id: string; label: string; value: string; onChange: (value: string) => void; onSubmit: () => void;
  pending: boolean; autoFocus?: boolean; onCancel?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight + 2}px`; // +2: viền trên và dưới
  }, [value]);
  const canSend = value.trim().length > 0 && !pending;
  return (
    <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); if (canSend) onSubmit(); }}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="min-w-0 flex-1">
        <textarea ref={ref} id={id} rows={1} maxLength={1000} required autoFocus={autoFocus} value={value}
          placeholder={`${label}...`} onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            // Bỏ qua Enter khi bộ gõ còn đang ghép chữ, để gõ tiếng Việt không gửi nhầm.
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (canSend) onSubmit();
            }
            if (event.key === 'Escape' && onCancel) onCancel();
          }}
          className={inputClass + ' block max-h-40 min-h-[42px] resize-none overflow-y-auto rounded-card'} />
        {value.length > 900 && <span className="mt-1 block px-3 text-caption text-text-secondary">{value.length}/1000</span>}
      </div>
      {onCancel && (
        <button type="button" className={linkButtonClass + ' text-text-secondary'} onClick={onCancel}>Hủy</button>
      )}
      <button type="submit" aria-label={label} disabled={!canSend}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-secondary text-text-primary hover:bg-gold-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info disabled:opacity-50">
        {pending ? <LoaderCircle aria-hidden="true" size={20} className="animate-spin" />
          : <SendHorizontal aria-hidden="true" size={20} strokeWidth={1.5} />}
      </button>
    </form>
  );
}

export function Comments({ postId, userId, canReport }: { postId: string; userId?: string; canReport: boolean }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [reporting, setReporting] = useState<Comment | null>(null);
  const query = useInfiniteQuery({
    queryKey: ['community-comments', postId],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => communityApi.comments(postId, pageParam),
    getNextPageParam: (last) =>
      (last.meta.page + 1) * last.meta.size < last.meta.total ? last.meta.page + 1 : undefined,
  });
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['community-comments', postId] });
    await client.invalidateQueries({ queryKey: ['community-posts'] });
    await client.invalidateQueries({ queryKey: ['person-posts'] }); // số bình luận trên trang cá nhân
  };
  const add = useMutation({
    mutationFn: () => communityApi.createComment(postId, draft),
    onSuccess: async () => { setDraft(''); await refresh(); },
  });
  const reply = useMutation({
    mutationFn: () => communityApi.createComment(postId, replyDraft, replyTo!.id),
    onSuccess: async () => { setReplyTo(null); setReplyDraft(''); await refresh(); },
  });
  const update = useMutation({
    mutationFn: () => communityApi.updateComment(editing!, editContent),
    onSuccess: async () => { setEditing(null); await refresh(); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => communityApi.deleteComment(id),
    onSuccess: refresh,
  });
  const [confirm, confirmDialog] = useConfirm();
  const comments = query.data?.pages.flatMap((page) => page.items) ?? [];
  const ids = new Set(comments.map((c) => c.id));
  // Câu trả lời mà bình luận gốc chưa tải (trang sau) thì hiện như bình luận thường.
  const roots = comments.filter((c) => !c.parentId || !ids.has(c.parentId));
  const repliesOf = new Map<string, Comment[]>();
  for (const c of comments) {
    if (c.parentId && ids.has(c.parentId)) repliesOf.set(c.parentId, [...(repliesOf.get(c.parentId) ?? []), c]);
  }
  // Bảng tin xếp mới nhất trước; câu trả lời đọc theo thứ tự thời gian.
  repliesOf.forEach((list) => list.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  // Bình luận dạng bong bóng; giờ, "Trả lời" và "⋯" (Sửa, Báo cáo, Xóa) chung một dòng nhỏ bên dưới.
  // Trả lời 1 cấp (BR-COM-14): câu trả lời thụt vào, avatar nhỏ hơn.
  const renderComment = (comment: Comment, isReply = false) => {
    const own = comment.createdBy === userId;
    const actions = [
      ...(own ? [{ label: 'Sửa', onSelect: () => { setEditing(comment.id); setEditContent(comment.content); } }] : []),
      // BR-COM-12: không báo cáo bình luận của chính mình.
      ...(canReport && !own ? [{ label: 'Báo cáo', onSelect: () => setReporting(comment) }] : []),
      ...(comment.canDelete ? [{ label: 'Xóa', separated: own || canReport, onSelect: async () => {
        if (await confirm({ title: 'Xóa bình luận?', message: 'Bình luận sẽ bị xóa khỏi bài viết.', confirmText: 'Xóa', danger: true })) remove.mutate(comment.id);
      } }] : []),
    ];
    const avatar = <Avatar mediaId={comment.authorAvatarMediaId} name={comment.authorName ?? ''} size={isReply ? 'h-6 w-6' : 'h-8 w-8'} />;
    const replies = repliesOf.get(comment.id) ?? [];
    return (
      <li key={comment.id} className="flex gap-2">
        {/* Bấm tên hoặc ảnh người bình luận để mở trang cá nhân (SCRUM-130); chưa gắn hồ sơ thì chỉ hiện tên. */}
        {comment.authorPersonId ? (
          <Link href={`/persons/${comment.authorPersonId}`} aria-label={`Trang cá nhân ${comment.authorName}`} className="shrink-0">
            {avatar}
          </Link>
        ) : <span className="shrink-0">{avatar}</span>}
        <div className="min-w-0 flex-1">
          {editing === comment.id ? (
            <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); update.mutate(); }}>
              <label htmlFor={'edit-' + comment.id} className="sr-only">Sửa bình luận</label>
              <textarea id={'edit-' + comment.id} className={inputClass} maxLength={1000} required autoFocus value={editContent}
                onChange={(event) => setEditContent(event.target.value)} />
              <div className="flex gap-2">
                <Button type="submit" fullWidth={false} loading={update.isPending} disabled={!editContent.trim()}>Lưu</Button>
                <Button variant="secondary" fullWidth={false} onClick={() => setEditing(null)}>Hủy</Button>
              </div>
            </form>
          ) : (
            <>
              <div className="inline-block max-w-full rounded-card bg-surface-muted px-3 py-2">
                {comment.authorPersonId
                  ? <Link href={`/persons/${comment.authorPersonId}`} className="text-label hover:underline">{comment.authorName}</Link>
                  : <span className="text-label">{comment.authorName}</span>}
                <p className="whitespace-pre-wrap break-words text-body">{comment.content}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 text-caption text-text-secondary">
                <span className="px-1" title={formatDateTime(comment.createdAt)}>{dateText(comment.createdAt)}</span>
                <button type="button" className="min-h-11 px-1 font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-info"
                  onClick={() => { setReplyTo(comment); setReplyDraft(''); }}>
                  Trả lời
                </button>
                <ActionMenu label="Thao tác với bình luận" items={actions} align="left" />
              </div>
            </>
          )}
          {replies.length > 0 && (
            <ul className="mt-1 space-y-2" aria-label="Các câu trả lời">
              {replies.map((item) => renderComment(item, true))}
            </ul>
          )}
          {replyTo && (replyTo.id === comment.id || replyTo.parentId === comment.id) && (
            <div className="mt-2 space-y-1">
              <CommentComposer id={'reply-' + comment.id} label={`Trả lời ${replyTo.authorName}`} value={replyDraft}
                onChange={setReplyDraft} onSubmit={() => reply.mutate()} pending={reply.isPending} autoFocus
                onCancel={() => setReplyTo(null)} />
              {reply.isError && <p role="alert" className="text-error">{errorText(reply.error)}</p>}
            </div>
          )}
        </div>
      </li>
    );
  };
  return (
    <section className="mt-3 space-y-3" aria-label="Bình luận">
      <h3 className="sr-only">Bình luận</h3>
      {query.isPending && <p className="text-text-secondary">Đang tải bình luận...</p>}
      {query.isError && (
        <div role="alert" className="space-y-2">
          <p className="break-words text-error">{errorText(query.error)}</p>
          <Button variant="secondary" fullWidth={false} onClick={() => void query.refetch()}>Thử lại</Button>
        </div>
      )}
      {roots.length > 0 && <ul className="space-y-3">{roots.map((item) => renderComment(item))}</ul>}
      {query.hasNextPage && (
        <button className={linkButtonClass} type="button" disabled={query.isFetchingNextPage}
          onClick={() => query.fetchNextPage()}>
          {query.isFetchingNextPage ? 'Đang tải...' : 'Xem thêm bình luận'}
        </button>
      )}
      {!query.isPending && !query.isError && comments.length === 0 &&
        <p className="text-text-secondary">Chưa có bình luận.</p>}
      <CommentComposer id={'comment-' + postId} label="Viết bình luận" value={draft} onChange={setDraft}
        onSubmit={() => add.mutate()} pending={add.isPending} />
      {(add.isError || update.isError || remove.isError) && (
        <p role="alert" className="text-error">{errorText(add.error || update.error || remove.error)}</p>
      )}
      {reporting && (
        <ReportDialog target={{ targetType: 'COMMENT', targetId: reporting.id, label: 'bình luận' }}
          onClose={() => setReporting(null)} />
      )}
      {confirmDialog}
    </section>
  );
}

/** Kiểu nút trong hàng hành động của bài đăng; vùng bấm cao 44px. */
export const postActionClass = 'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control px-2 text-label '
  + 'text-text-primary hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-info disabled:opacity-60';

/**
 * Dòng tổng cảm xúc và số bình luận, rồi hàng hành động: "Thích" (▾ chọn cảm xúc khác), "Bình luận" và nút thêm
 * của từng trang (Bảng tin thêm "Tóm tắt AI"). Dùng chung cho Bảng tin và trang cá nhân.
 */
export function PostActionBar({ post, onReact, reacting, commentsOpen, onToggleComments, extra }: {
  post: Post; onReact: (next: ReactionType | null) => void; reacting?: boolean;
  commentsOpen: boolean; onToggleComments: () => void; extra?: ReactNode;
}) {
  const mine = reactions.find((r) => r.type === post.myReaction);
  const used = reactions.filter((r) => post.reactionCounts[r.type] > 0);
  const total = used.reduce((sum, r) => sum + post.reactionCounts[r.type], 0);
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2 border-b border-border text-caption text-text-secondary">
        <span>
          {total > 0 && (
            <>
              <span aria-hidden="true">{used.map((r) => r.label.split(' ')[0]).join('')} </span>
              <span className="sr-only">{used.map((r) => `${r.label.slice(r.label.indexOf(' ') + 1)} ${post.reactionCounts[r.type]}`).join(', ')}; tổng </span>
              {total}
            </>
          )}
        </span>
        <button type="button" className="min-h-11 px-1 hover:underline focus-visible:outline-2 focus-visible:outline-info"
          aria-expanded={commentsOpen} onClick={onToggleComments}>
          {post.commentCount} bình luận
        </button>
      </div>
      <div className="flex gap-1 border-b border-border py-1" role="group" aria-label="Cảm xúc và bình luận">
        <div className="flex flex-1">
          <button type="button" aria-pressed={Boolean(mine)} disabled={reacting}
            className={postActionClass + (mine ? ' bg-surface-muted font-semibold' : '')}
            onClick={() => onReact(mine ? null : 'LIKE')}>
            {mine?.label ?? '👍 Thích'}
          </button>
          <ActionMenu label="Chọn cảm xúc khác" align="left"
            icon={<ChevronDown aria-hidden="true" size={16} strokeWidth={1.5} />}
            buttonClassName="flex h-11 w-9 items-center justify-center rounded-control text-text-primary hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-info"
            items={reactions.map(({ type, label }) => ({
              label: `${label} · ${post.reactionCounts[type]}${post.myReaction === type ? ' (đã chọn)' : ''}`,
              onSelect: () => onReact(post.myReaction === type ? null : type),
            }))} />
        </div>
        <button type="button" className={postActionClass} aria-expanded={commentsOpen} onClick={onToggleComments}>
          <MessageSquare aria-hidden="true" size={18} strokeWidth={1.5} /> Bình luận
        </button>
        {extra}
      </div>
    </div>
  );
}

/** Bài dài cắt sau 5 dòng, có nút "Xem thêm". */
export function PostContent({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  // shortcut: đoán bài dài theo số ký tự và số dòng thay vì đo chiều cao thật; đủ với bài chữ thường.
  const long = text.length > 400 || text.split('\n').length > 5;
  return (
    <>
      <p className={'whitespace-pre-wrap break-words' + (long && !expanded ? ' line-clamp-5' : '')}>{text}</p>
      {long && (
        <button type="button" aria-expanded={expanded} className={linkButtonClass + ' text-text-secondary'}
          onClick={() => setExpanded((value) => !value)}>
          {expanded ? 'Thu gọn' : 'Xem thêm'}
        </button>
      )}
    </>
  );
}

/** Hàng cảm xúc, bình luận cho nơi không giữ cache bảng tin (trang cá nhân): bấm xong tải lại các query trong invalidateKey. */
export function ReactionBar({ post, invalidateKey, commentsOpen, onToggleComments }: {
  post: Post; invalidateKey: readonly unknown[]; commentsOpen: boolean; onToggleComments: () => void;
}) {
  const client = useQueryClient();
  const react = useMutation({
    mutationFn: (next: ReactionType | null) =>
      next ? communityApi.react(post.id, next) : communityApi.removeReaction(post.id),
    onSettled: () => client.invalidateQueries({ queryKey: invalidateKey }),
  });
  return (
    <>
      <PostActionBar post={post} onReact={(next) => react.mutate(next)} reacting={react.isPending}
        commentsOpen={commentsOpen} onToggleComments={onToggleComments} />
      {react.isError && <p role="alert" className="mt-2 text-error">{errorText(react.error)}</p>}
    </>
  );
}
