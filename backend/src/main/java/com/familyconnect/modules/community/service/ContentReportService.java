package com.familyconnect.modules.community.service;

import com.familyconnect.common.audit.AuditLogger;
import com.familyconnect.common.exception.ApiException;
import com.familyconnect.common.exception.ErrorCode;
import com.familyconnect.common.util.AfterCommit;
import com.familyconnect.modules.ai.api.AiGateway;
import com.familyconnect.modules.auth.api.ContentModerationPort;
import com.familyconnect.modules.community.dto.CommunityDto.ModerationReport;
import com.familyconnect.modules.community.dto.CommunityDto.PageSuccess;
import com.familyconnect.modules.community.dto.CommunityDto.ReportInput;
import com.familyconnect.modules.community.dto.CommunityDto.ReportView;
import com.familyconnect.modules.community.dto.CommunityDto.ReviewAction;
import com.familyconnect.modules.community.repository.JdbcContentReportStore;
import com.familyconnect.modules.community.repository.JdbcContentReportStore.Target;
import com.familyconnect.modules.community.repository.JdbcContentReportStore.Reporter;
import com.familyconnect.modules.community.service.NotificationService.ModerationType;
import com.familyconnect.modules.community.service.CommunityPlatformPort.Actor;
import com.familyconnect.modules.community.service.CommunityPlatformPort.Role;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.EnumMap;
import java.util.stream.Collectors;

/**
 * Báo cáo nội dung vi phạm (BR-COM-12): thành viên báo cáo; quản trị xử lý qua {@link ContentModerationPort}
 * (UC-AUTH-09, BR-AUTH-15). Ẩn bằng hidden_at, không xóa cứng; bảng tin và danh sách đã lọc hidden_at.
 */
@Service
public class ContentReportService implements ContentModerationPort {

    private static final Logger log = LoggerFactory.getLogger(ContentReportService.class);
    static final int SNIPPET_MAX = 200;
    /** conventions.md mục 7.1: tối đa 20 báo cáo mỗi giờ mỗi người. */
    static final int REPORTS_PER_HOUR = 20;

    private final JdbcContentReportStore store;
    private final CommunityPlatformPort platform;
    private final AuditLogger auditLogger;
    private final AiGateway aiGateway;
    private final NotificationService notifications;

    public ContentReportService(JdbcContentReportStore store, CommunityPlatformPort platform, AuditLogger auditLogger,
                                AiGateway aiGateway, NotificationService notifications) {
        this.store = store;
        this.platform = platform;
        this.auditLogger = auditLogger;
        this.aiGateway = aiGateway;
        this.notifications = notifications;
    }

