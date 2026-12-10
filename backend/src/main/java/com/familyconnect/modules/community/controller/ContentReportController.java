package com.familyconnect.modules.community.controller;

import com.familyconnect.common.api.ApiResponse;
import com.familyconnect.modules.auth.api.ContentModerationPort.ContentType;
import com.familyconnect.modules.auth.api.ContentModerationPort.ReportStatus;
import com.familyconnect.modules.community.dto.CommunityDto.ModerationReport;
import com.familyconnect.modules.community.dto.CommunityDto.PageSuccess;
import com.familyconnect.modules.community.dto.CommunityDto.ReportInput;
import com.familyconnect.modules.community.dto.CommunityDto.ReportView;
import com.familyconnect.modules.community.dto.CommunityDto.ReviewInput;
import com.familyconnect.modules.community.service.ContentReportService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * BR-COM-12: báo cáo nội dung vi phạm; quản trị xử lý ở /admin/content-reports (UC-AUTH-09), trưởng họ và trưởng chi
 * xử lý trong phạm vi ở GET, PATCH /content-reports (UC-AUTH-09 luồng 2c, 2d). Quyền kiểm ở ContentReportService.
 */
@RestController
@RequestMapping("/api/v1/content-reports")
public class ContentReportController {

    private final ContentReportService reports;

    public ContentReportController(ContentReportService reports) {
        this.reports = reports;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(operationId = "createContentReport", summary = "Báo cáo nội dung vi phạm")
    public ApiResponse<ReportView> report(@Valid @RequestBody ReportInput body) {
        return ApiResponse.ok(reports.report(body));
    }

    @GetMapping
    @Operation(operationId = "listScopedContentReports", summary = "Hàng đợi báo cáo trong phạm vi trưởng họ, trưởng chi")
    public PageSuccess<ModerationReport> list(@RequestParam(required = false) ReportStatus status,
                                              @RequestParam(required = false) ContentType targetType,
                                              @RequestParam(defaultValue = "0") int page,
                                              @RequestParam(defaultValue = "20") int size,
                                              @RequestParam(defaultValue = "createdAt,desc") String sort) {
        return reports.listInScope(status, targetType, page, size, sort);
    }

    @PatchMapping("/{id}")
    @Operation(operationId = "reviewScopedContentReport", summary = "Trưởng họ, trưởng chi xử lý báo cáo trong phạm vi")
    public ApiResponse<ModerationReport> review(@PathVariable UUID id, @Valid @RequestBody ReviewInput body) {
        return ApiResponse.ok(reports.reviewInScope(id, body.action()));
    }
}
