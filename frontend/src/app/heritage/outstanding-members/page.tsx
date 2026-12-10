'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AccessState, useHeritageAccess } from '@/components/heritage/HeritageAccess';
import { HeritageHeader, HeritagePage } from '@/components/heritage/HeritageHeader';
import { PersonPicker } from '@/components/genealogy/PersonPicker';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { TextField } from '@/components/ui/TextField';
import { ApiError } from '@/lib/api';
import { heritageApi, type OutstandingMember } from '@/services/heritage';
import { AdminFamilyPicker, useAdminFamily } from '@/components/admin/AdminFamilyPicker';
import { useConfirm } from '@/components/ui/ConfirmDialog';

const PAGE_SIZE = 20;

/** Đợt 7: thẻ người (học từ shadcnblocks team1), thêm/sửa trong hộp thoại, thao tác gom vào menu ⋯. */
export default function OutstandingMembersPage() {
  const access = useHeritageAccess();
  const queryClient = useQueryClient();
  const adminFamily = useAdminFamily() ?? ''; // gia đình chung chọn ở header (SCRUM-118)
  const [page, setPage] = useState(0);
  // null: hộp thoại đóng; 'new': thêm; còn lại: sửa người đó.
  const [dialog, setDialog] = useState<'new' | OutstandingMember | null>(null);
  const [personId, setPersonId] = useState('');
  const [achievement, setAchievement] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const familyId = access.isSystemAdmin ? adminFamily.trim() : undefined;
  const pickerFamilyId = familyId ?? access.familyId ?? '';
  const listKey = ['outstanding-members', familyId, page] as const;
  const editing = dialog !== null && dialog !== 'new' ? dialog : null;

  const members = useQuery({
    queryKey: listKey,
    queryFn: () =>
      heritageApi.outstandingMembers({
        ...(familyId ? { familyId } : {}),
        page,
        size: PAGE_SIZE,
        sort: 'displayOrder,asc',
      }),
    enabled: access.isReady && (!access.isSystemAdmin || Boolean(familyId)),
  });
  const invalidateList = () => queryClient.invalidateQueries({ queryKey: ['outstanding-members'] });
  const create = useMutation({
    mutationFn: () =>
      heritageApi.createOutstandingMember(
        { personId, achievement: achievement.trim(), displayOrder: Number(displayOrder) },
        familyId,
      ),
    onSuccess: () => {
      setDialog(null);
      void invalidateList();
    },
  });
  const update = useMutation({
    mutationFn: () =>
      heritageApi.updateOutstandingMember(editing!.id, {
        achievement: achievement.trim(),
        displayOrder: Number(displayOrder),
      }),
    onSuccess: () => {
      setDialog(null);
      void invalidateList();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => heritageApi.deleteOutstandingMember(id),
    onSuccess: invalidateList,
  });

  const accessError =
    (access.membership.error as Error | undefined)?.message ??
    (access.profile.error as Error | undefined)?.message;
  const listError =
    (members.error as ApiError | undefined)?.message ?? (remove.error as ApiError | undefined)?.message;
  const formError = ((editing ? update.error : create.error) as ApiError | undefined)?.message;
  const existingPersonIds = useMemo(
    () => new Set((members.data?.items ?? []).map((member) => member.personId)),
    [members.data?.items],
  );
  const totalPages = Math.max(1, Math.ceil((members.data?.meta.total ?? 0) / PAGE_SIZE));
  const ready = access.isReady && (!access.isSystemAdmin || Boolean(familyId));

  function openCreate() {
    create.reset();
    setPersonId('');
    setAchievement('');
    setDisplayOrder(String(members.data?.meta.total ?? 0));
    setDialog('new');
  }

  function openEdit(member: OutstandingMember) {
    update.reset();
    setAchievement(member.achievement);
    setDisplayOrder(String(member.displayOrder));
    setDialog(member);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editing) update.mutate();
    else create.mutate();
  }

  const [confirm, confirmDialog] = useConfirm();
  async function deleteMember(member: OutstandingMember) {
    if (await confirm({ title: 'Bỏ khỏi danh sách người tiêu biểu?', message: `${member.fullName} sẽ không còn trong danh sách người tiêu biểu. Hồ sơ trong gia phả vẫn giữ nguyên.`, confirmText: 'Bỏ khỏi danh sách', danger: true })) {
      remove.mutate(member.id);
    }
  }

  const pending = create.isPending || update.isPending;

  return (
    <HeritagePage>
      <HeritageHeader title="Người tiêu biểu">
        <Link
          className="rounded-control border border-border-strong px-4 py-2 text-label hover:bg-surface-muted"
          href="/heritage"
        >
          Về kho di sản
        </Link>
      </HeritageHeader>
      <div className="mt-6">
        <AccessState loading={access.membership.isLoading || access.profile.isLoading} error={accessError} />
      </div>
      {access.isSystemAdmin && access.isReady && (
        <div className="mt-5 max-w-xl">
          <AdminFamilyPicker />
        </div>
      )}
      {listError && (
        <p role="alert" className="mt-5 rounded-card border border-error bg-error-soft p-4 text-body text-error">
          {listError}
        </p>
      )}
      {ready && (
        <>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
            <p className="text-body text-text-secondary">Những người con làm rạng danh dòng họ.</p>
            {access.isAdmin && Boolean(members.data?.items.length) && (
              <Button fullWidth={false} onClick={openCreate}>
                ＋ Thêm người tiêu biểu
              </Button>
            )}
          </div>

          {members.isLoading ? (
            <p className="mt-6 text-body text-text-secondary">Đang tải danh sách...</p>
          ) : members.data?.items.length ? (
            <>
              <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {members.data.items.map((member) => (
                  <li key={member.id} className="flex items-start gap-4 rounded-card border border-border bg-surface p-5 shadow-card">
                    {/* API người tiêu biểu không có ảnh: dùng chữ cái đầu của tên. */}
                    <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-section-title text-secondary">
                      {member.fullName.trim().split(/\s+/).pop()?.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-section-title">{member.fullName}</h2>
                      <p className="mt-1 whitespace-pre-wrap break-words text-body">{member.achievement}</p>
                      <p className="mt-2 text-caption text-text-secondary">Thứ tự hiển thị {member.displayOrder}</p>
                    </div>
                    {access.isAdmin && (
                      <ActionMenu
                        label={`Thao tác với ${member.fullName}`}
                        items={[
                          { label: 'Sửa thành tích và thứ tự', onSelect: () => openEdit(member) },
                          { label: 'Bỏ khỏi danh sách', onSelect: () => void deleteMember(member), separated: true },
                        ]}
                      />
                    )}
                  </li>
                ))}
              </ul>
              {totalPages > 1 && (
                <div className="mt-6 flex items-center justify-between gap-4">
                  <p className="text-caption text-text-secondary">
                    Tổng {members.data.meta.total} người · Trang {page + 1}/{totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      fullWidth={false}
                      disabled={page === 0 || members.isFetching}
                      onClick={() => setPage((current) => current - 1)}
                    >
                      Trước
                    </Button>
                    <Button
                      variant="secondary"
                      fullWidth={false}
                      disabled={page + 1 >= totalPages || members.isFetching}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Sau
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            !members.isError && (
              <div className="mt-6 flex flex-col items-center gap-2 rounded-card border border-dashed border-border-strong p-8 text-center">
                <span aria-hidden className="text-[32px] leading-none">🏅</span>
                <p className="text-section-title">Chưa có người tiêu biểu</p>
                <p className="text-body text-text-secondary">Thêm người có thành tích để con cháu biết và noi theo.</p>
                {access.isAdmin && (
                  <Button fullWidth={false} className="mt-2" onClick={openCreate}>
                    ＋ Thêm người đầu tiên
                  </Button>
                )}
              </div>
            )
          )}
        </>
      )}
      <Modal
        open={dialog !== null}
        title={editing ? `Sửa: ${editing.fullName}` : 'Thêm người tiêu biểu'}
        onClose={() => setDialog(null)}
        actions={
          <>
            <Button variant="secondary" fullWidth={false} onClick={() => setDialog(null)}>
              Hủy
            </Button>
            <Button
              type="submit"
              form="outstanding-member-form"
              fullWidth={false}
              loading={pending}
              disabled={(!editing && !personId) || !achievement.trim()}
            >
              {editing ? 'Lưu' : 'Thêm'}
            </Button>
          </>
        }
      >
        <form id="outstanding-member-form" onSubmit={submit} className="grid gap-4">
          {formError && (
            <p role="alert" className="rounded-control bg-error-soft p-3 text-body text-error">
              {formError}
            </p>
          )}
          {!editing && (
            <PersonPicker
              label="Thành viên"
              familyId={pickerFamilyId}
              value={personId}
              disabledIds={existingPersonIds}
              onChange={setPersonId}
            />
          )}
          <TextField
            label="Thành tích"
            maxLength={500}
            value={achievement}
            onChange={(event) => setAchievement(event.target.value)}
            required
          />
          <TextField
            label="Thứ tự hiển thị"
            type="number"
            min={0}
            hint="Số nhỏ hiện trước."
            value={displayOrder}
            onChange={(event) => setDisplayOrder(event.target.value)}
            required
          />
        </form>
      </Modal>
      {confirmDialog}
    </HeritagePage>
  );
}
