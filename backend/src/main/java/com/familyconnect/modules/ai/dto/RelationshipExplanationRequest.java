package com.familyconnect.modules.ai.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record RelationshipExplanationRequest(@NotNull(message = "Thiếu người thứ nhất") UUID personAId,
                                             @NotNull(message = "Thiếu người thứ hai") UUID personBId) { }
