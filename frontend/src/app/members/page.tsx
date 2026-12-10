'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { AccessState, useHeritageAccess } from '@/components/heritage/HeritageAccess';
import { RelationModal, selectClass, yearOf, type RelationMode } from '@/components/genealogy/RelationModal';
import { Avatar } from '@/components/genealogy/PersonNode';
import { PersonFormModal } from '@/components/genealogy/PersonFormModal';
import { genealogyApi, type Person } from '@/services/genealogy';
import { AdminFamilyPicker, useAdminFamily } from '@/components/admin/AdminFamilyPicker';
import { ResetCodeModal } from '@/components/admin/ResetCodeModal';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { branchesOf } from '@/services/admin';

const PAGE_SIZE = 20;


export default function MembersPage() {
  const access = useHeritageAccess();
  const adminFamily = useAdminFamily() ?? ''; // gia đình chung chọn ở header (SCRUM-118)
  const familyId = access.familyId ?? (access.isSystemAdmin ? adminFamily.trim() : '');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Person | 'new' | null>(null);
  const [relation, setRelation] = useState<{ person: Person; mode: RelationMode } | null>(null);
  const [resetting, setResetting] = useState<Person | null>(null);
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState<'' | 'alive' | 'deceased'>('');
  const branches = useQuery({
    queryKey: ['branches', familyId],
    enabled: access.isReady && Boolean(familyId),
    queryFn: () => branchesOf(familyId),
  });
  const branchName = new Map((branches.data?.items ?? []).map((b) => [b.id ?? '', b.name ?? '']));
  const list = useQuery({
    queryKey: ['members', familyId, q, branchId, status, page],
    enabled: access.isReady && Boolean(familyId),
    queryFn: () => genealogyApi.persons(familyId, { q: q || undefined, branchId: branchId || undefined,
      isDeceased: status ? status === 'deceased' : undefined, page, size: PAGE_SIZE, sort: 'fullName,asc' }),
  });
  const filtered = Boolean(q || branchId || status);
  const canIssueReset = access.isSystemAdmin
    || (access.membership.data?.role === 'BRANCH_ADMIN' && !access.membership.data?.branchId);
  const actionsOf = (p: Person): ActionMenuItem[] => [
    // BR-GEN-20: Sửa theo canEdit do backend tính (chính chủ, hoặc quản trị với hồ sơ chưa có tài khoản).
    ...(p.canEdit ? [{ label: 'Sửa thông tin', onSelect: () => setEditing(p) }] : []),
    // Thêm quan hệ theo canManage của từng người (phạm vi chi, RelationshipService); ngoài phạm vi thì ẩn.
    ...(p.canManage ? [
      { label: 'Thêm cha/mẹ', onSelect: () => setRelation({ person: p, mode: 'parent' }) },
      { label: 'Thêm vợ/chồng', onSelect: () => setRelation({ person: p, mode: 'spouse' }) },
    ] : []),
    // UC-AUTH-15: chỉ hồ sơ đã gắn tài khoản; backend kiểm phạm vi và BR-AUTH-24.
    // BR-AUTH-24: chỉ trưởng họ (không gán chi) hoặc quản trị, không cấp cho chính mình.
    ...(canIssueReset && p.userId && p.userId !== access.profile.data?.id
      ? [{ label: 'Cấp mã đặt lại mật khẩu', separated: true, onSelect: () => setResetting(p) }] : []),
  ];
  const total = list.data?.meta.total ?? 0;
  const error = (access.membership.error as Error | undefined)?.message ?? (list.error as Error | undefined)?.message;

  return (
    <main className="mx-auto min-h-screen max-w-4xl space-y-6 px-4 py-8 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-page-title">Thành viên</h1>
          <p className="mt-1 text-body text-text-secondary">Tìm thành viên, thêm hồ sơ và quan hệ gia đình.</p>
        </div>
        {access.isAdmin && familyId && <Button fullWidth={false} onClick={() => setEditing('new')}>Thêm thành viên</Button>}
      </header>
      <AccessState loading={access.membership.isLoading || access.profile.isLoading} error={error} />
      {access.isSystemAdmin && !access.familyId && (
        <AdminFamilyPicker />
      )}
      {familyId && <>
        <form className="flex flex-wrap items-end gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setPage(0); setQ(search.trim()); }}>
          <div className="min-w-[200px] flex-1"><TextField label="Tìm theo họ tên" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <Button type="submit" fullWidth={false} variant="secondary">Tìm</Button>
          {(branches.data?.items.length ?? 0) > 0 && (
            <label className="grid gap-1 text-label">
              Chi
              <select className={selectClass + ' min-w-[160px]'} value={branchId} onChange={(e) => { setPage(0); setBranchId(e.target.value); }}>
                <option value="">Tất cả các chi</option>
                {branches.data?.items.map((b) => <option key={b.id} value={b.id ?? ''}>{b.name}</option>)}
              </select>
            </label>
          )}
          <label className="grid gap-1 text-label">
            Trạng thái
            <select className={selectClass + ' min-w-[140px]'} value={status}
              onChange={(e) => { setPage(0); setStatus(e.target.value as '' | 'alive' | 'deceased'); }}>
              <option value="">Tất cả</option>
              <option value="alive">Còn sống</option>
              <option value="deceased">Đã mất</option>
            </select>
          </label>
          {filtered && (
            <Button fullWidth={false} variant="secondary" onClick={() => { setSearch(''); setQ(''); setBranchId(''); setStatus(''); setPage(0); }}>Xóa lọc</Button>
          )}
        </form>
        {list.isPending && <p className="text-body text-text-secondary">Đang tải danh sách...</p>}
        {list.isSuccess && list.data.items.length === 0 && (
          <p className="rounded-card bg-surface p-5 text-body text-text-secondary">
            {filtered ? 'Không có thành viên phù hợp.' : 'Gia đình chưa có thành viên.'}
          </p>
        )}
        {list.isSuccess && list.data.items.length > 0 && (
          <ul className="divide-y divide-border rounded-card border border-border bg-surface shadow-card">
            {list.data.items.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2 md:px-4">
                {/* Bấm cả dòng để mở trang cá nhân (SCRUM-117); thao tác gom vào nút "⋯". */}
                <Link href={`/persons/${p.id}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-control hover:bg-surface-muted">
                  <Avatar mediaId={p.avatarMediaId} name={p.fullName ?? ''} size="h-10 w-10" />
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-label">{p.fullName}</span>
                      {p.userId && <span className="shrink-0 rounded-full bg-success-soft px-2 text-caption text-success">Có tài khoản</span>}
                    </span>
                    <span className="block truncate text-caption text-text-secondary">
                      {[yearOf(p) && `Sinh ${yearOf(p)}`, p.currentProvince, p.isDeceased && 'Đã mất'].filter(Boolean).join(' · ') || 'Chưa có thông tin'}
                    </span>
                  </span>
                </Link>
                {p.branchId && branchName.get(p.branchId) && (
                  <span className="hidden shrink-0 rounded-full bg-surface-muted px-3 py-1 text-caption text-text-secondary md:inline">
                    {branchName.get(p.branchId)}
                  </span>
                )}
                <ActionMenu label={`Thao tác với ${p.fullName ?? 'thành viên'}`} items={actionsOf(p)} />
              </li>
            ))}
          </ul>
        )}
        {total > PAGE_SIZE && <nav className="flex items-center justify-between" aria-label="Phân trang">
          <Button fullWidth={false} variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Trang trước</Button>
          <span className="text-caption text-text-secondary">Trang {page + 1}/{Math.ceil(total / PAGE_SIZE)}</span>
          <Button fullWidth={false} variant="secondary" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage(page + 1)}>Trang sau</Button>
        </nav>}
      </>}
      {editing && familyId && <PersonFormModal familyId={familyId} person={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {relation && familyId && <RelationModal familyId={familyId} {...relation} onClose={() => setRelation(null)} />}
      {resetting?.userId && <ResetCodeModal userId={resetting.userId} fullName={resetting.fullName ?? ''} onClose={() => setResetting(null)} />}
    </main>
  );
}
