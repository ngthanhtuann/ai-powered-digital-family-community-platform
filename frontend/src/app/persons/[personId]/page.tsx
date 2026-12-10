'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/genealogy/PersonNode';
import { PersonFormModal } from '@/components/genealogy/PersonFormModal';
import { DeathReportBox } from '@/components/genealogy/DeathReportBox';
import { ProtectedPostImages } from '@/components/community/ProtectedPostImages';
import { ApiError } from '@/lib/api';
import { formatDate, formatDateTime, formatRelative } from '@/lib/datetime';
import { genealogyApi, toPersonInput, type Person, type TreeData, type TreeNode } from '@/services/genealogy';
import { directoryApi } from '@/services/directory';
import { communityApi, type Post } from '@/services/community/posts';
import { Comments, ReactionBar } from '@/components/community/PostInteractions';
import { useHeritageAccess } from '@/components/heritage/HeritageAccess';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { useConfirm } from '@/components/ui/ConfirmDialog';

const GENDER_LABEL: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' };
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const MAX_PHOTO = 5 * 1024 * 1024; // conventions.md: ảnh tối đa 5 MB
const POSTS_PER_PAGE = 10;
const buttonClass = 'inline-flex min-h-11 items-center rounded-control border border-border px-4 text-label hover:bg-surface-muted';

/** 404 nghĩa là người đó chưa khai hồ sơ nghề nghiệp/học vấn, không phải lỗi. */
const optional = <T,>(load: () => Promise<T>) => () =>
  load().catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });

/** Đổi ảnh đại diện: tải ảnh lên hồ sơ rồi gán bằng PUT (BR-GEN-20: ai sửa được hồ sơ thì đổi được ảnh). */
function AvatarUpload({ personId, person }: { personId: string; person: Person }) {
  const cache = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: async (file: File) => {
      const media = await genealogyApi.uploadPersonPhoto(personId, file);
      return genealogyApi.updatePerson(personId, { ...toPersonInput(person), avatarMediaId: media.id });
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: ['person'] }),
    onError: (e) => setError(e instanceof Error ? e.message : 'Không đổi được ảnh, vui lòng thử lại.'),
  });
  return (
    <div>
      <label className={buttonClass + ' cursor-pointer'}>
        {change.isPending ? 'Đang tải ảnh...' : 'Đổi ảnh đại diện'}
        <input type="file" accept={PHOTO_TYPES} className="sr-only" disabled={change.isPending}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setError(null);
            if (!PHOTO_TYPES.split(',').includes(file.type)) return setError('Chỉ nhận ảnh JPG, PNG, WEBP.');
            if (file.size > MAX_PHOTO) return setError('Ảnh tối đa 5 MB.');
            change.mutate(file);
          }} />
      </label>
      {error && <p role="alert" className="mt-1 text-caption text-error">{error}</p>}
    </div>
  );
}

type Relative = { node: TreeNode; note?: string };
const KIND_NOTE: Record<string, string> = { ADOPTED: 'con nuôi', STEP: 'con kế' };
const PARENT_NOTE: Record<string, string> = { ADOPTED: 'nuôi', STEP: 'kế' };
const MARRIAGE_NOTE: Record<string, string> = { DIVORCED: 'đã ly hôn', WIDOWED: 'góa' };
const TABS = [['family', 'Gia đình'], ['about', 'Giới thiệu'], ['life', 'Dòng đời'], ['posts', 'Bài đăng']] as const;
type Tab = (typeof TABS)[number][0];

