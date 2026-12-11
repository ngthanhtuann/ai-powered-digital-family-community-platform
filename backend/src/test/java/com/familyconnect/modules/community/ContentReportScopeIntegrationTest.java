package com.familyconnect.modules.community;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * UC-AUTH-09 luồng 2c, 2d, 3c, 3d (BR-AUTH-15 tầng 3, BR-COM-12): trưởng họ, trưởng chi xử lý báo cáo trong phạm vi
 * qua GET, PATCH /content-reports. Nhóm test phân quyền, IDOR, quy ước API.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ContentReportScopeIntegrationTest {

    private static final String PASSWORD = "Matkhau123";
    private static final String URL = "/api/v1/content-reports";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcTemplate jdbc;

    private MockHttpServletResponse send(HttpMethod method, String url, String token, Object body) throws Exception {
        var req = request(method, url);
        if (token != null) {
            req.header("Authorization", "Bearer " + token);
        }
        if (body != null) {
            req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return mvc.perform(req).andReturn().getResponse();
    }

    private JsonNode body(MockHttpServletResponse res) throws Exception {
        return json.readTree(res.getContentAsString(StandardCharsets.UTF_8));
    }

    private String code(MockHttpServletResponse res) throws Exception {
        return body(res).at("/error/code").asText();
    }

    private UUID createdId(MockHttpServletResponse res) throws Exception {
        assertThat(res.getStatus()).as(res.getContentAsString(StandardCharsets.UTF_8)).isEqualTo(201);
        return UUID.fromString(body(res).at("/data/id").asText());
    }

    private String newUser(String name) throws Exception {
        String email = "report.scope." + UUID.randomUUID() + "@example.com";
        send(HttpMethod.POST, "/api/v1/users", null, Map.of("email", email, "password", PASSWORD,
                "fullName", name, "dateOfBirth", "1990-01-01"));
        return email;
    }

    private String token(String email) throws Exception {
        return body(send(HttpMethod.POST, "/api/v1/auth/login", null, Map.of("email", email, "password", PASSWORD)))
                .at("/data/accessToken").asText();
    }

    private UUID userId(String email) {
        return jdbc.queryForObject("select id from users where email = ?", UUID.class, email);
    }

    /** Tài khoản đã duyệt vào gia đình với vai trò và chi cho trước. */
    private String joined(UUID familyId, UUID branchId, String role) throws Exception {
        String email = newUser(role + " test");
        jdbc.update("insert into member_verification(user_id, family_id, branch_id, role, status) "
                + "values (?, ?, ?, ?, 'APPROVED')", userId(email), familyId, branchId, role);
        return token(email);
    }

    private UUID branch(String owner, UUID familyId, String name, UUID parent) throws Exception {
        Map<String, Object> input = new HashMap<>();
        input.put("name", name);
        input.put("parentBranchId", parent);
        return createdId(send(HttpMethod.POST, "/api/v1/families/" + familyId + "/branches", owner, input));
    }

    private UUID post(String token, UUID branchId, String content) throws Exception {
        Map<String, Object> input = new HashMap<>();
        input.put("content", content);
        input.put("type", "POST");
        input.put("branchId", branchId);
        return createdId(send(HttpMethod.POST, "/api/v1/posts", token, input));
    }

    private UUID report(String token, String type, UUID targetId) throws Exception {
        return createdId(send(HttpMethod.POST, URL, token, Map.of("targetType", type, "targetId", targetId.toString(),
                "reason", "Vi phạm")));
    }

    private MockHttpServletResponse review(String token, UUID reportId, String action) throws Exception {
        return send(HttpMethod.PATCH, URL + "/" + reportId, token, Map.of("action", action));
    }

    private boolean hidden(UUID postId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("select hidden_at is not null from post where id = ?",
                Boolean.class, postId));
    }

    /** Dòng họ: Chi 1 (con: Chi 1A), Chi 2; báo cáo ở chi 1A (bài và bình luận), chi 2, toàn dòng họ. */
    private record Setup(UUID familyId, String head, String chi1Admin, UUID post1a, UUID post2, UUID postFamily,
                         UUID report1a, UUID reportComment, UUID report2, UUID reportFamily) {
    }

    private Setup setup(String name) throws Exception {
        String head = token(newUser("Trưởng họ " + name));
        UUID familyId = UUID.fromString(body(send(HttpMethod.POST, "/api/v1/families", head, Map.of("name", name)))
                .at("/data/id").asText());
        UUID chi1 = branch(head, familyId, "Chi 1", null);
        UUID chi1a = branch(head, familyId, "Chi 1A", chi1);
        UUID chi2 = branch(head, familyId, "Chi 2", null);
        String chi1Admin = joined(familyId, chi1, "BRANCH_ADMIN");
        UUID post1a = post(head, chi1a, "Bài ở chi 1A");
        UUID post2 = post(head, chi2, "Bài ở chi 2");
        UUID postFamily = post(head, null, "Bài toàn dòng họ");
        UUID comment = createdId(send(HttpMethod.POST, "/api/v1/posts/" + post1a + "/comments", head,
                Map.of("content", "Bình luận ở chi 1A")));
        // Người báo cáo: thành viên không gán chi chỉ xem được nội dung toàn dòng họ, nên dùng tài khoản ở từng chi.
        String member1a = joined(familyId, chi1a, "MEMBER");
        String member2 = joined(familyId, chi2, "MEMBER");
        String memberFamily = joined(familyId, null, "MEMBER");
        return new Setup(familyId, head, chi1Admin, post1a, post2, postFamily,
                report(member1a, "POST", post1a), report(member1a, "COMMENT", comment),
                report(member2, "POST", post2), report(memberFamily, "POST", postFamily));
    }

    @Test
    void headSeesWholeFamilyAndBranchAdminOnlyOwnBranchAndChildren() throws Exception {
        Setup s = setup("Dòng họ Phạm vi");
        Setup other = setup("Dòng họ Khác");

        MockHttpServletResponse headList = send(HttpMethod.GET, URL + "?size=100", s.head(), null);
        assertThat(headList.getStatus()).isEqualTo(200);
        assertThat(body(headList).at("/success").asBoolean()).isTrue();
        assertThat(body(headList).at("/meta/total").asLong()).isEqualTo(4);
        assertThat(headList.getContentAsString()).contains(s.report1a().toString(), s.reportComment().toString(),
                s.report2().toString(), s.reportFamily().toString()).doesNotContain(other.report1a().toString());
        assertThat(body(headList).at("/data/0/familyName").isMissingNode()).isTrue();

        MockHttpServletResponse branchList = send(HttpMethod.GET, URL + "?size=100", s.chi1Admin(), null);
        assertThat(branchList.getStatus()).isEqualTo(200);
        assertThat(body(branchList).at("/meta/total").asLong()).isEqualTo(2);
        assertThat(branchList.getContentAsString()).contains(s.report1a().toString(), s.reportComment().toString())
                .doesNotContain(s.report2().toString(), s.reportFamily().toString(), other.report1a().toString());
        assertThat(body(send(HttpMethod.GET, URL + "?targetType=COMMENT", s.chi1Admin(), null)).at("/meta/total")
                .asLong()).isEqualTo(1);

        // Ngoài phạm vi trả 404 (chống IDOR), trạng thái báo cáo không đổi.
        assertThat(code(review(s.chi1Admin(), s.report2(), "DISMISS"))).isEqualTo("NOT_FOUND_001");
        assertThat(code(review(s.chi1Admin(), s.reportFamily(), "HIDE_CONTENT"))).isEqualTo("NOT_FOUND_001");
        assertThat(code(review(s.chi1Admin(), other.report1a(), "DISMISS"))).isEqualTo("NOT_FOUND_001");
        assertThat(code(review(s.head(), other.report1a(), "DISMISS"))).isEqualTo("NOT_FOUND_001");
        assertThat(review(s.head(), UUID.randomUUID(), "DISMISS").getStatus()).isEqualTo(404);
        assertThat(jdbc.queryForObject("select status from content_report where id = ?", String.class, s.report2()))
                .isEqualTo("PENDING");

        assertThat(send(HttpMethod.GET, URL + "?size=101", s.head(), null).getStatus()).isEqualTo(400);
        assertThat(send(HttpMethod.GET, URL + "?sort=reason,asc", s.head(), null).getStatus()).isEqualTo(400);
    }

    @Test
    void onlyVerifiedBranchAdminCanUseScopedEndpoints() throws Exception {
        Setup s = setup("Dòng họ Quyền");
        String member = joined(s.familyId(), null, "MEMBER");
        String unverified = token(newUser("Chưa duyệt"));
        String systemAdminEmail = newUser("Quản trị");
        jdbc.update("insert into user_role(user_id, role_id) select ?, id from role where code = 'SYSTEM_ADMIN'",
                userId(systemAdminEmail));
        String systemAdmin = token(systemAdminEmail);

        assertThat(send(HttpMethod.GET, URL, null, null).getStatus()).isEqualTo(401);
        assertThat(code(send(HttpMethod.GET, URL, member, null))).isEqualTo("PERM_001");
        assertThat(code(send(HttpMethod.GET, URL, unverified, null))).isEqualTo("PERM_002");
        assertThat(code(send(HttpMethod.GET, URL, systemAdmin, null))).isEqualTo("PERM_001");
        assertThat(code(review(member, s.report1a(), "HIDE_CONTENT"))).isEqualTo("PERM_001");
        assertThat(code(review(unverified, s.report1a(), "HIDE_CONTENT"))).isEqualTo("PERM_002");
        assertThat(code(review(systemAdmin, s.report1a(), "HIDE_CONTENT"))).isEqualTo("PERM_001");
        assertThat(code(send(HttpMethod.PATCH, URL + "/" + s.report1a(), s.head(), Map.of()))).isEqualTo("VALID_001");
        assertThat(hidden(s.post1a())).isFalse();
    }

    @Test
    void branchAdminHidesDismissesAndRestoresInScope() throws Exception {
        Setup s = setup("Dòng họ Xử lý");
        UUID chi1AdminId = jdbc.queryForObject("select user_id from member_verification where family_id = ? "
                + "and branch_id is not null and role = 'BRANCH_ADMIN'", UUID.class, s.familyId());

        MockHttpServletResponse hiddenRes = review(s.chi1Admin(), s.report1a(), "HIDE_CONTENT");
        assertThat(hiddenRes.getStatus()).isEqualTo(200);
        assertThat(body(hiddenRes).at("/data/status").asText()).isEqualTo("HIDDEN");
        assertThat(body(hiddenRes).at("/data/contentOwnerName").asText()).startsWith("Trưởng họ");
        assertThat(hidden(s.post1a())).isTrue();
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'CONTENT_HIDDEN' "
                + "and target_id = ? and actor_user_id = ?", Long.class, s.post1a(), chi1AdminId)).isEqualTo(1);
        assertThat(code(review(s.chi1Admin(), s.report1a(), "DISMISS"))).isEqualTo("ADM_002");
        assertThat(body(send(HttpMethod.GET, URL + "?status=HIDDEN", s.chi1Admin(), null)).at("/meta/total").asLong())
                .isEqualTo(1);

        MockHttpServletResponse restored = review(s.chi1Admin(), s.report1a(), "RESTORE_CONTENT");
        assertThat(restored.getStatus()).isEqualTo(200);
        assertThat(body(restored).at("/data/status").asText()).isEqualTo("DISMISSED");
        assertThat(hidden(s.post1a())).isFalse();

        MockHttpServletResponse dismissed = review(s.chi1Admin(), s.reportComment(), "DISMISS");
        assertThat(dismissed.getStatus()).isEqualTo(200);
        assertThat(body(dismissed).at("/data/status").asText()).isEqualTo("DISMISSED");
        assertThat(code(review(s.chi1Admin(), s.reportComment(), "RESTORE_CONTENT"))).isEqualTo("ADM_002");
    }

    @Test
    void headCannotRestoreContentHiddenBySystemAdmin() throws Exception {
        Setup s = setup("Dòng họ Khôi phục");
        String adminEmail = newUser("Quản trị");
        jdbc.update("insert into user_role(user_id, role_id) select ?, id from role where code = 'SYSTEM_ADMIN'",
                userId(adminEmail));
        String admin = token(adminEmail);

        // Trang quản trị giữ nguyên hành vi.
        assertThat(review(admin, s.report2(), "HIDE_CONTENT").getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.PATCH, "/api/v1/admin/content-reports/" + s.report2(), admin,
                Map.of("action", "HIDE_CONTENT")).getStatus()).isEqualTo(200);
        assertThat(hidden(s.post2())).isTrue();

        MockHttpServletResponse blocked = review(s.head(), s.report2(), "RESTORE_CONTENT");
        assertThat(blocked.getStatus()).isEqualTo(409);
        assertThat(code(blocked)).isEqualTo("ADM_002");
        assertThat(hidden(s.post2())).isTrue();

        // Nội dung trưởng họ tự ẩn thì khôi phục được.
        assertThat(review(s.head(), s.reportFamily(), "HIDE_CONTENT").getStatus()).isEqualTo(200);
        assertThat(review(s.head(), s.reportFamily(), "RESTORE_CONTENT").getStatus()).isEqualTo(200);
        assertThat(hidden(s.postFamily())).isFalse();

        assertThat(send(HttpMethod.PATCH, "/api/v1/admin/content-reports/" + s.report2(), admin,
                Map.of("action", "RESTORE_CONTENT")).getStatus()).isEqualTo(200);
        assertThat(hidden(s.post2())).isFalse();
    }
}
