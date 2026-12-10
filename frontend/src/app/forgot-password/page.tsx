'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { applyServerError, type FormAlert } from '@/components/auth/form-errors';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { Toast } from '@/components/ui/Toast';
import { resetPassword } from '@/services/auth';

// UC-AUTH-15 (SCRUM-139): không có email, nên mã do trưởng họ hoặc quản trị cấp.
const schema = z.object({
  email: z.string().trim().min(1, 'Email không được để trống').email('Email không đúng định dạng'),
  code: z.string().trim().min(1, 'Mã không được để trống').max(20, 'Mã tối đa 20 ký tự'),
  newPassword: z.string().min(8, 'Mật khẩu mới từ 8 đến 72 ký tự').max(72, 'Mật khẩu mới từ 8 đến 72 ký tự'),
  confirm: z.string(),
}).refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Mật khẩu nhập lại không khớp' });
type FormValues = z.infer<typeof schema>;
const FIELDS = ['email', 'code', 'newPassword'] as const;

// Đợt 7: ba bước đánh số (học từ shadcn-admin forgot-password). Mã 8 ký tự, hết hạn 30 phút,
// đặt lại xong mọi phiên bị thu hồi (PasswordResetService: CODE_LENGTH, TTL, revokeAllForUser).
const STEPS = [
  'Gọi hoặc nhắn trưởng họ (hoặc quản trị) xin mã đặt lại.',
  'Nhập email và mã 8 ký tự nhận được (hết hạn sau 30 phút).',
  'Đặt mật khẩu mới, mọi thiết bị sẽ phải đăng nhập lại.',
];

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [alert, setAlert] = useState<FormAlert | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', code: '', newPassword: '', confirm: '' },
  });

  const onSubmit = async ({ email, code, newPassword }: FormValues) => {
    setAlert(null);
    try {
      await resetPassword({ email, code, newPassword });
      router.replace('/login?reason=password-reset');
    } catch (error) {
      setAlert(applyServerError(error, FIELDS, setError));
    }
  };

  return (
    <AuthLayout
      title="Quên mật khẩu"
      description="Hệ thống không gửi email. Làm theo 3 bước dưới đây; mã chỉ dùng được một lần."
      switchPrompt="Nhớ mật khẩu rồi?"
      switchHref="/login"
      switchLabel="Đăng nhập"
    >
      <ol className="flex w-full flex-col gap-2">
        {STEPS.map((step, i) => (
          <li key={step} className="flex items-start gap-3 text-body text-text-primary">
            <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-caption font-semibold text-primary">
              {i + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      {alert && <Toast variant="error" title={alert.title} message={alert.message} onClose={() => setAlert(null)} />}
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex w-full flex-col gap-4">
        <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        {/* Máy chủ tự đổi mã sang chữ hoa; ô chỉ hiển thị chữ hoa, đơn cách, giãn chữ cho dễ đọc lại. */}
        <TextField label="Mã đặt lại (8 ký tự)" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
          placeholder="K7Q2MX4P" className="font-mono uppercase tracking-[0.3em]"
          error={errors.code?.message} {...register('code')} />
        <TextField label="Mật khẩu mới" type="password" autoComplete="new-password" hint="8 đến 72 ký tự" error={errors.newPassword?.message}
          {...register('newPassword')} />
        <TextField label="Nhập lại mật khẩu mới" type="password" autoComplete="new-password" error={errors.confirm?.message}
          {...register('confirm')} />
        <Button type="submit" disabled={isSubmitting}>Đặt lại mật khẩu</Button>
      </form>
    </AuthLayout>
  );
}
