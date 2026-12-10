'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Table, type TableColumn } from '@/components/ui/Table';
import { TextField } from '@/components/ui/TextField';
import { AccessState, useHeritageAccess } from '@/components/heritage/HeritageAccess';
import { BranchSelect } from '@/components/admin/BranchSelect';
import { useAdminFamily } from '@/components/admin/AdminFamilyPicker';
import { ResetCodeModal } from '@/components/admin/ResetCodeModal';
import { ActionMenu, type ActionMenuItem } from '@/components/ui/ActionMenu';
import { ModerationQueue, Pager } from '@/components/admin/ModerationQueue';
import {
  adminApi,
  type AuditLog,
  type BackupFile,
  type AdminUser,
  type GlobalRole,
  type MemberRole,
  memberRoleLabel,
  type SystemConfig,
  type UserStatus,
} from '@/services/admin';
import { formatDateTime } from '@/lib/datetime';
import { useConfirm } from '@/components/ui/ConfirmDialog';

const selectClass = 'h-[42px] w-full rounded-control border border-border-strong bg-surface-muted px-3 text-body '
  + 'text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-info';
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Có lỗi xảy ra, vui lòng thử lại.');
const dateText = (value?: string | null) => formatDateTime(value, 'Chưa có');

const lockSchema = z.object({
  lockReason: z.string().trim().min(1, 'Cần nhập lý do khóa').max(255, 'Tối đa 255 ký tự'),
});
type LockValues = z.infer<typeof lockSchema>;

/** UC-AUTH-08 bước 3: khóa bắt buộc có lý do (BR-AUTH-13). */
function LockModal({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const cache = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm<LockValues>({
    resolver: zodResolver(lockSchema), defaultValues: { lockReason: '' },
  });
  const lock = useMutation({
    mutationFn: (v: LockValues) => adminApi.setStatus(user.id, { status: 'LOCKED', lockReason: v.lockReason }),
    onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['admin-users'] }); onClose(); },
  });
  return (
    <Modal open title={`Khóa tài khoản ${user.fullName}`}
      description="Người này bị đăng xuất ngay và không đăng nhập được cho đến khi được mở khóa." onClose={onClose}>
      <form className="grid gap-4" noValidate onSubmit={handleSubmit((v) => lock.mutate(v))}>
        <TextField label="Lý do khóa" maxLength={255} error={errors.lockReason?.message} {...register('lockReason')} />
        {lock.isError && <p role="alert" className="text-body text-error">{errorText(lock.error)}</p>}
        <Button type="submit" variant="danger" loading={lock.isPending}>Khóa tài khoản</Button>
      </form>
    </Modal>
  );
}

/** UC-AUTH-08, BR-AUTH-14: gán vào dòng họ với vai trò thành viên hoặc trưởng họ/trưởng chi, có hiệu lực ngay. */
function MembershipModal({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const cache = useQueryClient();
  const [familyId, setFamilyId] = useState(user.membership.familyId ?? '');
  const [role, setRole] = useState<MemberRole>(user.membership.role ?? 'MEMBER');
  const [branchId, setBranchId] = useState(user.membership.branchId ?? '');
  const validFamily = /^[0-9a-f-]{36}$/i.test(familyId.trim());
  const save = useMutation({
    mutationFn: () => adminApi.setMembership(user.id, { familyId: familyId.trim(), role, branchId: branchId || null }),
    onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['admin-users'] }); onClose(); },
  });
  return (
    <Modal open title={`Gán dòng họ cho ${user.fullName}`}
      description="Nếu người này đang thuộc dòng họ khác, bản ghi cũ chuyển sang đã rời và hồ sơ gắn tài khoản được gỡ."
      onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <TextField label="Mã dòng họ" value={familyId} placeholder="UUID dòng họ"
          error={familyId && !validFamily ? 'Mã dòng họ là UUID' : undefined} onChange={(e) => setFamilyId(e.target.value)} />
        <label className="grid gap-1.5 text-label">Vai trò trong dòng họ
          <select className={selectClass} value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
            <option value="MEMBER">Thành viên</option><option value="BRANCH_ADMIN">Trưởng họ / Trưởng chi</option>
          </select>
        </label>
        {validFamily && (
          <BranchSelect familyId={familyId.trim()} value={branchId} onChange={setBranchId}
            label={role === 'BRANCH_ADMIN' ? 'Chi quản lý' : 'Chi (không bắt buộc)'} />
        )}
        {save.isError && <p role="alert" className="text-body text-error">{errorText(save.error)}</p>}
        <Button type="submit" loading={save.isPending} disabled={!validFamily}>Lưu</Button>
      </form>
    </Modal>
  );
}

