package com.familyconnect.modules.ai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record ChatRequest(@NotBlank(message = "Câu hỏi không được để trống")
                          @Size(max = 4000, message = "Câu hỏi tối đa 4000 ký tự") String question, UUID sessionId, UUID familyId) { }