/** Cha mẹ, vợ/chồng, anh chị em, con của một người, lấy từ cây cả dòng họ (cùng cache với trang cây). */
function relativesOf(id: string, tree?: TreeData) {
  const nodes = new Map((tree?.nodes ?? []).map((n) => [n.id ?? '', n]));
  const edges = tree?.edges ?? [];
  const pick = (otherId: string | undefined, note?: string): Relative[] => {
    const node = nodes.get(otherId ?? '');
    return node ? [{ node, note }] : [];
  };
  const pc = edges.filter((e) => e.type === 'PARENT_CHILD');
  const parents = pc.filter((e) => e.target === id).flatMap((e) => pick(e.source, PARENT_NOTE[e.kind ?? '']));
  const parentIds = new Set(parents.map((r) => r.node.id));
  // Ghi "nuôi"/"kế" chỉ khi anh chị em không là con ruột của cha/mẹ chung nào.
  const siblingNotes = new Map<string | undefined, string | undefined>();
  for (const e of pc.filter((e) => parentIds.has(e.source) && e.target !== id)) {
    const note = PARENT_NOTE[e.kind ?? ''];
    siblingNotes.set(e.target, siblingNotes.has(e.target) && !siblingNotes.get(e.target) ? undefined : note);
  }
  return {
    parents,
    spouses: edges.filter((e) => e.type === 'MARRIAGE' && (e.source === id || e.target === id))
      .flatMap((e) => pick(e.source === id ? e.target : e.source, MARRIAGE_NOTE[e.status ?? ''])),
    siblings: [...siblingNotes].flatMap(([sid, note]) => pick(sid, note)),
    children: pc.filter((e) => e.source === id).flatMap((e) => pick(e.target, KIND_NOTE[e.kind ?? ''])),
  };
}

function RelativeChip({ relative }: { relative: Relative }) {
  const { node, note } = relative;
  const meta = [node.birthYear, note].filter(Boolean).join(' · ');
  const body = (
    <>
      <Avatar mediaId={node.avatarMediaId} name={node.fullName ?? ''} size="h-8 w-8" />
      <span className="text-body">{node.fullName}</span>
      {meta && <span className="text-caption text-text-secondary">{meta}</span>}
    </>
  );
  const cls = 'inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface py-1 pl-1 pr-3';
  // BR-GEN-28: hồ sơ đã ẩn sau ly hôn thì không mở được.
  return node.locked ? <span className={`${cls} opacity-60`}>{body}</span>
    : <Link href={`/persons/${node.id}`} className={`${cls} hover:bg-surface-muted`}>{body}</Link>;
}

/** Mốc đời người ghép từ dữ liệu có sẵn: sinh, các con ra đời, mất (hôn nhân chưa có ngày trên API cây). */
function lifeEvents(p: Person, children: Relative[]) {
  const birth = p.birthDate ? Number(p.birthDate.slice(0, 4)) : p.birthYear;
  const events: { year: number; text: string }[] = [];
  if (birth) events.push({ year: birth, text: `Sinh ra${p.birthplace ? ` tại ${p.birthplace}` : ''}` });
  children.forEach(({ node, note }) => {
    if (node.birthYear) events.push({ year: node.birthYear, text: `${note === 'con nuôi' ? 'Con nuôi' : note === 'con kế' ? 'Con kế' : 'Con'} ${node.fullName} ra đời` });
  });
  const death = p.deathDate ? Number(p.deathDate.slice(0, 4)) : undefined;
  if (death) events.push({ year: death, text: `Mất${p.burialPlace ? `, an táng tại ${p.burialPlace}` : ''}` });
  return events.sort((a, b) => a.year - b.year).map((e) => ({ ...e, age: birth ? e.year - birth : undefined }));
}

/** Cảm xúc và bình luận ngay trên trang cá nhân, không phải sang Bảng tin (SCRUM-120). */
function PostActions({ post, userId, canReport }: { post: Post; userId?: string; canReport: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ReactionBar post={post} invalidateKey={['person-posts']} commentsOpen={open}
        onToggleComments={() => setOpen((v) => !v)} />
      {open && <Comments postId={post.id} userId={userId} canReport={canReport} />}
    </>
  );
}

/**
 * Trang cá nhân kiểu mạng xã hội nội bộ (SCRUM-117, SCRUM-119): ảnh, giới thiệu, nghề nghiệp, học vấn, vị trí trên
 * gia phả và bài đăng. Chính chủ (hoặc người có quyền theo BR-GEN-20) sửa hồ sơ, đổi ảnh ngay tại đây.
 * Dữ liệu trẻ dưới 16 tuổi đã được backend giới hạn (BR-GEN-10, privacy.md).
 */
