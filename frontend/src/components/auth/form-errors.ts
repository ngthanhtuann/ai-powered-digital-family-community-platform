import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '@/lib/api';

const TITLES: Record<string, string> = {
  VALID_001: 'Thông tin chưa hợp lệ',
  RATE_001: 'Thao tác quá nhiều lần',
  SERVER_001: 'Lỗi hệ thống',
  NETWORK_ERROR: 'Mất kết nối',
};

export interface FormAlert {
  title: string;
  message: string;
}

/**
 * Đổi lỗi từ server thành lỗi dưới từng ô (theo error.details) và một thông báo chung
 * (Figma: Toast lỗi có mã lỗi ở dòng đầu, thông điệp ở dòng sau).
 */
export function applyServerError<T extends FieldValues>(
  error: unknown,
  fields: readonly Path<T>[],
  setError: UseFormSetError<T>,
): FormAlert {
  if (!(error instanceof ApiError)) {
    return { title: 'Lỗi hệ thống', message: 'Vui lòng thử lại sau (mã SERVER_001)' };
  }
  for (const detail of error.details) {
    if ((fields as readonly string[]).includes(detail.field)) {
      setError(detail.field as Path<T>, { type: 'server', message: detail.message });
    }
  }
  const fieldErrors = error.details.some((d) => (fields as readonly string[]).includes(d.field));
  const message =
    error.code === 'RATE_001' && error.retryAfter
      ? `${error.message} (sau ${error.retryAfter} giây)`
      : fieldErrors && error.code === 'VALID_001'
        ? 'Vui lòng kiểm tra lại các ô được đánh dấu đỏ.'
        : error.message;
  // Dòng đầu là câu dễ hiểu; mã lỗi giữ ở cuối để báo cho quản trị khi cần hỗ trợ.
  return { title: TITLES[error.code] ?? 'Chưa thực hiện được', message: `${message} (mã ${error.code})` };
}
