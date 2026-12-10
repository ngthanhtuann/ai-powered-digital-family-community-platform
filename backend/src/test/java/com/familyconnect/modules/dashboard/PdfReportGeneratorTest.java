package com.familyconnect.modules.dashboard;

import static org.assertj.core.api.Assertions.assertThat;

import com.familyconnect.modules.dashboard.service.PdfReportGenerator;
import java.io.IOException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.contentstream.operator.color.SetNonStrokingDeviceRGBColor;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.junit.jupiter.api.Test;

/** Chữ trong bảng và sau biểu đồ phải màu đen, không ăn theo màu tô nền tiêu đề hay cột biểu đồ. */
class PdfReportGeneratorTest {

    @Test
    void textIsAlwaysBlackAfterTableHeaderAndChart() throws IOException {
        byte[] pdf = new PdfReportGenerator("").generate("Báo cáo thử", "Toàn gia đình", "01/11/2026 - 30/11/2026",
                OffsetDateTime.now(), "Người tạo", List.of(
                        new PdfReportGenerator.Section("Thành viên theo thế hệ", List.of("Thế hệ", "Số người"),
                                List.of(List.of("Đời 1", "2"), List.of("Đời 2", "5")), true),
                        new PdfReportGenerator.Section("Bảng", List.of("Cột A", "Cột B"),
                                List.of(List.of("Giá trị A", "Giá trị B")), false)));

        List<float[]> colors = new ArrayList<>();
        try (PDDocument document = Loader.loadPDF(pdf)) {
            PDFTextStripper stripper = new PDFTextStripper() {
                {
                    // Bộ đọc chữ mặc định bỏ qua lệnh đổi màu; đăng ký để theo dõi màu tô thật.
                    addOperator(new SetNonStrokingDeviceRGBColor(this));
                }

                @Override
                protected void processTextPosition(TextPosition text) {
                    colors.add(getGraphicsState().getNonStrokingColor().getComponents());
                    super.processTextPosition(text);
                }
            };
            String text = stripper.getText(document);
            assertThat(text).contains("Giá trị A", "Đời 1");
        }
        assertThat(colors).isNotEmpty().allSatisfy(rgb -> assertThat(rgb).containsOnly(0f));
    }
}