    /** POST /content-reports: x-roles MEMBER, BRANCH_ADMIN; chỉ nội dung mình xem được; mỗi người một lần. */
    @Transactional
    public ReportView report(ReportInput input) {
        Actor actor = platform.requireAuthenticatedActor();
        if (actor.role() == Role.SYSTEM_ADMIN) {
            throw new ApiException(ErrorCode.PERM_001);
        }
        if (!actor.verified()) {
            throw new ApiException(ErrorCode.PERM_002);
        }
        String reason = input.reason().trim();
        if (reason.isEmpty()) {
            throw ApiException.invalidField("reason", "Cần nhập lý do báo cáo");
        }
        Target target = store.findTarget(input.targetType(), input.targetId(), true)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND_001));
        platform.requireCanRead(actor, target.familyId(), target.branchId());
        long wait = store.reportWaitSeconds(actor.userId(), REPORTS_PER_HOUR);
        if (wait > 0) {
            throw ApiException.tooManyRequests(wait);
        }
        if (store.exists(input.targetType(), input.targetId(), actor.userId())) {
            throw new ApiException(ErrorCode.CONFLICT_001, "Bạn đã báo cáo nội dung này");
        }
        String text = target.text() == null ? "" : target.text().strip();
        String snippet = text.length() > SNIPPET_MAX ? text.substring(0, SNIPPET_MAX - 3) + "..." : text;
        try {
            // Hai request cùng lúc: unique index chặn bản thứ hai.
            return ReportView.of(store.insert(target.familyId(), input.targetType(), input.targetId(), actor.userId(),
                    reason, snippet));
        } catch (DuplicateKeyException e) {
            throw new ApiException(ErrorCode.CONFLICT_001, "Bạn đã báo cáo nội dung này");
        }
    }

    // ---- ContentModerationPort: module admin đã kiểm SYSTEM_ADMIN ----

    @Override
    @Transactional(readOnly = true)
    public Page<ContentReportView> findReports(ReportStatus status, ContentType type, Pageable pageable) {
        Sort.Order order = pageable.getSort().getOrderFor("createdAt");
        boolean ascending = order != null && order.isAscending();
        JdbcContentReportStore.Page found = store.find(status, type, ascending, pageable.getPageSize(),
                pageable.getOffset());
        return new PageImpl<>(withOwners(found.items()), pageable, found.total());
    }

    /** Chủ nội dung đọc theo lô, mỗi loại nội dung một truy vấn, thay vì một truy vấn mỗi báo cáo. */
    private List<ContentReportView> withOwners(List<ContentReportView> views) {
        Map<ContentType, Map<UUID, UUID>> owners = new EnumMap<>(ContentType.class);
        views.stream().collect(Collectors.groupingBy(ContentReportView::targetType,
                        Collectors.mapping(ContentReportView::targetId, Collectors.toSet())))
                .forEach((targetType, ids) -> owners.put(targetType, store.ownersOf(targetType, ids)));
        return views.stream()
                .map(v -> withOwner(v, owners.getOrDefault(v.targetType(), Map.of()).get(v.targetId()))).toList();
    }

    // ---- Trưởng họ, trưởng chi xử lý báo cáo trong phạm vi (UC-AUTH-09 luồng 2c, 2d; BR-AUTH-15 tầng 3) ----

    /** GET /content-reports: trưởng họ cả gia đình; trưởng chi chỉ nội dung thuộc chi mình và chi con. */
    @Transactional(readOnly = true)
    public PageSuccess<ModerationReport> listInScope(ReportStatus status, ContentType type, int page, int size,
                                                     String sort) {
        Actor actor = requireFamilyModerator();
        if (page < 0) throw ApiException.invalidField("page", "page phải bắt đầu từ 0");
        if (size < 1 || size > 100) throw ApiException.invalidField("size", "size phải từ 1 đến 100");
        boolean ascending = switch (sort == null ? "createdAt,desc" : sort) {
            case "createdAt,desc" -> false;
            case "createdAt,asc" -> true;
            default -> throw ApiException.invalidField("sort", "Giá trị sort không hợp lệ");
        };
        // Trưởng họ: null là không lọc chi. Trưởng chi: chỉ chi canModerate (BR-COM-05, 06), bỏ nội dung toàn gia đình.
        List<UUID> branches = actor.branchId() == null ? null : store.reportBranchIds(actor.familyId()).stream()
                .filter(branch -> platform.canModerate(actor, actor.familyId(), branch)).toList();
        if (branches != null && branches.isEmpty()) {
            return PageSuccess.of(List.of(), page, size, 0);
        }
        JdbcContentReportStore.Page found = store.find(status == null ? ReportStatus.PENDING : status, type,
                actor.familyId(), branches, ascending, size, (long) page * size);
        return PageSuccess.of(toModeration(withOwners(found.items())), page, size, found.total());
    }

    /** PATCH /content-reports/{id}: ngoài phạm vi trả 404; không khôi phục nội dung do SYSTEM_ADMIN ẩn (409). */
    @Transactional
    public ModerationReport reviewInScope(UUID reportId, ReviewAction action) {
        Actor actor = requireFamilyModerator();
        ContentReportView report = store.lock(reportId)
                .filter(r -> platform.canModerate(actor, r.familyId(), store.branchOfReport(r.id())))
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND_001));
        if (action == ReviewAction.RESTORE_CONTENT && report.status() == ReportStatus.HIDDEN
                && store.updatedBy(reportId).map(platform::isSystemAdmin).orElse(false)) {
            throw new ApiException(ErrorCode.ADM_002,
                    "Nội dung do quản trị hệ thống ẩn, chỉ quản trị hệ thống khôi phục được");
        }
        ContentReportView done = switch (action) {
            case HIDE_CONTENT -> hideContent(reportId, actor.userId());
            case DISMISS -> dismissReport(reportId, actor.userId());
            case RESTORE_CONTENT -> restoreContent(reportId, actor.userId());
        };
        return toModeration(List.of(done)).get(0);
    }

    /** Thứ tự conventions.md: chưa xác minh PERM_002 trước, sai vai trò PERM_001 (SYSTEM_ADMIN dùng /admin). */
    private Actor requireFamilyModerator() {
        Actor actor = platform.requireAuthenticatedActor();
        if (!actor.verified()) {
            throw new ApiException(ErrorCode.PERM_002);
        }
        if (actor.role() != Role.BRANCH_ADMIN) {
            throw new ApiException(ErrorCode.PERM_001);
        }
        return actor;
    }

    private List<ModerationReport> toModeration(List<ContentReportView> views) {
        Map<UUID, String> names = platform.authorNames(views.stream().map(ContentReportView::contentOwnerId)
                .filter(java.util.Objects::nonNull).collect(Collectors.toSet()));
        return views.stream().map(v -> ModerationReport.of(v,
                v.contentOwnerId() == null ? null : names.get(v.contentOwnerId()))).toList();
    }

    @Override
    @Transactional
    public ContentReportView hideContent(UUID reportId, UUID adminUserId) {
        ContentReportView report = locked(reportId, ReportStatus.PENDING);
        store.setHidden(report.targetType(), report.targetId(), true, adminUserId);
        List<Reporter> reporters = store.moveReports(report.targetType(), report.targetId(), ReportStatus.PENDING, ReportStatus.HIDDEN,
                adminUserId);
        int count = reporters.size();
        audit("CONTENT_HIDDEN", report, count);
        notifyOwner(report,ModerationType.CONTENT_HIDDEN,"Nội dung của bạn đã bị ẩn",
            "Nội dung đã bị quản trị ẩn sau khi xử lý báo cáo.");
        notifyReporters(report,reporters,ModerationType.REPORT_HIDDEN,
            "Báo cáo của bạn đã được xử lý","Nội dung bạn báo cáo đã bị ẩn.");
        reindexAfterCommit(report, false);
        return result(reportId, count);
    }

    @Override
    @Transactional
    public ContentReportView dismissReport(UUID reportId, UUID adminUserId) {
        ContentReportView report = locked(reportId, ReportStatus.PENDING);
        List<Reporter> reporters = store.moveReports(report.targetType(), report.targetId(), ReportStatus.PENDING,
                ReportStatus.DISMISSED, adminUserId);
        int count = reporters.size();
        audit("REPORT_DISMISSED", report, count);
        notifyReporters(report,reporters,ModerationType.REPORT_DISMISSED,
            "Báo cáo của bạn đã được xử lý","Báo cáo đã được xem xét và bỏ qua.");
        return result(reportId, count);
    }

    @Override
    @Transactional
    public ContentReportView restoreContent(UUID reportId, UUID adminUserId) {
        ContentReportView report = locked(reportId, ReportStatus.HIDDEN);
        store.setHidden(report.targetType(), report.targetId(), false, adminUserId);
        List<Reporter> reporters = store.moveReports(report.targetType(), report.targetId(), ReportStatus.HIDDEN,
                ReportStatus.DISMISSED, adminUserId);
        int count = reporters.size();
        audit("CONTENT_RESTORED", report, count);
        notifyOwner(report,ModerationType.CONTENT_RESTORED,"Nội dung của bạn đã được khôi phục",
            "Nội dung được khôi phục sau khi quản trị xem xét lại.");
        notifyReporters(report,reporters,ModerationType.REPORT_RESTORED,
            "Nội dung đã được khôi phục","Nội dung trong báo cáo của bạn đã được khôi phục sau khi xem xét.");
        reindexAfterCommit(report, true);
        return result(reportId, count);
    }

    /** 404 nếu không có; 409 ADM_002 nếu không ở trạng thái cần cho thao tác. */
    private ContentReportView locked(UUID reportId, ReportStatus required) {
        ContentReportView report = store.lock(reportId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND_001));
        if (report.status() != required) {
            throw new ApiException(ErrorCode.ADM_002);
        }
        return report;
    }

    private ContentReportView result(UUID reportId, int count) {
        ContentReportView v = store.find(reportId).orElseThrow();
        return withOwner(new ContentReportView(v.id(), v.targetType(), v.targetId(), v.familyId(), v.reporterId(),
                v.reason(), v.contentSnippet(), v.status(), v.createdAt(), v.updatedAt(), null, Math.max(count, 1)));
    }

    private ContentReportView withOwner(ContentReportView v, UUID owner) {
        return new ContentReportView(v.id(), v.targetType(), v.targetId(), v.familyId(), v.reporterId(), v.reason(),
                v.contentSnippet(), v.status(), v.createdAt(), v.updatedAt(), owner, v.reportCount());
    }

    /** Một báo cáo lẻ (sau khi xử lý): một truy vấn tìm chủ nội dung; danh sách dùng ownersOf theo lô. */
    private ContentReportView withOwner(ContentReportView v) {
        return new ContentReportView(v.id(), v.targetType(), v.targetId(), v.familyId(), v.reporterId(), v.reason(),
                v.contentSnippet(), v.status(), v.createdAt(), v.updatedAt(),
                store.ownerOf(v.targetType(), v.targetId()).orElse(null), v.reportCount());
    }

    /** auth.md mục 6.4: ghi người xử lý (lấy từ ngữ cảnh request), chủ nội dung và số báo cáo đã đổi. */
    private void audit(String action, ContentReportView report, int reportCount) {
        Map<String, Object> detail = new HashMap<>();
        detail.put("reportId", report.id());
        detail.put("reportCount", reportCount);
        store.ownerOf(report.targetType(), report.targetId()).ifPresent(owner -> detail.put("contentOwnerId", owner));
        auditLogger.log(action, report.targetType().name(), report.targetId(), report.familyId(), detail);
    }

    private void notifyOwner(ContentReportView report, ModerationType type, String title, String body) {
        store.ownerOf(report.targetType(),report.targetId()).ifPresent(owner ->
            notifications.sendModeration(owner,report.familyId(),report.id(),type,title,body));
    }

    private void notifyReporters(ContentReportView report, List<Reporter> reporters,
                                 ModerationType type, String title, String body) {
        for (Reporter reporter : reporters) {
            notifications.sendModeration(reporter.userId(),report.familyId(),reporter.reportId(),type,title,body);
        }
    }

    /** BR-AI-15: ẩn thì gỡ khỏi chỉ mục AI, khôi phục thì thêm lại. Gọi sau commit, lỗi AI không hỏng thao tác. */
    private void reindexAfterCommit(ContentReportView report, boolean restored) {
        AiGateway.SourceType source = switch (report.targetType()) {
            case POST -> AiGateway.SourceType.POST;
            case EVENT -> AiGateway.SourceType.EVENT;
            default -> null;
        };
        if (source == null) {
            return;
        }
        // Đọc ngay trong giao dịch; nội dung đã xóa trong lúc chờ thì chỉ gỡ.
        Target target = restored ? store.findTarget(report.targetType(), report.targetId(), true).orElse(null) : null;
        AfterCommit.runQuietly(() -> {
            if (target == null || !target.aiIndexable()) {
                aiGateway.removeSource(source, report.targetId());
            } else {
                aiGateway.upsertSource(source, report.targetId(), target.familyId(), target.branchId(), target.text());
            }
        }, ex -> log.warn("Không cập nhật được chỉ mục AI cho nội dung {}", report.targetId(), ex));
    }
}
