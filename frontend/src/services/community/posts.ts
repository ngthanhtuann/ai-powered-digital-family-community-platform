import { api } from '@/lib/api';
import type { components as Community } from '@/services/generated/community-events';
import type { components as Auth } from '@/services/generated/auth';

export type Post = Community['schemas']['Post'];
export type Comment = Community['schemas']['Comment'];
export type Reaction = Community['schemas']['Reaction'];
export type PostType = Community['schemas']['PostCreateRequest']['type'];
/** BR-COM-13: người xem bài đăng. */
export type PostAudience = NonNullable<Community['schemas']['PostCreateRequest']['audience']>;
export type ReactionType = Community['schemas']['ReactionRequest']['type'];
export type Media = Community['schemas']['Media'];
export type Membership = Auth['schemas']['Membership'];
export type User = Auth['schemas']['User'];

export const communityApi = {
  membership: () => api.get<Membership>('/users/me/membership'),
  user: () => api.get<User>('/users/me'),
  posts: (page: number, type?: 'POST' | 'NEWS', familyId?: string) =>
    api.list<Post>('/posts', {
      page,
      size: 20,
      sort: 'createdAt,desc',
      ...(type ? { type } : {}),
      ...(familyId ? { familyId } : {}),
    }),
  /** Một bài theo id, để mở bài từ thông báo hoặc tìm kiếm khi bài không nằm trong trang đầu của bảng tin. */
  post: (id: string) => api.get<Post>('/posts/' + id),
  /** Bài của một tài khoản cho trang cá nhân (SCRUM-117); backend vẫn lọc theo phạm vi chi người xem được. */
  postsByAuthor: (authorId: string, page: number) =>
    api.list<Post>('/posts', { page, size: 10, sort: 'createdAt,desc', authorId }),
  /** branchId null: cả dòng họ; có giá trị: chi đó và các chi con (BR-COM-03). */
  createPost: (content: string, type: PostType, branchId: string | null, familyId?: string, audience?: PostAudience) =>
    api.post<Post>('/posts' + (familyId ? '?familyId=' + encodeURIComponent(familyId) : ''), {
      content,
      type,
      branchId,
      audience,
    } satisfies Community['schemas']['PostCreateRequest']),
  updatePost: (id: string, content: string, branchId: string | null, audience?: PostAudience) =>
    api.patch<Post>('/posts/' + id, { content, branchId, audience } satisfies Community['schemas']['PostUpdateRequest']),
  deletePost: (id: string) => api.delete('/posts/' + id),
  comments: (postId: string, page: number) =>
    api.list<Comment>('/posts/' + postId + '/comments', {
      page,
      size: 20,
      sort: 'createdAt,desc',
    }),
  /** parentId: trả lời bình luận đó (BR-COM-14). */
  createComment: (postId: string, content: string, parentId?: string) =>
    api.post<Comment>('/posts/' + postId + '/comments', {
      content,
      parentId: parentId ?? null,
    } satisfies Community['schemas']['CommentRequest']),
  updateComment: (id: string, content: string) =>
    api.patch<Comment>('/comments/' + id, {
      content,
    } satisfies Community['schemas']['CommentRequest']),
  deleteComment: (id: string) => api.delete('/comments/' + id),
  react: (postId: string, type: ReactionType) =>
    api.post<Reaction>('/posts/' + postId + '/reactions', {
      type,
    } satisfies Community['schemas']['ReactionRequest']),
  removeReaction: (postId: string) => api.delete('/posts/' + postId + '/reactions'),
  report: (targetType: Community['schemas']['ContentReportRequest']['targetType'], targetId: string, reason: string) =>
    api.post<Community['schemas']['ContentReport']>('/content-reports', {
      targetType,
      targetId,
      reason,
    } satisfies Community['schemas']['ContentReportRequest']),
  postMedia: (postId: string, page: number) =>
    api.list<Media>('/posts/' + postId + '/media', { page, size: 20, sort: 'createdAt,desc' }),
  /** Xóa mềm ảnh (BR-COM-10); ảnh đang được tài liệu lịch sử hoặc ảnh đại diện dùng trả 409 CONFLICT_001. */
  deleteMedia: (id: string) => api.delete('/media/' + id),
  uploadPostMedia: (postId: string, file: File, onProgress?: (percent: number) => void) => {
    const form = new FormData();
    form.set('file', file);
    return api.upload<Media>('/posts/' + postId + '/media', form, onProgress);
  },
};

/** Trưởng họ, trưởng chi xử lý báo cáo trong phạm vi (UC-AUTH-09 luồng 2c, 2d). */
export type ModerationReport = Community['schemas']['ModerationReport'];
export type ModerationAction = Community['schemas']['ContentReportReviewRequest']['action'];
export const moderationApi = {
  reports: (params: { status: Community['schemas']['ReportStatus']; targetType?: Community['schemas']['ContentType']; page: number }) =>
    api.list<ModerationReport>('/content-reports', { ...params, size: 20, sort: 'createdAt,desc' }),
  review: (id: string, action: ModerationAction) =>
    api.patch<ModerationReport>('/content-reports/' + id, {
      action,
    } satisfies Community['schemas']['ContentReportReviewRequest']),
};
