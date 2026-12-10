'use client';

import { AccessState, useHeritageAccess } from '@/components/heritage/HeritageAccess';
import { HeritageHeader, HeritagePage } from '@/components/heritage/HeritageHeader';
import { DocumentForm } from '@/components/heritage/DocumentForm';

export default function NewHeritageDocumentPage() {
  const access = useHeritageAccess();
  const error = (access.membership.error as Error | undefined)?.message;
  return (
    <HeritagePage>
      <HeritageHeader title="Thêm tài liệu lịch sử" />
      <div className="mt-6">
        <AccessState loading={access.membership.isLoading || access.profile.isLoading} error={error} />
        {access.isReady && access.isAdmin ? (
          <>
            <DocumentForm />
          </>
        ) : access.isReady ? (
          <p role="alert" className="mt-5 text-body text-error">Chỉ trưởng họ, trưởng chi và quản trị hệ thống mới thêm được tài liệu.</p>
        ) : null}
      </div>
    </HeritagePage>
  );
}
