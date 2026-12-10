package com.familyconnect.modules.ai.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.UUID;

public record SummaryRequest(@NotNull(message = "Thiếu loại nội dung")
                             @Pattern(regexp = "POST|STORY|DOCUMENT", message = "Loại nội dung phải là POST, STORY hoặc DOCUMENT") String sourceType,
                             @NotNull(message = "Thiếu nội dung cần tóm tắt") UUID sourceId) {}
