// Lớp gọi REST API cho mobile, cùng cách làm với frontend/src/lib/api.ts (mobile.md mục 4.3 đến 4.5).
import axios, {
  AxiosError,
  create as createAxios,
  isAxiosError,
  type AxiosRequestConfig,
} from 'axios';
import type {
  ApiErrorBody,
  ApiErrorDetail,
  ApiListSuccess,
  ApiSuccess,
  PageParams,
} from './api-types';
import type { components as AuthComponents } from './generated/auth';
import { tokenStorage } from './token-storage';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:8080';
const API_PREFIX = '/api/v1';

/** Lỗi chuẩn hóa theo conventions.md mục 2.2; `details` luôn là mảng. */
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details: ApiErrorDetail[] = [],
    /** Số giây phải chờ khi bị 429 RATE_001 (header Retry-After). */
    public retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Phiên đăng nhập (SessionContext) đăng ký để đổi màn hình khi API báo:
 * hết phiên (AUTH_002 không làm mới được), tài khoản bị khóa (AUTH_003), chưa được duyệt (PERM_002).
 */
export interface SessionHandlers {
  onSignedOut: (reason: 'expired' | 'locked') => void;
  onUnverified: () => void;
}
let handlers: SessionHandlers | null = null;
export function setSessionHandlers(next: SessionHandlers | null) {
  handlers = next;
}

