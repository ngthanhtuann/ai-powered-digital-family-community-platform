'use client';

import { ModerationQueue } from '@/components/admin/ModerationQueue';
import { AccessState, useHeritageAccess } from '@/components/heritage/HeritageAccess';
import { moderationApi } from '@/services/community/posts';

/** UC-AUTH-09 luồng 2c, 2d: trưởng họ xử lý báo cáo cả dòng họ, trưởng chi báo cáo của chi mình và chi con. */
export default function FamilyModerationPage() {
  const access = useHeritageAccess();
  const membership = access.membership.data;
  const canModerate = !access.isSystemAdmin && membership?.status === 'APPROVED' && membership.role === 'BRANCH_ADMIN';

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-page-title">Kiểm duyệt nội dung</h1>
        <p className="mt-1 text-body text-text-secondary">
          Xem báo cáo vi phạm của nội dung bạn quản lý: ẩn nội dung, bỏ qua báo cáo hoặc khôi phục nội dung đã ẩn nhầm.
          Nội dung do quản trị hệ thống ẩn chỉ quản trị hệ thống khôi phục được.
        </p>
      </header>
      <AccessState loading={access.profile.isLoading || access.membership.isLoading}
        error={(access.membership.error as Error | null)?.message} />
      {access.isReady && !canModerate && (
        <p role="alert" className="rounded-card border border-error bg-error-soft p-4 text-body text-error">
          {access.isSystemAdmin
            ? 'Quản trị hệ thống kiểm duyệt ở trang Quản trị hệ thống, mục Kiểm duyệt nội dung.'
            : 'Chỉ trưởng họ và trưởng chi mới xử lý được báo cáo vi phạm.'}
        </p>
      )}
      {access.isReady && canModerate && (
        <ModerationQueue queryKey="family-reports" list={moderationApi.reports} review={moderationApi.review}
          showFamily={false} />
      )}
    </div>
  );
}