function UsersSection({ myId }: { myId?: string }) {
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<{ q?: string; status?: UserStatus; role?: GlobalRole }>({});
  const [page, setPage] = useState(0);
  const [locking, setLocking] = useState<AdminUser | null>(null);
  const [resetting, setResetting] = useState<AdminUser | null>(null);
  const [assigning, setAssigning] = useState<AdminUser | null>(null);
  const list = useQuery({
    queryKey: ['admin-users', filters, page],
    queryFn: () => adminApi.users({ ...filters, page }),
  });
  const refresh = () => cache.invalidateQueries({ queryKey: ['admin-users'] });
  const unlock = useMutation({ mutationFn: (id: string) => adminApi.setStatus(id, { status: 'ACTIVE' }), onSuccess: refresh });
  const roles = useMutation({
    mutationFn: ({ id, admin }: { id: string; admin: boolean }) =>
      adminApi.setRoles(id, admin ? ['MEMBER', 'SYSTEM_ADMIN'] : ['MEMBER']),
    onSuccess: refresh,
  });
  const actionError = unlock.error ?? roles.error;

  // Lệnh ít dùng gom vào menu ⋯ (học từ data-table-row-actions.tsx của shadcn-admin); "Khóa" vẫn mở hộp xác nhận.
  const moreActions = (u: AdminUser): ActionMenuItem[] => [
    { label: 'Cấp mã đặt lại mật khẩu', onSelect: () => setResetting(u) },
    // BR-AUTH-08: người đang thuộc hoặc đang xin vào dòng họ không được làm quản trị hệ thống.
    ...(u.roles.includes('SYSTEM_ADMIN') || u.membership.status === 'NONE' || u.membership.status === 'REJECTED'
      ? [{
          label: u.roles.includes('SYSTEM_ADMIN') ? 'Thu quyền quản trị' : 'Cấp quyền quản trị',
          onSelect: async () => {
            const admin = !u.roles.includes('SYSTEM_ADMIN');
            if (await confirm(admin
              ? { title: 'Cấp quyền quản trị hệ thống?', message: `${u.fullName} sẽ có toàn quyền quản trị hệ thống.`, confirmText: 'Cấp quyền' }
              : { title: 'Thu quyền quản trị hệ thống?', message: `${u.fullName} sẽ không còn quyền quản trị hệ thống.`, confirmText: 'Thu quyền', danger: true })) roles.mutate({ id: u.id, admin });
          },
        }]
      : []),
    u.status === 'LOCKED'
      ? { label: 'Mở khóa tài khoản', separated: true, onSelect: () => unlock.mutate(u.id) }
      : { label: 'Khóa tài khoản', separated: true, onSelect: () => setLocking(u) },
  ];

  const columns: TableColumn<AdminUser>[] = [
    {
      key: 'name', header: 'Người dùng',
      render: (u) => (
        <div className="min-w-0">
          <p className="font-semibold">{u.fullName}</p>
          <p className="break-words text-caption text-text-secondary">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role', header: 'Vai trò',
      render: (u) => u.roles.includes('SYSTEM_ADMIN') ? 'Quản trị hệ thống'
        : u.membership.status === 'APPROVED'
          ? memberRoleLabel(u.membership.role, u.membership.branchId, u.membership.branchName)
          : 'Chưa xác minh',
    },
    { key: 'family', header: 'Gia đình', render: (u) => u.membership.familyName ?? 'Chưa thuộc gia đình' },
    {
      key: 'status', header: 'Trạng thái',
      render: (u) => u.status === 'LOCKED'
        ? <span className="text-error" title={u.lockReason ?? undefined}>Đã khóa{u.lockReason ? `: ${u.lockReason}` : ''}</span>
        : 'Hoạt động',
    },
    { key: 'login', header: 'Đăng nhập gần nhất', render: (u) => dateText(u.lastLoginAt) },
    {
      key: 'actions', header: 'Thao tác',
      render: (u) => u.id === myId ? <span className="text-caption text-text-secondary">Tài khoản của bạn</span> : (
        <div className="flex items-center gap-2">
          {!u.roles.includes('SYSTEM_ADMIN') && (
            <Button fullWidth={false} variant="secondary" onClick={() => setAssigning(u)}>Gán dòng họ</Button>
          )}
          <ActionMenu label={`Thao tác khác với ${u.fullName}`} items={moreActions(u)} />
        </div>
      ),
    },
  ];

  const [confirm, confirmDialog] = useConfirm();
  return (
    <section aria-labelledby="nguoi-dung" className="space-y-4 rounded-card border border-border bg-surface p-5">
      <h2 id="nguoi-dung" className="sr-only">Quản lý người dùng</h2>
      <form className="grid gap-3 md:grid-cols-[1fr_180px_200px_auto] md:items-end" role="search"
        onSubmit={(e) => { e.preventDefault(); setPage(0); setFilters((f) => ({ ...f, q: search.trim() || undefined })); }}>
        <TextField label="Tìm theo họ tên hoặc email" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="grid gap-1.5 text-label">Trạng thái
          <select className={selectClass} value={filters.status ?? ''}
            onChange={(e) => { setPage(0); setFilters((f) => ({ ...f, status: (e.target.value || undefined) as UserStatus | undefined })); }}>
            <option value="">Tất cả</option><option value="ACTIVE">Hoạt động</option><option value="LOCKED">Đã khóa</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-label">Vai trò hệ thống
          <select className={selectClass} value={filters.role ?? ''}
            onChange={(e) => { setPage(0); setFilters((f) => ({ ...f, role: (e.target.value || undefined) as GlobalRole | undefined })); }}>
            <option value="">Tất cả</option><option value="MEMBER">Thành viên</option><option value="SYSTEM_ADMIN">Quản trị hệ thống</option>
          </select>
        </label>
        <Button type="submit" fullWidth={false} variant="secondary">Tìm</Button>
      </form>
      {list.isPending && <p className="text-body text-text-secondary">Đang tải người dùng...</p>}
      {list.isError && <p role="alert" className="text-body text-error">{errorText(list.error)}</p>}
      {actionError && <p role="alert" className="text-body text-error">{errorText(actionError)}</p>}
      {list.isSuccess && (
        <>
          <p className="text-caption text-text-secondary">{list.data.meta.total} người dùng</p>
          <Table caption="Danh sách người dùng" columns={columns} rows={list.data.items} getRowKey={(u) => u.id}
            emptyMessage={filters.q ? 'Không có người dùng phù hợp.' : 'Chưa có người dùng.'} />
          <Pager page={page} total={list.data.meta.total} onChange={setPage} />
        </>
      )}
      {locking && <LockModal user={locking} onClose={() => setLocking(null)} />}
      {resetting && <ResetCodeModal userId={resetting.id} fullName={resetting.fullName} onClose={() => setResetting(null)} />}
      {confirmDialog}
      {assigning && <MembershipModal user={assigning} onClose={() => setAssigning(null)} />}
    </section>
  );
}

/** UC-AUTH-11: sao lưu PostgreSQL + ảnh, khôi phục có xác nhận ghi đè. */
function BackupSection() {
  const cache = useQueryClient();
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<BackupFile | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [notice, setNotice] = useState('');
  const backups = useQuery({
    queryKey: ['admin-backups', page],
    queryFn: () => adminApi.backups(page),
  });
  const create = useMutation({
    mutationFn: () => adminApi.createBackup(),
    onSuccess: async (file) => {
      setNotice(`Đã tạo bản sao lưu ${file.fileName}.`);
      setPage(0);
      await cache.invalidateQueries({ queryKey: ['admin-backups'] });
    },
  });
  const restore = useMutation({
    mutationFn: ({ id, text }: { id: string; text: 'RESTORE' }) => adminApi.restore(id, text),
    onSuccess: async () => {
      setNotice('Khôi phục hoàn tất. Tất cả refresh token đã bị thu hồi; vui lòng đăng nhập lại.');
      setSelected(null);
      setConfirmText('');
      await cache.invalidateQueries({ queryKey: ['admin-backups'] });
    },
  });
  const busy = create.isPending || restore.isPending;

  const [confirm, confirmDialog] = useConfirm();
  // Máy chủ sắp tên tệp giảm dần (tên chứa thời điểm), nên dòng đầu trang 0 là bản mới nhất.
  const latest = page === 0 ? backups.data?.items[0] : undefined;
  const sizeText = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  const columns: TableColumn<BackupFile>[] = [
    { key: 'file', header: 'Tệp', render: (f) => <span className="break-all font-semibold">{f.fileName}</span> },
    { key: 'size', header: 'Dung lượng', render: (f) => sizeText(f.fileSizeBytes), className: 'whitespace-nowrap' },
    { key: 'time', header: 'Thời điểm', render: (f) => dateText(f.createdAt), className: 'whitespace-nowrap' },
    {
      key: 'actions', header: '', className: 'w-12 text-right',
      render: (f) => (
        <ActionMenu label={`Thao tác với ${f.fileName}`} items={[{
          label: 'Khôi phục từ bản này',
          onSelect: () => { if (!busy) { setSelected(f); setConfirmText(''); setNotice(''); } },
        }]} />
      ),
    },
  ];
  return (
    <section id="sao-luu-khoi-phuc" aria-labelledby="backup-title" className="scroll-mt-4 space-y-6">
      <div className="space-y-4 rounded-card border border-border bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="backup-title" className="text-section-title">Sao lưu</h2>
            <p className="mt-1 text-body text-text-secondary">
              {backups.isSuccess && backups.data.meta.total > 0
                ? `Gần nhất: ${dateText(latest?.createdAt ?? null)} · ${backups.data.meta.total} bản · gồm cơ sở dữ liệu (cả dữ liệu vector) và ảnh/tệp đã tải lên`
                : 'Bản sao lưu gồm PostgreSQL (cả dữ liệu vector) và ảnh/tệp đã tải lên.'}
            </p>
          </div>
          <Button fullWidth={false} disabled={busy} loading={create.isPending} onClick={() => {
            setNotice(''); create.mutate();
          }}>Tạo bản sao lưu</Button>
        </div>
        {create.isError && <p role="alert" className="text-body text-error">{errorText(create.error)}</p>}
        {notice && <p role="status" className="rounded-control bg-success-soft p-3 text-body text-success">{notice}</p>}
        {backups.isPending && <p className="text-body text-text-secondary">Đang tải danh sách...</p>}
        {backups.isError && <p role="alert" className="text-body text-error">{errorText(backups.error)}</p>}
        {backups.isSuccess && (
          <Table caption="Danh sách bản sao lưu" columns={columns} rows={backups.data.items}
            getRowKey={(f) => f.id} emptyMessage="Chưa có bản sao lưu." />
        )}
        {backups.isSuccess && <Pager page={page} total={backups.data.meta.total} onChange={setPage} />}
      </div>
      {/* Đợt 7: khu nguy hiểm tách riêng, viền đỏ (mẫu Danger zone của shadcn-admin). Luồng RESTORE giữ nguyên. */}
      <div className="rounded-card border-2 border-error bg-error-soft/40 p-5">
        <h2 className="text-section-title text-error">Khôi phục dữ liệu</h2>
        <p className="mt-1 text-body text-text-primary">
          Ghi đè toàn bộ dữ liệu và tệp hiện tại bằng một bản sao lưu, mọi người phải đăng nhập lại. Không hoàn tác được.
        </p>
        <p className="mt-2 text-body text-text-secondary">
          Chọn &quot;Khôi phục từ bản này&quot; trong menu ⋯ của một dòng ở bảng trên, rồi gõ RESTORE và xác nhận lần hai.
        </p>
      </div>
      {selected && (
        <Modal open title={`Khôi phục ${selected.fileName}`} onClose={() => { if (!busy) setSelected(null); }}
          description="CẢNH BÁO: Dữ liệu cơ sở dữ liệu và toàn bộ ảnh/tệp tải lên hiện tại sẽ bị ghi đè bằng bản sao lưu đã chọn.">
          <form className="grid gap-4" onSubmit={async (e) => {
            e.preventDefault();
            if (confirmText === 'RESTORE' && !busy && await confirm({ title: 'Ghi đè dữ liệu hiện tại?', message: 'Toàn bộ dữ liệu và tệp hiện tại sẽ bị thay bằng bản sao lưu. Không thể hoàn tác.', confirmText: 'Ghi đè', danger: true })) {
              setNotice(''); restore.mutate({ id: selected.id, text: confirmText });
            }
          }}>
            <label className="grid gap-1.5 text-label">Nhập chính xác RESTORE để xác nhận
              <input className={selectClass} autoComplete="off" value={confirmText} disabled={busy}
                onChange={(e) => setConfirmText(e.target.value)} placeholder="RESTORE" />
            </label>
            {restore.isError && <p role="alert" className="text-body text-error">{errorText(restore.error)}</p>}
            <div className="flex flex-wrap gap-2">
              <Button fullWidth={false} variant="secondary" disabled={busy} onClick={() => setSelected(null)}>Hủy</Button>
              <Button type="submit" fullWidth={false} variant="danger" loading={restore.isPending}
                disabled={confirmText !== 'RESTORE' || busy}>Ghi đè và khôi phục</Button>
            </div>
          </form>
          {confirmDialog}
        </Modal>
      )}
    </section>
  );
}

/** Tên dễ đọc cho các mã hành động hay gặp (auth.md mục 6.4); mã khác hiện nguyên. */
const ACTION_LABEL: Record<string, string> = {
  LOGIN_SUCCESS: 'Đăng nhập', LOGIN_FAILED: 'Đăng nhập sai', LOGIN_BLOCKED: 'Đăng nhập bị chặn', LOGOUT: 'Đăng xuất',
  USER_REGISTERED: 'Đăng ký tài khoản', PASSWORD_CHANGED: 'Đổi mật khẩu', PROFILE_UPDATED: 'Sửa hồ sơ tài khoản',
  JOIN_REQUESTED: 'Xin vào gia đình', JOIN_CANCELLED: 'Hủy xin vào', JOIN_APPROVED: 'Duyệt thành viên',
  JOIN_REJECTED: 'Từ chối thành viên', USER_LOCKED: 'Khóa tài khoản', USER_UNLOCKED: 'Mở khóa tài khoản',
  ROLE_CHANGED: 'Đổi vai trò', MEMBERSHIP_CHANGED: 'Đổi tư cách thành viên', CONTENT_DELETED: 'Gỡ nội dung',
  CONTENT_CREATED: 'Đăng nội dung', CONTENT_UPDATED: 'Sửa nội dung',
  CONTENT_HIDDEN: 'Ẩn nội dung', REPORT_DISMISSED: 'Bỏ qua báo cáo', CONTENT_RESTORED: 'Khôi phục nội dung',
  BACKUP_CREATED: 'Tạo sao lưu', RESTORE_COMPLETED: 'Khôi phục dữ liệu', AI_QUERY: 'Hỏi trợ lý AI',
  CONFIG_CHANGED: 'Đổi cấu hình hệ thống',
  FAMILY_CREATED: 'Tạo gia đình', FAMILY_UPDATED: 'Sửa gia đình', FAMILY_DELETED: 'Xóa gia đình',
  BRANCH_CREATED: 'Tạo chi', BRANCH_UPDATED: 'Sửa chi', BRANCH_DELETED: 'Xóa chi',
  PERSON_CREATED: 'Thêm người', PERSON_UPDATED: 'Sửa người', PERSON_DELETED: 'Xóa người',
  PARENT_CHILD_CREATED: 'Thêm quan hệ cha/mẹ - con', PARENT_CHILD_DELETED: 'Xóa quan hệ cha/mẹ - con',
  MARRIAGE_CREATED: 'Thêm hôn nhân', MARRIAGE_UPDATED: 'Sửa hôn nhân', MARRIAGE_DELETED: 'Xóa hôn nhân',
  MEMBERS_CSV_EXPORTED: 'Xuất CSV thành viên', OUTSTANDING_MEMBER_CREATED: 'Thêm người tiêu biểu',
  OUTSTANDING_MEMBER_UPDATED: 'Sửa người tiêu biểu', OUTSTANDING_MEMBER_DELETED: 'Xóa người tiêu biểu',
  PASSWORD_RESET_CODE_ISSUED: 'Cấp mã đặt lại mật khẩu', PASSWORD_RESET: 'Đặt lại mật khẩu bằng mã',
  STATISTICAL_REPORT_PDF_EXPORTED: 'Xuất báo cáo PDF', DEATH_REPORTED: 'Báo tin mất',
  DEATH_REPORT_CONFIRMED: 'Xác nhận tin mất', PROFESSION_PROFILE_CREATED: 'Thêm hồ sơ nghề nghiệp',
  PROFESSION_PROFILE_UPDATED: 'Sửa hồ sơ nghề nghiệp', EDUCATION_PROFILE_CREATED: 'Thêm hồ sơ học vấn',
  EDUCATION_PROFILE_UPDATED: 'Sửa hồ sơ học vấn',
};
const ROLE_LABEL: Record<string, string> = { MEMBER: 'Thành viên', BRANCH_ADMIN: 'Trưởng họ/chi', SYSTEM_ADMIN: 'Quản trị' };
const shortId = (id?: string | null) => (id ? id.slice(0, 8) : '');
/** Ngày từ ô date (giờ máy người xem) thành ISO-8601 kèm múi giờ, đầu hoặc cuối ngày. */
const dayBound = (day: string, end: boolean) =>
  (day ? new Date(`${day}T${end ? '23:59:59.999' : '00:00:00'}`).toISOString() : undefined);
const detailValue = (v: unknown) => (typeof v === 'object' ? JSON.stringify(v) : String(v));

/** Mỗi trường một dòng, hiện 2 dòng đầu; "+ N trường" mở phần còn lại. */
function AuditDetail({ detail }: { detail: AuditLog['detail'] }) {
  const entries = Object.entries(detail ?? {});
  if (!entries.length) return <span>—</span>;
  const row = ([k, v]: [string, unknown]) => (
    <div key={k} className="flex gap-2 text-caption">
      <span className="shrink-0 text-text-secondary">{k}</span>
      <span className="min-w-0 break-words">{detailValue(v)}</span>
    </div>
  );
  return (
    <div>
      {entries.slice(0, 2).map(row)}
      {entries.length > 2 && (
        <details>
          <summary className="min-h-9 cursor-pointer text-caption text-info">+ {entries.length - 2} trường</summary>
          {entries.slice(2).map(row)}
        </details>
      )}
    </div>
  );
}

/** UC-AUTH-10: nhật ký kiểm toán, chỉ đọc, mới nhất trước, lọc theo ngày, hành động, người thực hiện. */
function AuditSection() {
  const [action, setAction] = useState('');
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [actor, setActor] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  // Theo dõi hoạt động một gia đình: lấy gia đình đang chọn trên header (chỉ hành động, không có nội dung riêng tư).
  const viewingFamily = useAdminFamily();
  const [onlyFamily, setOnlyFamily] = useState(true);
  const badRange = Boolean(fromDay && toDay && fromDay > toDay);
  const params = {
    action: action || undefined, from: dayBound(fromDay, false), to: dayBound(toDay, true),
    actorUserId: actor ?? undefined, familyId: (onlyFamily && viewingFamily) || undefined, page,
  };
  const list = useQuery({
    queryKey: ['admin-audit-logs', params],
    queryFn: () => adminApi.auditLogs(params),
    enabled: !badRange,
  });
  const filter = (apply: () => void) => { setPage(0); apply(); };

  const columns: TableColumn<AuditLog>[] = [
    { key: 'time', header: 'Thời điểm', render: (r) => <span className="whitespace-nowrap">{dateText(r.createdAt)}</span> },
    {
      key: 'action', header: 'Hành động',
      render: (r) => (
        <div>
          <p className="font-semibold">{ACTION_LABEL[r.action] ?? r.action}</p>
          {ACTION_LABEL[r.action] && <p className="text-caption text-text-secondary">{r.action}</p>}
        </div>
      ),
    },
    {
      key: 'actor', header: 'Người thực hiện',
      render: (r) => !r.actorUserId ? <span className="text-text-secondary">Chưa xác định</span> : (
        <div className="space-y-1">
          <p>{ROLE_LABEL[r.actorRole ?? ''] ?? 'Không rõ vai trò'} · <span title={r.actorUserId}>{shortId(r.actorUserId)}</span></p>
          {actor !== r.actorUserId && (
            <button type="button" className="text-caption text-info underline"
              onClick={() => filter(() => setActor(r.actorUserId))}>Chỉ xem người này</button>
          )}
        </div>
      ),
    },
    {
      key: 'target', header: 'Đối tượng',
      render: (r) => r.targetType
        ? <span title={r.targetId ?? undefined}>{r.targetType}{r.targetId ? ` · ${shortId(r.targetId)}` : ''}</span>
        : '—',
    },
    { key: 'ip', header: 'IP', render: (r) => r.ipAddress ?? '—' },
    { key: 'detail', header: 'Chi tiết', render: (r) => <AuditDetail detail={r.detail} /> },
  ];

  return (
    <section id="nhat-ky" aria-labelledby="nhat-ky-title"
      className="scroll-mt-4 space-y-4 rounded-card border border-border bg-surface p-5">
      <h2 id="nhat-ky-title" className="sr-only">Nhật ký kiểm toán</h2>
      <p className="text-body text-text-secondary">
        Các thao tác nhạy cảm: ai làm, làm gì, lúc nào, từ IP nào. Chỉ xem, không sửa hay xóa được.
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="grid gap-1.5 text-label">Hành động
          <select className={selectClass} value={action} onChange={(e) => filter(() => setAction(e.target.value))}>
            <option value="">Tất cả</option>
            {Object.entries(ACTION_LABEL).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-label">Từ ngày
          <input type="date" className={selectClass} value={fromDay} max={toDay || undefined}
            onChange={(e) => filter(() => setFromDay(e.target.value))} />
        </label>
        <label className="grid gap-1.5 text-label">Đến ngày
          <input type="date" className={selectClass} value={toDay} min={fromDay || undefined}
            onChange={(e) => filter(() => setToDay(e.target.value))} />
        </label>
      </div>
      {viewingFamily && (
        <label className="flex min-h-11 items-center gap-2 text-body">
          <input type="checkbox" className="h-5 w-5" checked={onlyFamily}
            onChange={(e) => filter(() => setOnlyFamily(e.target.checked))} />
          Chỉ hoạt động của gia đình đang xem (chọn ở đầu trang)
        </label>
      )}
      {actor && (
        <div className="flex flex-wrap items-center gap-2 text-body">
          <span>Đang lọc theo người thực hiện <span className="font-semibold" title={actor}>{shortId(actor)}</span></span>
          <Button fullWidth={false} variant="secondary" onClick={() => filter(() => setActor(null))}>Bỏ lọc người</Button>
        </div>
      )}
      {badRange && <p role="alert" className="text-body text-error">“Từ ngày” phải trước hoặc bằng “Đến ngày”.</p>}
      {!badRange && list.isPending && <p className="text-body text-text-secondary">Đang tải nhật ký...</p>}
      {!badRange && list.isError && <p role="alert" className="text-body text-error">{errorText(list.error)}</p>}
      {!badRange && list.isSuccess && (
        <>
          <p className="text-caption text-text-secondary">{list.data.meta.total} bản ghi</p>
          <Table caption="Nhật ký kiểm toán" columns={columns} rows={list.data.items} getRowKey={(r) => r.id}
            emptyMessage="Không có bản ghi phù hợp." />
          <Pager page={page} total={list.data.meta.total} onChange={setPage} />
        </>
      )}
    </section>
  );
}

/** Ô chọn cho khóa có tập giá trị cố định (auth.md mục 5.3); khóa khác dùng ô nhập. */
const CONFIG_CHOICES: Record<string, { value: string; label: string }[]> = {
  'membership.approval_mode': [
    { value: 'MANUAL', label: 'Thủ công (trưởng họ, trưởng chi duyệt)' },
    { value: 'AUTO', label: 'Tự động duyệt ngay' },
  ],
};

const configSchema = z.object({ value: z.string().trim().min(1, 'Không được để trống').max(500, 'Tối đa 500 ký tự') });
type ConfigValues = z.infer<typeof configSchema>;

/** Công tắc Bật/Tắt viết bằng Tailwind (button role=switch), không thêm thư viện. */
function Switch({ id, checked, disabled, onChange, label }: {
  id: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void; label: string;
}) {
  return (
    <button id={id} type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info disabled:cursor-not-allowed disabled:opacity-60',
        checked ? 'bg-success' : 'bg-border-strong',
      ].join(' ')}>
      <span aria-hidden className={['inline-block size-6 rounded-full bg-surface shadow-card transition-transform',
        checked ? 'translate-x-5' : 'translate-x-0'].join(' ')} />
    </button>
  );
}

