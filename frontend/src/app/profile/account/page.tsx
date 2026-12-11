'use client';

import { AccountSettingsShell, ProfileForm } from '@/components/auth/AccountForms';

/** Thông tin tài khoản đăng nhập (UC-AUTH-05), mở từ nút "Tài khoản đăng nhập" trên trang cá nhân (SCRUM-119). */
export default function AccountPage() {
  return (
    <AccountSettingsShell>
      <ProfileForm />
    </AccountSettingsShell>
  );
}