const client = createAxios({
  baseURL: `${API_BASE_URL}${API_PREFIX}`,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

client.interceptors.request.use((config) => {
  const token = tokenStorage.getAccess();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

type TokenData = AuthComponents['schemas']['TokenData'];
type RefreshRequest = AuthComponents['schemas']['RefreshRequest'];
type TokenResponse = AuthComponents['schemas']['TokenResponse'];

// Nhiều request cùng nhận AUTH_002 chỉ gọi refresh một lần, dùng chung kết quả.
let refreshing: Promise<TokenData> | null = null;

function refreshAccessToken(): Promise<TokenData> {
  if (!refreshing) {
    refreshing = (async () => {
      const refreshToken = await tokenStorage.getRefresh();
      if (!refreshToken) throw new Error('Không tìm thấy refresh token.');
      // axios trần: không đi qua interceptor, tránh lặp vô hạn.
      const res = await axios.post<TokenResponse>(`${API_BASE_URL}${API_PREFIX}/auth/refresh`, {
        refreshToken,
      } satisfies RefreshRequest);
      const tokens = res.data.data;
      await tokenStorage.set(tokens.accessToken, tokens.refreshToken);
      return tokens;
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

function toApiError(error: AxiosError<ApiErrorBody>): ApiError {
  const body = error.response?.data;
  if (body && body.success === false && body.error) {
    const { code, message, details } = body.error;
    const retryAfter = Number(error.response!.headers['retry-after']);
    return new ApiError(
      code,
      message,
      error.response!.status,
      Array.isArray(details) ? details : [],
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    );
  }
  if (!error.response) {
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return new ApiError(
        'TIMEOUT_ERROR',
        'Yêu cầu mất quá nhiều thời gian. Kiểm tra mạng rồi thử lại.',
        0,
      );
    }
    return new ApiError(
      'NETWORK_ERROR',
      'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
      0,
    );
  }
  return new ApiError('SERVER_001', 'Lỗi hệ thống, vui lòng thử lại sau.', error.response.status);
}

type RetriableConfig = AxiosRequestConfig & { _retried?: boolean };

/** Màn Đăng nhập, Đăng ký tự hiện lỗi xác thực của mình, không đẩy người dùng sang màn khác. */
const AUTH_FORM_URLS = ['/auth/login', '/users'];

client.interceptors.response.use(
  (res) => res,
  async (error: AxiosError<ApiErrorBody>) => {
    const apiError = toApiError(error);
    const original = error.config as RetriableConfig | undefined;
    const isAuthForm = AUTH_FORM_URLS.includes(original?.url ?? '');

    if (apiError.code === 'AUTH_002' && !isAuthForm) {
      if (original && !original._retried) {
        original._retried = true;
        try {
          const { accessToken } = await refreshAccessToken();
          original.headers = { ...original.headers, Authorization: `Bearer ${accessToken}` };
          return client.request(original);
        } catch (refreshError) {
          const locked =
            isAxiosError(refreshError) &&
            toApiError(refreshError as AxiosError<ApiErrorBody>).code === 'AUTH_003';
          await tokenStorage.clear();
          handlers?.onSignedOut(locked ? 'locked' : 'expired');
          return Promise.reject(apiError);
        }
      }
      await tokenStorage.clear();
      handlers?.onSignedOut('expired');
    } else if (apiError.code === 'AUTH_003' && !isAuthForm) {
      await tokenStorage.clear();
      handlers?.onSignedOut('locked');
    } else if (apiError.code === 'PERM_002') {
      handlers?.onUnverified();
    }
    // Các mã khác (PERM_001, VALID_001, RATE_001...) để màn hình tự hiện theo mobile.md mục 4.5.
    return Promise.reject(apiError);
  },
);

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const res = await client.request<ApiSuccess<T>>(config);
  return res.data.data;
}

export const api = {
  get: <T>(url: string, params?: object, options?: { timeout?: number }) =>
    request<T>({ method: 'GET', url, params, ...options }),
  list: async <T>(url: string, params?: PageParams & Record<string, unknown>) => {
    const res = await client.request<ApiListSuccess<T>>({ method: 'GET', url, params });
    return { items: res.data.data, meta: res.data.meta };
  },
  post: <T>(url: string, data?: unknown, options?: { timeout?: number }) =>
    request<T>({ method: 'POST', url, data, ...options }),
  put: <T>(url: string, data?: unknown) => request<T>({ method: 'PUT', url, data }),
  patch: <T>(url: string, data?: unknown) => request<T>({ method: 'PATCH', url, data }),
  delete: (url: string) => request<null>({ method: 'DELETE', url }),
  upload: uploadFile,
};

export type UploadFile = { uri: string; name: string; mimeType: string };

/**
 * Tải tệp lên (multipart, trường `file`) bằng native của expo-file-system. FormData của React Native trên Android
 * làm hỏng ảnh vài MB: backend nhận thân request bị cắt (EOFException), dù cùng tệp gửi bằng curl thì được.
 * Gọi /users/me trước để interceptor làm mới access token nếu đã hết hạn (File.upload không đi qua axios).
 */
async function uploadFile<T>(
  url: string,
  file: UploadFile,
  fields: Record<string, string> = {},
  onProgress?: (percent: number) => void,
): Promise<T> {
  const { Directory, File, Paths, UploadType } = await import('expo-file-system');
  await api.get('/users/me');
  const access = tokenStorage.getAccess();
  if (!access)
    throw new ApiError('AUTH_002', 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại.', 401);
  // Native gửi tên tệp theo đường dẫn; chép sang tên đã chuẩn hóa vì backend so đuôi tên tệp với nội dung (FILE_002).
  const folder = new Directory(Paths.cache, 'upload');
  folder.create({ intermediates: true, idempotent: true });
  const copy = new File(folder, file.name);
  if (copy.exists) copy.delete();
  new File(file.uri).copy(copy);
  let result;
  try {
    result = await copy.upload(`${API_BASE_URL}${API_PREFIX}${url}`, {
      uploadType: UploadType.MULTIPART,
      fieldName: 'file',
      mimeType: file.mimeType,
      parameters: fields,
      headers: { Authorization: `Bearer ${access}` },
      onProgress: ({ bytesSent, totalBytes }) => {
        if (totalBytes > 0) onProgress?.(Math.min(100, Math.round((bytesSent / totalBytes) * 100)));
      },
    });
  } catch {
    throw new ApiError(
      'NETWORK_ERROR',
      'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
      0,
    );
  } finally {
    if (copy.exists) copy.delete();
  }
  let body: ApiSuccess<T> | ApiErrorBody | null = null;
  try {
    body = JSON.parse(result.body);
  } catch {
    body = null;
  }
  if (body?.success === true) return body.data;
  if (body?.success === false && body.error) {
    const { code, message, details } = body.error;
    throw new ApiError(code, message, result.status, Array.isArray(details) ? details : []);
  }
  throw new ApiError('SERVER_001', 'Lỗi hệ thống, vui lòng thử lại sau.', result.status);
}

/**
 * Tải tệp có kiểm quyền (báo cáo PDF/CSV, tệp di sản) vào bộ nhớ đệm rồi mở bằng ứng dụng của máy, như api.download của web.
 * Gọi /users/me trước để interceptor làm mới access token nếu đã hết hạn (downloadFileAsync không đi qua axios).
 */
export async function downloadAndOpen(
  path: string,
  fileName: string,
  mimeType: string,
  title: string,
) {
  const { File, Paths } = await import('expo-file-system');
  await api.get('/users/me');
  const access = tokenStorage.getAccess();
  if (!access)
    throw new ApiError('AUTH_002', 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại.', 401);
  const target = new File(Paths.cache, fileName);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(`${API_BASE_URL}${API_PREFIX}${path}`, target, {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (await File.canPreview(file, { mimeType })) {
    await File.preview(file, { title, mimeType });
    return;
  }
  // Máy không có ứng dụng mở được loại tệp này (ví dụ CSV): cho người dùng chọn thư mục để lưu tệp.
  const { Directory } = await import('expo-file-system');
  let folder;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    throw new Error(
      'Máy chưa có ứng dụng mở được tệp này và bạn chưa chọn nơi lưu. Hãy cài ứng dụng phù hợp hoặc chọn thư mục để lưu tệp.',
    );
  }
  await folder.createFile(fileName, mimeType).write(await file.bytes());
}

const mediaFiles = new Map<string, Promise<string>>();

/**
 * Trả đường dẫn file:// của ảnh media có kiểm quyền. Thẻ Image của React Native trên Android không gửi header
 * Authorization nên phải tải tệp về bộ nhớ đệm kèm Bearer JWT rồi mới hiện. Tệp được xóa khi đăng xuất.
 */
export function mediaFileUri(mediaId: string): Promise<string> {
  let pending = mediaFiles.get(mediaId);
  if (!pending) {
    pending = downloadMedia(mediaId);
    mediaFiles.set(mediaId, pending);
    // Lỗi thì bỏ khỏi danh sách để lần bấm "thử lại" tải lại thật.
    pending.catch(() => mediaFiles.delete(mediaId));
  }
  return pending;
}

async function downloadMedia(mediaId: string): Promise<string> {
  const { Directory, File, Paths } = await import('expo-file-system');
  const folder = new Directory(Paths.cache, 'media');
  folder.create({ intermediates: true, idempotent: true });
  const target = new File(folder, mediaId);
  // shortcut: ảnh đã tải dùng lại tới khi đăng xuất; muốn cập nhật ảnh bị thay thì cần thêm hạn dùng.
  if (target.exists) return target.uri;
  const download = () => {
    const access = tokenStorage.getAccess();
    if (!access)
      throw new ApiError('AUTH_002', 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại.', 401);
    return File.downloadFileAsync(
      `${API_BASE_URL}${API_PREFIX}/media/${encodeURIComponent(mediaId)}/content`,
      target,
      { headers: { Authorization: `Bearer ${access}` }, idempotent: true },
    );
  };
  try {
    return (await download()).uri;
  } catch {
    // Có thể access token vừa hết hạn: gọi một API qua axios để interceptor làm mới token rồi thử lại một lần.
    await api.get('/users/me');
    return (await download()).uri;
  }
}

/** Xóa ảnh đã tải khi đăng xuất, để người dùng sau trên cùng máy không xem được. */
export async function clearMediaFiles() {
  mediaFiles.clear();
  const { Directory, Paths } = await import('expo-file-system');
  const folder = new Directory(Paths.cache, 'media');
  if (folder.exists) folder.delete();
}