/**
 * Một tham số (Đợt 7, học từ shadcn-admin notifications-form): chữ bên trái, điều khiển bên phải.
 * BOOLEAN: công tắc lưu ngay khi bấm (anh/chị đã chọn ngày 10/12/2026), vẫn ghi nhật ký kiểm toán ở backend.
 * Khác: nút Lưu chỉ hiện khi đã sửa; "Khôi phục mặc định" chỉ hiện khi giá trị khác mặc định.
 * Khoảng hợp lệ do backend kiểm tra (400 VALID_001).
 */
function ConfigRow({ config }: { config: SystemConfig }) {
  const cache = useQueryClient();
  const [saved, setSaved] = useState('');
  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<ConfigValues>({
    resolver: zodResolver(configSchema), values: { value: config.value },
  });
  const save = useMutation({
    mutationFn: (value: string) => adminApi.updateConfig(config.key, value),
    onSuccess: async (updated) => {
      reset({ value: updated.value });
      setSaved('Đã lưu, có hiệu lực trong vòng 1 phút.');
      await cache.invalidateQueries({ queryKey: ['admin-configs'] });
    },
  });
  const draft = watch('value');
  const isBoolean = config.valueType === 'BOOLEAN';
  const choices = CONFIG_CHOICES[config.key];
  const fieldId = `config-${config.key}`;
  const changed = config.value !== config.defaultValue;
  const dirty = draft.trim() !== config.value;
  const defaultLabel = isBoolean
    ? (config.defaultValue === 'true' ? 'Bật' : 'Tắt')
    : (choices?.find((c) => c.value === config.defaultValue)?.label ?? config.defaultValue);
  const commit = (value: string) => { setSaved(''); save.mutate(value); };

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <form className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" noValidate
        onSubmit={handleSubmit((v) => commit(v.value))}>
        <div className="min-w-0 flex-1 text-body">
          <div className="flex flex-wrap items-center gap-2">
            {/* Ô nhập chữ đã có nhãn riêng của TextField: mô tả chỉ là nhãn khi đi với ô chọn/công tắc, tránh hai nhãn một ô. */}
            {isBoolean || choices
              ? <label htmlFor={fieldId} className="font-semibold">{config.description}</label>
              : <p className="font-semibold">{config.description}</p>}
            {changed && (
              <span className="rounded-full bg-warning-soft px-2 py-0.5 text-caption font-semibold text-warning">Đã đổi</span>
            )}
          </div>
          <p className="mt-0.5 break-words text-caption text-text-secondary">
            {config.key} · Mặc định: {defaultLabel} · Cập nhật: {dateText(config.updatedAt)}
            {changed && (
              <>
                {' · '}
                <button type="button" className="text-info underline disabled:opacity-60" disabled={save.isPending}
                  onClick={() => commit(config.defaultValue)}>Khôi phục mặc định</button>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-start gap-2 md:justify-end">
          {isBoolean ? (
            <Switch id={fieldId} label={config.description} checked={config.value === 'true'}
              disabled={save.isPending} onChange={(next) => commit(String(next))} />
          ) : (
            <>
              <div className="w-full md:w-[260px]">
                {choices ? (
                  <select id={fieldId} className={selectClass} disabled={save.isPending} {...register('value')}>
                    {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                ) : (
                  <TextField id={fieldId} label="Giá trị" inputMode={config.valueType === 'INTEGER' ? 'numeric' : undefined}
                    maxLength={500} disabled={save.isPending} error={errors.value?.message} {...register('value')} />
                )}
              </div>
              {dirty && (
                <Button type="submit" fullWidth={false} loading={save.isPending}
                  className={choices ? '' : 'mt-[26px]'}>Lưu</Button>
              )}
            </>
          )}
        </div>
      </form>
      {save.isError && <p role="alert" className="mt-2 text-body text-error">{errorText(save.error)}</p>}
      {saved && <p role="status" className="mt-2 text-body text-success">{saved}</p>}
    </li>
  );
}

/** UC-AUTH-12 (SCRUM-94): tham số hệ thống nhóm theo mục, mỗi nhóm một thẻ. Khóa bí mật chỉ ở biến môi trường, không hiện ở đây. */
function ConfigSection() {
  const configs = useQuery({ queryKey: ['admin-configs'], queryFn: () => adminApi.configs() });
  const groups = new Map<string, SystemConfig[]>();
  configs.data?.items.forEach((c) => groups.set(c.group, [...(groups.get(c.group) ?? []), c]));
  return (
    <section id="cau-hinh" aria-labelledby="cau-hinh-title" className="scroll-mt-4 space-y-4">
      <h2 id="cau-hinh-title" className="sr-only">Cấu hình hệ thống</h2>
      <p className="text-body text-text-secondary">
        Thay đổi áp dụng trong vòng 1 phút, không cần khởi động lại. Công tắc Bật/Tắt lưu ngay khi bấm. Mọi thay đổi được ghi vào nhật ký kiểm toán.
      </p>
      {configs.isPending && <p className="text-body text-text-secondary">Đang tải cấu hình...</p>}
      {configs.isError && <p role="alert" className="text-body text-error">{errorText(configs.error)}</p>}
      {configs.isSuccess && configs.data.items.length === 0 && (
        <p className="text-body text-text-secondary">Chưa có tham số cấu hình.</p>
      )}
      {[...groups.entries()].map(([group, items]) => (
        <div key={group} className="rounded-card border border-border bg-surface p-5 shadow-card">
          <h3 className="border-b border-border pb-3 text-section-title">{group}</h3>
          <ul className="mt-4 divide-y divide-border">
            {items.map((c) => <ConfigRow key={c.key} config={c} />)}
          </ul>
        </div>
      ))}
    </section>
  );
}

export const ADMIN_SECTIONS = {
  'nguoi-dung': { title: 'Quản lý người dùng', note: 'Tìm, lọc tài khoản; gán gia đình, vai trò; khóa và mở khóa.' },
  'kiem-duyet': { title: 'Kiểm duyệt nội dung', note: 'Xử lý báo cáo vi phạm bài đăng, bình luận.' },
  'nhat-ky': { title: 'Nhật ký kiểm toán', note: 'Ai làm gì, lúc nào trên toàn hệ thống (không hiện nội dung riêng tư).' },
  'sao-luu': { title: 'Sao lưu và khôi phục', note: 'Tạo bản sao lưu cơ sở dữ liệu và khôi phục khi cần.' },
  'cau-hinh': { title: 'Cấu hình hệ thống', note: 'Tham số vận hành, áp dụng trong vòng 1 phút.' },
} as const;
export type AdminSectionKey = keyof typeof ADMIN_SECTIONS;

/** Trang /admin/{mục} (SCRUM-50, SCRUM-117): mỗi chức năng một trang; chỉ SYSTEM_ADMIN, backend vẫn kiểm quyền (PERM_001). */
export default function AdminConsole({ section }: { section: AdminSectionKey }) {
  const access = useHeritageAccess();
  const loading = access.profile.isLoading || access.membership.isLoading;
  const error = (access.profile.error as Error | null)?.message;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-page-title">{ADMIN_SECTIONS[section].title}</h1>
        <p className="mt-1 text-body text-text-secondary">{ADMIN_SECTIONS[section].note}</p>
      </header>
      <AccessState loading={loading} error={error} />
      {access.profile.isSuccess && !access.isSystemAdmin && (
        <p role="alert" className="rounded-card border border-error bg-error-soft p-4 text-body text-error">
          Trang này chỉ dành cho quản trị hệ thống.
        </p>
      )}
      {access.isSystemAdmin && (
        <>
          {section === 'nguoi-dung' && <UsersSection myId={access.profile.data?.id} />}
          {section === 'kiem-duyet' && (
            <ModerationQueue queryKey="admin-reports" list={adminApi.reports} review={adminApi.review} showFamily />
          )}
          {section === 'sao-luu' && <BackupSection />}
          {section === 'cau-hinh' && <ConfigSection />}
          {section === 'nhat-ky' && <AuditSection />}
        </>
      )}
    </div>
  );
}