export default function PersonPage() {
  const { personId } = useParams<{ personId: string }>();
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>('family');
  const person = useQuery({ queryKey: ['person', personId], queryFn: () => genealogyApi.person(personId), retry: false });
  const me = useQuery({ queryKey: ['person', 'me'], queryFn: genealogyApi.myPerson, retry: false });
  const access = useHeritageAccess();
  const p = person.data;
  const router = useRouter();
  const cache = useQueryClient();
  const [confirm, confirmDialog] = useConfirm();
  // UC-GEN-03: xóa mềm; còn quan hệ cha-mẹ-con hoặc hôn nhân thì backend trả GEN_004 (BR-GEN-09).
  const remove = useMutation({
    mutationFn: () => genealogyApi.deletePerson(personId),
    onSuccess: async () => {
      await Promise.all(['tree', 'members', 'persons-pick'].map((key) => cache.invalidateQueries({ queryKey: [key] })));
      router.replace(`/families/${p?.familyId}/tree`);
    },
  });
  const profession = useQuery({
    queryKey: ['profession-profile', personId],
    queryFn: optional(() => directoryApi.professionProfile(personId)),
    enabled: Boolean(p),
    retry: false,
  });
  const education = useQuery({
    queryKey: ['education-profile', personId],
    queryFn: optional(() => directoryApi.educationProfile(personId)),
    enabled: Boolean(p),
    retry: false,
  });
  const posts = useQuery({
    queryKey: ['person-posts', p?.userId, page],
    queryFn: () => communityApi.postsByAuthor(p!.userId!, page),
    enabled: Boolean(p?.userId),
  });

  const tree = useQuery({
    queryKey: ['tree', p?.familyId],
    queryFn: () => genealogyApi.tree(p!.familyId!, { depth: 10 }),
    enabled: Boolean(p?.familyId),
  });
  const myId = me.data?.id;
  const relation = useQuery({
    queryKey: ['relationship', personId, myId],
    queryFn: () => genealogyApi.relationship(personId, myId!),
    enabled: Boolean(p && myId && myId !== personId),
    retry: false,
  });

  if (person.isPending) return <p role="status" className="text-body text-text-secondary">Đang tải trang cá nhân...</p>;
  if (person.isError || !p) {
    return <p role="alert" className="text-body text-error">Không thể tải hồ sơ. {(person.error as Error | null)?.message}</p>;
  }

  const isMe = me.data?.id === p.id;
  const year = p.birthDate ? Number(p.birthDate.slice(0, 4)) : p.birthYear;
  const facts: [string, string | null | undefined][] = [
    ['Giới tính', p.gender ? GENDER_LABEL[p.gender] : null],
    ['Ngày sinh', p.birthDate ? formatDate(p.birthDate) : year ? `Năm ${year}` : null],
    ['Quê quán', p.birthplace],
    ['Nơi ở', [p.currentAddress, p.currentProvince].filter(Boolean).join(', ') || null],
    ['Ngày mất', p.isDeceased ? (p.deathDate ? formatDate(p.deathDate) : 'Đã mất') : null],
    ['Nơi an táng', p.burialPlace],
  ];
  const job = profession.data;
  const school = education.data;
  const total = posts.data?.meta.total ?? 0;
  const family = relativesOf(p.id ?? '', tree.data);
  const familyGroups: [string, Relative[]][] = [
    ['Cha mẹ', family.parents], ['Vợ / chồng', family.spouses], ['Anh chị em', family.siblings], ['Con', family.children],
  ];
  const events = lifeEvents(p, family.children);
  const tabPanel = (key: Tab) => ({ role: 'tabpanel', id: `panel-${key}`, 'aria-labelledby': `tab-${key}` });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section aria-labelledby="person-name" className="rounded-card border border-border bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar mediaId={p.avatarMediaId} name={p.fullName ?? ''} size="h-24 w-24" />
          <div className="min-w-0 flex-1">
            <h1 id="person-name" className="text-page-title break-words">{p.fullName}</h1>
            <p className="text-body text-text-secondary">
              {[job?.jobTitle, p.currentProvince, year && `Sinh ${year}`, p.isDeceased && 'Đã mất'].filter(Boolean).join(' · ') || 'Thành viên dòng họ'}
            </p>
            {p.note && <p className="mt-2 whitespace-pre-wrap break-words text-body">{p.note}</p>}
            {relation.data?.supported && (
              <p className="mt-2 rounded-control bg-warning-soft px-3 py-2 text-body">
                <span className="font-semibold">Quan hệ với bạn:</span> {relation.data.description}{' '}
                <Link href={`/families/${p.familyId}/tree?a=${p.id}&b=${myId}`} className="text-info underline">Xem đường quan hệ</Link>
              </p>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/families/${p.familyId}/tree?focus=${p.id}`}
            className="inline-flex min-h-11 items-center rounded-control bg-primary px-4 text-label text-cream-on-dark">
            Xem trên gia phả
          </Link>
          {p.canEdit && (
            <>
              <Button fullWidth={false} variant="secondary" onClick={() => setEditing(true)}>Chỉnh sửa hồ sơ</Button>
              <AvatarUpload personId={personId} person={p} />
            </>
          )}
          <Link href={`/assistant?q=${encodeURIComponent(`Kể cho tôi nghe về ${p.fullName}`)}`} className={buttonClass}>
            Hỏi trợ lý AI về người này
          </Link>
          {isMe && <Link href="/profile/account" className={buttonClass}>Tài khoản đăng nhập</Link>}
          {p.canManage && (
            <ActionMenu label={`Thao tác khác với hồ sơ ${p.fullName}`} items={[{
              label: 'Xóa hồ sơ',
              onSelect: async () => {
                if (await confirm({
                  title: 'Xóa hồ sơ?',
                  message: `Hồ sơ “${p.fullName}” sẽ bị xóa khỏi gia phả. Người còn quan hệ cha mẹ, con cái hoặc hôn nhân thì phải gỡ các quan hệ đó trước.`,
                  confirmText: 'Xóa hồ sơ', danger: true,
                })) remove.mutate();
              },
            }]} />
          )}
        </div>
        {remove.isError && <p role="alert" className="mt-2 text-body text-error">{(remove.error as Error).message}</p>}
      </section>

      <DeathReportBox person={p} />
      {confirmDialog}

      <div role="tablist" aria-label="Thông tin hồ sơ" className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" id={`tab-${key}`} aria-selected={tab === key} aria-controls={`panel-${key}`}
            onClick={() => setTab(key)}
            className={`min-h-11 shrink-0 border-b-2 px-4 text-label ${tab === key ? 'border-primary text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}>
            {label}{key === 'posts' && total > 0 ? ` (${total})` : ''}
          </button>
        ))}
      </div>

      {tab === 'family' && (
        <section {...tabPanel('family')} className="space-y-4 rounded-card border border-border bg-surface p-5">
          {tree.isPending && <p className="text-body text-text-secondary">Đang tải người thân...</p>}
          {tree.isError && <p role="alert" className="text-body text-error">Không tải được người thân.</p>}
          {tree.isSuccess && familyGroups.every(([, list]) => list.length === 0) && (
            <p className="text-body text-text-secondary">Chưa có người thân nào được nối trên gia phả.</p>
          )}
          {familyGroups.filter(([, list]) => list.length > 0).map(([label, list]) => (
            <div key={label} className="space-y-2">
              <h2 className="text-caption font-semibold uppercase text-text-secondary">{label}</h2>
              <div className="flex flex-wrap gap-2">
                {list.map((r) => <RelativeChip key={r.node.id} relative={r} />)}
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === 'life' && (
        <section {...tabPanel('life')} className="rounded-card border border-border bg-surface p-5">
          {events.length === 0 ? <p className="text-body text-text-secondary">Chưa đủ dữ liệu để dựng dòng đời.</p> : (
            <ol className="space-y-3 border-l-4 border-border pl-4">
              {events.map((e, i) => (
                <li key={i} className="text-body">
                  <span className="font-semibold">{e.year}</span>
                  {e.age !== undefined && e.age > 0 && <span className="text-text-secondary"> · {e.age} tuổi</span>}
                  <span> · {e.text}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {tab === 'about' && (
        <div {...tabPanel('about')} className="grid gap-6 md:grid-cols-2">
          <section aria-labelledby="gioi-thieu" className="space-y-3 rounded-card border border-border bg-surface p-5">
            <h2 id="gioi-thieu" className="text-section-title">Giới thiệu</h2>
            <dl className="space-y-2">
              {facts.filter(([, value]) => value).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-caption text-text-secondary">{label}</dt>
                  <dd className="break-words text-body">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-labelledby="nghe-hoc" className="space-y-3 rounded-card border border-border bg-surface p-5">
            <h2 id="nghe-hoc" className="text-section-title">Nghề nghiệp và học vấn</h2>
            {(profession.isPending || education.isPending) && <p className="text-body text-text-secondary">Đang tải...</p>}
            {job && (
              <p className="text-body">
                {job.jobTitle}{job.company ? ` tại ${job.company}` : ''}{job.workLocation ? ` (${job.workLocation})` : ''}
              </p>
            )}
            {school && (
              <p className="text-body">
                Học {school.school}{school.degree ? `, ${school.degree}` : ''}{school.graduationYear ? `, tốt nghiệp ${school.graduationYear}` : ''}
              </p>
            )}
            {profession.isSuccess && education.isSuccess && !job && !school && (
              <p className="text-body text-text-secondary">Chưa cập nhật.</p>
            )}
            {(profession.isError || education.isError) && (
              <p role="alert" className="text-body text-error">Không tải được nghề nghiệp, học vấn.</p>
            )}
          </section>
        </div>
      )}

      {tab === 'posts' && (
        <section {...tabPanel('posts')} aria-labelledby="tab-posts" className="space-y-4">
          {!p.userId && <p className="rounded-card bg-surface p-5 text-body text-text-secondary">Người này chưa có tài khoản nên chưa có bài đăng.</p>}
          {posts.isPending && p.userId && <p className="text-body text-text-secondary">Đang tải bài đăng...</p>}
          {posts.isError && <p role="alert" className="text-body text-error">{(posts.error as Error).message}</p>}
          {posts.isSuccess && posts.data.items.length === 0 && (
            <p className="rounded-card bg-surface p-5 text-body text-text-secondary">Chưa có bài đăng bạn xem được.</p>
          )}
          <ul className="space-y-4">
            {posts.data?.items.map((post) => (
              <li key={post.id}>
                <article className="rounded-card border border-border bg-surface p-5 shadow-card">
                  <header className="flex items-center gap-3">
                    <Avatar mediaId={p.avatarMediaId} name={p.fullName ?? ''} size="h-12 w-12" />
                    <div className="min-w-0">
                      <p className="text-label">{p.fullName}</p>
                      <p className="text-caption text-text-secondary">
                        <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)}>{formatRelative(post.createdAt)}</time> · {post.audience === 'DESCENDANTS' ? 'Người xem: con cháu' : post.branchId ? 'Người xem: một chi' : 'Người xem: cả dòng họ'}
                        {post.type === 'NEWS' ? ' · Tin tức gia đình' : ''}
                      </p>
                    </div>
                  </header>
                  {/* Nội dung bài cỡ chữ lớn hơn để dễ đọc (góp ý 18/11/2026). */}
                  <p className="mt-4 whitespace-pre-wrap break-words text-section-title font-normal">{post.content}</p>
                  <ProtectedPostImages postId={post.id} preview={post.media ?? []} total={post.mediaCount ?? 0}
                    canDelete={post.canDelete} />
                  <PostActions post={post} userId={access.profile.data?.id} canReport={!access.isSystemAdmin} />
                </article>
              </li>
            ))}
          </ul>
          {total > POSTS_PER_PAGE && (
            <nav aria-label="Phân trang bài đăng" className="flex items-center justify-between">
              <Button fullWidth={false} variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Trang trước</Button>
              <span className="text-caption text-text-secondary">Trang {page + 1}/{Math.ceil(total / POSTS_PER_PAGE)}</span>
              <Button fullWidth={false} variant="secondary" disabled={(page + 1) * POSTS_PER_PAGE >= total} onClick={() => setPage(page + 1)}>Trang sau</Button>
            </nav>
          )}
        </section>
      )}
      {editing && (
        <PersonFormModal familyId={p.familyId ?? ''} person={p} onClose={() => setEditing(false)}
          career={{ profession: profession.data ?? null, education: education.data ?? null }} />
      )}
    </div>
  );
}
