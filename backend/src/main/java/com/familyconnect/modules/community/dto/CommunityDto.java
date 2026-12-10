package com.familyconnect.modules.community.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import com.fasterxml.jackson.annotation.JsonSetter;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** JSON fields match community-events.yaml. */
public final class CommunityDto {
    private CommunityDto() {}

    public enum PostType { POST, NEWS }
    /** BR-COM-13: người xem bài đăng. */
    public enum PostAudience { FAMILY, BRANCH, DESCENDANTS }
    public enum ReactionType { LIKE, LOVE, HAHA, SAD }
    public record CreatePost(@NotBlank(message = "Nội dung bài đăng không được để trống")
                             @Size(max=5000, message = "Nội dung bài đăng tối đa 5000 ký tự") String content,
                             @NotNull(message = "Thiếu loại bài đăng") PostType type, UUID branchId,
                             PostAudience audience) {
        public CreatePost(String content, PostType type, UUID branchId) { this(content, type, branchId, null); }
    }
    /** Distinguish omitted branchId from explicit null (whole-family scope). */
    public static final class UpdatePost {
        @Size(max=5000, message = "Nội dung bài đăng tối đa 5000 ký tự")
        private String content;
        private UUID branchId;
        private PostType type;
        private PostAudience audience;
        private boolean branchSpecified;

        public UpdatePost() {}
        public UpdatePost(String content, UUID branchId, PostType type) {
            this.content = content;
            this.branchId = branchId;
            this.type = type;
            this.branchSpecified = branchId != null;
        }
        public String content() { return content; }
        public UUID branchId() { return branchId; }
        public PostType type() { return type; }
        public PostAudience audience() { return audience; }
        public boolean branchSpecified() { return branchSpecified; }
        @JsonSetter("content") public void setContent(String value) { content = value; }
        @JsonSetter("branchId") public void setBranchId(UUID value) {
            branchId = value;
            branchSpecified = true;
        }
        @JsonSetter("type") public void setType(PostType value) { type = value; }
        @JsonSetter("audience") public void setAudience(PostAudience value) { audience = value; }
    }
    /** parentId: trả lời một bình luận (BR-COM-14); bỏ trống là bình luận gốc. */
    public record CommentInput(@NotBlank(message = "Bình luận không được để trống")
                               @Size(max=1000, message = "Bình luận tối đa 1000 ký tự") String content, UUID parentId) {
        public CommentInput(String content) { this(content, null); }
    }
    public record ReactionInput(@NotNull(message = "Thiếu loại cảm xúc") ReactionType type) {}
    /** Schema ContentReportRequest (BR-COM-12). */
    public record ReportInput(
        @NotNull(message = "Thiếu loại nội dung bị báo cáo") com.familyconnect.modules.auth.api.ContentModerationPort.ContentType targetType,
        @NotNull(message = "Thiếu nội dung bị báo cáo") UUID targetId,
        @NotBlank(message = "Lý do báo cáo không được để trống") @Size(max=255, message = "Lý do báo cáo tối đa 255 ký tự") String reason) {}
    /** Schema ContentReport của community-events.yaml (không có trường riêng của hàng đợi quản trị). */
    public record ReportView(UUID id, OffsetDateTime createdAt, OffsetDateTime updatedAt,
                             com.familyconnect.modules.auth.api.ContentModerationPort.ContentType targetType,
                             UUID targetId, UUID familyId, UUID reporterId, String reason, String contentSnippet,
                             com.familyconnect.modules.auth.api.ContentModerationPort.ReportStatus status) {
        public static ReportView of(com.familyconnect.modules.auth.api.ContentModerationPort.ContentReportView v) {
            return new ReportView(v.id(), v.createdAt(), v.updatedAt(), v.targetType(), v.targetId(), v.familyId(),
                v.reporterId(), v.reason(), v.contentSnippet(), v.status());
        }
    }
    /** Schema ModerationReport: hàng đợi của trưởng họ, trưởng chi (UC-AUTH-09 luồng 2c), không có familyName. */
    public record ModerationReport(UUID id,
                                   com.familyconnect.modules.auth.api.ContentModerationPort.ContentType targetType,
                                   UUID targetId, UUID familyId, UUID reporterId, String reason, String contentSnippet,
                                   String contentOwnerName, int reportCount,
                                   com.familyconnect.modules.auth.api.ContentModerationPort.ReportStatus status,
                                   OffsetDateTime createdAt, OffsetDateTime updatedAt) {
        public static ModerationReport of(com.familyconnect.modules.auth.api.ContentModerationPort.ContentReportView v,
                                          String ownerName) {
            return new ModerationReport(v.id(), v.targetType(), v.targetId(), v.familyId(), v.reporterId(), v.reason(),
                v.contentSnippet(), ownerName, v.reportCount(), v.status(), v.createdAt(), v.updatedAt());
        }
    }
    public enum ReviewAction { HIDE_CONTENT, DISMISS, RESTORE_CONTENT }
    /** Schema ContentReportReviewRequest của community-events.yaml. */
    public record ReviewInput(@NotNull(message = "Thiếu cách xử lý báo cáo") ReviewAction action) {}

    public record PostView(UUID id, OffsetDateTime createdAt, OffsetDateTime updatedAt,
                           UUID familyId, UUID branchId, PostAudience audience, String content, PostType type,
                           UUID createdBy, String authorName, UUID authorPersonId,
                           UUID authorAvatarMediaId, boolean canDelete,
                           long commentCount, Map<ReactionType, Long> reactionCounts,
                           ReactionType myReaction, long mediaCount,
                           List<com.familyconnect.modules.community.media.MediaService.MediaView> media) {}
    public record CommentView(UUID id, OffsetDateTime createdAt, OffsetDateTime updatedAt,
                              UUID postId, UUID parentId, String content, UUID createdBy, String authorName,
                              UUID authorPersonId, UUID authorAvatarMediaId, boolean canDelete) {}
    public record ReactionView(UUID id, OffsetDateTime createdAt, OffsetDateTime updatedAt,
                               UUID postId, ReactionType type, UUID createdBy) {}
    public record Meta(int page, int size, long total) {}
    public record PageSuccess<T>(boolean success, List<T> data, Meta meta) {
        public static <T> PageSuccess<T> of(List<T> data, int page, int size, long total) {
            return new PageSuccess<>(true, data, new Meta(page, size, total));
        }
    }
}
