package com.familyconnect.modules.directory.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class DirectoryRequests {

    private DirectoryRequests() {
    }

    public record ProfessionProfileRequest(
            @NotBlank(message = "Chức danh không được để trống") @Size(max = 150, message = "Chức danh tối đa 150 ký tự") String jobTitle,
            @Size(max = 200, message = "Nơi làm việc tối đa 200 ký tự") String company,
            @Size(max = 200, message = "Địa điểm làm việc tối đa 200 ký tự") String workLocation) {
    }

    public record EducationProfileRequest(
            @NotBlank(message = "Tên trường không được để trống") @Size(max = 200, message = "Tên trường tối đa 200 ký tự") String school,
            @Size(max = 100, message = "Bằng cấp tối đa 100 ký tự") String degree,
            @Min(value = 1900, message = "Năm tốt nghiệp từ 1900 trở đi") @Max(value = 9999, message = "Năm tốt nghiệp không hợp lệ") Integer graduationYear) {
    }
}
