'use client';

import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dashboardApi, getManagedBranches } from '@/services/dashboard';
import { getMyMembership, getMyProfile } from '@/services/auth';
import { useAdminFamily } from '@/components/admin/AdminFamilyPicker';

export function useHeritageAccess() {
  const membership = useQuery({ queryKey: ['my-membership'], queryFn: getMyMembership });
  const profile = useQuery({ queryKey: ['my-profile'], queryFn: getMyProfile });
  const isSystemAdmin = profile.data?.roles.includes('SYSTEM_ADMIN') ?? false;
  const adminFamily = useAdminFamily();
  // Quản trị hệ thống không thuộc gia đình nào: dùng gia đình chọn trên header.
  const familyId = membership.data?.familyId ?? (isSystemAdmin ? adminFamily : null);
  const isAdmin = isSystemAdmin || membership.data?.role === 'BRANCH_ADMIN';

  return {
    membership,
    profile,
    familyId,
    isSystemAdmin,
    isAdmin,
    isReady: membership.isSuccess && profile.isSuccess,
  };
}

export function AccessState({ loading, error }: { loading: boolean; error?: string }) {
  if (loading) return <p className="text-body text-text-secondary">Đang tải thông tin thành viên...</p>;
  if (error) {
    return (
      <p role="alert" className="rounded-card border border-error bg-error-soft p-4 text-body text-error">
        {error}
      </p>
    );
  }
  return null;
}

/**
 * Người xem có quản lý được mục thuộc chi này không, giống kiểm tra phạm vi của backend
 * (EventAccess.requireManage, platform.requireCanModerate): quản trị và trưởng họ được mọi mục;
 * trưởng chi chỉ mục của chi mình và chi con, không được mục chung cả họ (branchId null).
 * Dùng để ẩn nút thay vì để người dùng bấm rồi nhận 403.
 */
export function useBranchScope() {
  const access = useHeritageAccess();
  const m = access.membership.data;
  const branchAdmin = m?.status === 'APPROVED' && m.role === 'BRANCH_ADMIN';
  const myBranch = branchAdmin ? (m?.branchId ?? null) : null;
  const branches = useQuery({
    queryKey: ['dashboard-branches', m?.familyId],
    queryFn: () => dashboardApi.branches(m?.familyId ?? ''),
    enabled: Boolean(myBranch && m?.familyId),
  });
  const managed = useMemo(
    () => new Set([myBranch, ...(myBranch ? getManagedBranches(branches.data ?? [], myBranch).map((b) => b.id) : [])]),
    [branches.data, myBranch],
  );
  return useCallback(
    (branchId?: string | null) =>
      access.isSystemAdmin || (branchAdmin && (!myBranch || (Boolean(branchId) && managed.has(branchId ?? null)))),
    [access.isSystemAdmin, branchAdmin, myBranch, managed],
  );
}
