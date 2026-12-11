package com.familyconnect.modules.ai.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.familyconnect.modules.ai.dto.ChatResponse.SourceReference;
import com.familyconnect.modules.genealogy.api.GenealogyQuery;
import com.familyconnect.modules.genealogy.api.GenealogyQuery.DirectoryPerson;

import java.text.Normalizer;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * BR-AI-18 (SCRUM-133): câu hỏi thống kê về thành viên (đếm, liệt kê, lớn/nhỏ tuổi nhất) được trả lời bằng dữ liệu
 * gia phả có cấu trúc. LLM chỉ chuyển câu hỏi thành {@link Query} trong danh sách bộ lọc cho phép; máy chủ tự đếm và
 * dựng câu trả lời, nên con số không do LLM sinh ra.
 */
final class PersonStats {

    enum Intent { COUNT, LIST, OLDEST, YOUNGEST }

    record Query(Intent intent, Boolean deceased, String gender, String province, Integer generation,
                 Integer bornFrom, Integer bornTo) {
        boolean hasFilter() {
            return deceased != null || gender != null || province != null || generation != null
                    || bornFrom != null || bornTo != null;
        }
    }

    record Answer(String text, List<SourceReference> sources) {
    }

    private static final int MAX_NAMES = 30;
    private static final int MAX_SOURCES = 10;

    /** Câu hỏi tổng số thành viên viết rõ ràng: trả lời ngay, không gọi LLM. Có điều kiện lọc thì không khớp. */
    private static final Pattern PLAIN_TOTAL = Pattern.compile(
            "^(?:(?:ca )?(?:gia dinh|dong ho|gia pha|ho|nha minh)(?: (?:minh|nha minh|chung ta|toi))?"
                    + " (?:hien |hien nay |hien tai )?(?:co )?(?:tat ca |tong cong )?(?:may|bao nhieu) (?:thanh vien|nguoi)"
                    + "(?: (?:tat ca|ca thay|hien nay|hien tai|vay))?"
                    + "|(?:co )?(?:may|bao nhieu) (?:thanh vien|nguoi) trong (?:gia dinh|dong ho|gia pha|ho|nha minh))$");

    /** Dấu hiệu câu hỏi tổng hợp; chỉ những câu này mới được gửi kèm lựa chọn trả về truy vấn có cấu trúc. */
    private static final Pattern AGGREGATE = Pattern.compile(
            "(?<![a-z])(?:bao nhieu(?! (?:tuoi|nam|ngay|thang|lau|gio)(?![a-z]))|may nguoi|may thanh vien"
                    + "|co may(?! (?:tuoi|ngay|nam|thang|gio)(?![a-z]))|liet ke|danh sach|nhung ai|nhung nguoi nao|tong so"
                    + "|(?:lon tuoi|nhieu tuoi|it tuoi|tre|gia|sinh som|sinh muon) nhat)(?![a-z])");

    /** Từ khóa rõ nghĩa trên câu hỏi còn dấu; "nam" viết thường để không nhầm "Nam Định", "năm". */
    private static final Pattern MALE = Pattern.compile("(?<!\\p{L})(?:nam|đàn ông|con trai|nam giới)(?!\\p{L})");
    private static final Pattern FEMALE = Pattern.compile("(?<!\\p{L})(?:nữ|phụ nữ|đàn bà|con gái|nữ giới)(?!\\p{L})",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern DEAD = Pattern.compile("(?<!\\p{L})(?:đã mất|qua đời|đã chết|đã khuất|quá cố)(?!\\p{L})",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern ALIVE = Pattern.compile("(?<!\\p{L})(?:còn sống|còn tại thế)(?!\\p{L})",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** "Trong họ có bao nhiêu trẻ dưới 16 tuổi?": máy chủ đếm từ danh sách trẻ, không gọi LLM. */
    private static final Pattern MINORS = Pattern.compile("(?<![a-z])(?:duoi (?:16|muoi sau) tuoi|tre em|tre con|tre nho"
            + "|chua du 16|under 16)(?![a-z])");
    private static final Pattern COUNT_OR_LIST = Pattern.compile("(?<![a-z])(?:bao nhieu|may|dem|tong so|liet ke|danh sach"
            + "|nhung ai|nhung nguoi nao|la ai|how many)(?![a-z])");
    private static final Pattern LIST_REQUEST = Pattern.compile("(?<![a-z])(?:liet ke|danh sach|nhung ai|nhung nguoi nao|la ai"
            + "|ten)(?![a-z])");

    private PersonStats() {
    }

    private static final Pattern MINOR_EXTRA_FILTER = Pattern.compile("(?<![0-9])(?:19|20)[0-9]{2}(?![0-9])"
            + "|(?<![a-z])(?:trai|gai|boys?|girls?|(?:nguoi|be|tre em|tre) (?:nam|nu))(?![a-z])");

    static boolean asksMinorCount(String normalized) {
        // M4: có thêm điều kiện (năm, đời, giới; nguồn khác và tỉnh kiểm ở ChatService) thì không phải câu đếm trẻ của cả họ.
        return MINORS.matcher(normalized).find() && COUNT_OR_LIST.matcher(normalized).find()
                && !MINOR_EXTRA_FILTER.matcher(normalized).find()
                && !GENERATION.matcher(normalized).find();
    }

    /**
     * Đếm trẻ dưới 16 tuổi; câu liệt kê thì nêu họ tên, không kèm năm sinh hay tuổi. "Dưới 16" là lọc theo năm sinh nên
     * theo cùng quy tắc với bộ lọc năm sinh (quyết định của người dùng, vòng 2).
     */
    static String minorCount(int minors, List<String> names, String normalized) {
        String text = "Gia phả có " + minors + " thành viên dưới 16 tuổi";
        if (!LIST_REQUEST.matcher(normalized).find() || names.isEmpty()) return text + ".";
        return text + ": " + String.join(", ", names) + ". Không cung cấp năm sinh, tuổi của trẻ dưới 16 tuổi.";
    }

    // --- Điều kiện lọc máy chủ tự đọc từ câu hỏi (dự phòng khi LLM bỏ sót hoặc trả "không tìm thấy") ---
    private static final String Y = "((?:19|20)\\d{2})";
    private static final Pattern YEAR_RANGE = Pattern.compile("(?<![a-z])(?:tu|giua|trong khoang|khoang)(?: nam)? " + Y
            + "(?: (?:den|toi|va)(?: nam)? | ?- ?)" + Y + "(?![0-9])");
    private static final Pattern DECADE = Pattern.compile("(?<![a-z])(?:thap nien|nhung nam|thap ky)(?: nam)? ((?:19|20)\\d)0(?![0-9])");
    private static final Pattern BEFORE = Pattern.compile("(?<![a-z])truoc(?: nam)? " + Y + "(?![0-9])");
    private static final Pattern AFTER = Pattern.compile("(?<![a-z])sau(?: nam)? " + Y + "(?![0-9])");
    private static final Pattern FROM = Pattern.compile("(?<![a-z])tu(?: nam)? " + Y + "(?![0-9])|" + Y + " (?:tro ve sau|tro di|tro len|tro lai day|ve sau|do lai|den nay)(?![a-z])");
    private static final Pattern UNTIL = Pattern.compile(Y + " (?:tro ve truoc|ve truoc|do ve truoc)(?![a-z])");
    private static final Pattern EXACT = Pattern.compile("(?<![a-z])sinh(?: vao)?(?: nam)? " + Y + "(?![0-9])");
    private static final Pattern GENERATION = Pattern.compile("(?<![a-z])doi(?: thu)? (\\d{1,2})(?![0-9])");
    private static final Pattern OLDEST_Q = Pattern.compile("(?<![a-z])(?:lon tuoi|nhieu tuoi|gia|sinh som) nhat(?![a-z])");
    private static final Pattern YOUNGEST_Q = Pattern.compile("(?<![a-z])(?:tre tuoi|tre|it tuoi|nho tuoi|sinh muon) nhat(?![a-z])");
    private static final Pattern COUNT_Q = Pattern.compile("(?<![a-z])(?:bao nhieu|may nguoi|may thanh vien|co may|tong so|dem)(?![a-z])");
    private static final Pattern LIST_Q = Pattern.compile("(?<![a-z])(?:liet ke|danh sach|nhung ai|nhung nguoi nao|nguoi nao"
            + "|la ai|ke ten|gom nhung ai|(?:be|chau|tre|tre em|em be|tre con|nguoi) nao|nhung (?:be|chau|tre|em be))(?![a-z])|^ai |(?<![a-z])ai (?:sinh|song|dang|thuoc|da|con|la)(?![a-z])");
    /** Điều kiện ngoài danh sách cho phép (nghề, quê, sự kiện, tiền...): không tự đọc, để LLM quyết. */
    private static final Pattern OUTSIDE = Pattern.compile("(?<![a-z])(?:lam|nghe|nghe nghiep|cong viec|tham du|tien|quy"
            + "|su kien|bai dang|bai viet|cau chuyen|tai lieu|hoc|giai|bac si|ky su|giao vien|que|nguyen quan|an tang|mo"
            + "|chon cat|(?<!lon |nhieu |it |nho |tre )tuoi)(?![a-z])");

    /**
     * Truy vấn đọc trực tiếp từ câu hỏi khi mọi điều kiện đều thuộc danh sách cho phép: giới tính, còn sống/đã mất,
     * tỉnh/thành đang sống (chỉ tỉnh có trong gia phả), đời, khoảng năm sinh. Không chắc thì trả null.
     */
    static Query localQuery(String normalized, String question, Collection<String> provinces) {
        if (OUTSIDE.matcher(normalized).find()) return null;
        Intent intent = OLDEST_Q.matcher(normalized).find() ? Intent.OLDEST : YOUNGEST_Q.matcher(normalized).find()
                ? Intent.YOUNGEST : COUNT_Q.matcher(normalized).find() ? Intent.COUNT
                : LIST_Q.matcher(normalized).find() ? Intent.LIST : null;
        if (intent == null) return null;
        // Câu không dấu: "nam" có thể là "năm", nên không tự đọc giới tính.
        boolean plain = question.chars().allMatch(c -> c < 128);
        Query base = reconcile(new Query(intent, null, null, null, null, null, null), plain ? "" : question);
        String province = provinceIn(normalized, provinces);
        java.util.regex.Matcher g = GENERATION.matcher(normalized);
        Integer generation = g.find() ? Integer.valueOf(g.group(1)) : null;
        Integer from = null, to = null;
        java.util.regex.Matcher m;
        if ((m = YEAR_RANGE.matcher(normalized)).find()) {
            from = Integer.valueOf(m.group(1)); to = Integer.valueOf(m.group(2));
        } else if ((m = DECADE.matcher(normalized)).find()) {
            from = Integer.valueOf(m.group(1) + "0"); to = from + 9;
        } else {
            if ((m = BEFORE.matcher(normalized)).find()) to = Integer.valueOf(m.group(1)) - 1;
            if ((m = AFTER.matcher(normalized)).find()) from = Integer.valueOf(m.group(1)) + 1;
            if (from == null && (m = FROM.matcher(normalized)).find()) from = Integer.valueOf(m.group(1) != null ? m.group(1) : m.group(2));
            if (to == null && (m = UNTIL.matcher(normalized)).find()) to = Integer.valueOf(m.group(1));
            if (from == null && to == null && (m = EXACT.matcher(normalized)).find()) from = to = Integer.valueOf(m.group(1));
        }
        if (from != null && to != null && from > to) return null;
        Query q = new Query(intent, base.deceased(), base.gender(), province, generation, from, to);
        return q.hasFilter() ? q : null;
    }

    /**
     * L7: tỉnh do LLM trả chỉ nhận khi khớp một tỉnh có trong gia phả (đổi về đúng tên trong gia phả); không khớp thì
     * bỏ cả truy vấn để không chép chữ tùy ý của LLM vào câu trả lời do máy chủ dựng.
     */
    static Query onlyKnownProvince(Query q, Collection<String> provinces) {
        if (q == null || q.province() == null) return q;
        String known = provinceIn(normalize(q.province()), provinces);
        return known == null ? null : new Query(q.intent(), q.deceased(), q.gender(), known, q.generation(), q.bornFrom(), q.bornTo());
    }

    /** Điền bộ lọc LLM bỏ trống bằng điều kiện máy chủ đọc được; không ghi đè giá trị LLM đã điền. */
    static Query merge(Query llm, Query local) {
        if (llm == null || local == null) return llm;
        return new Query(llm.intent(), llm.deceased() != null ? llm.deceased() : local.deceased(),
                llm.gender() != null ? llm.gender() : local.gender(),
                llm.province() != null ? llm.province() : local.province(),
                llm.generation() != null ? llm.generation() : local.generation(),
                llm.bornFrom() != null || llm.bornTo() != null ? llm.bornFrom() : local.bornFrom(),
                llm.bornFrom() != null || llm.bornTo() != null ? llm.bornTo() : local.bornTo());
    }

    /** Cách viết tiếng Anh/viết liền của tỉnh ("Hanoi", "Danang", "Saigon", "HCMC") đổi về tên không dấu trong gia phả. */
    private static final Map<Pattern, String> PLACE_ALIASES = Map.of(
            Pattern.compile("(?<![a-z])hanoi(?![a-z])"), "ha noi",
            Pattern.compile("(?<![a-z])danang(?![a-z])"), "da nang",
            Pattern.compile("(?<![a-z])(?:saigon|sai gon|hcmc|tp hcm|hcm)(?![a-z])"), "ho chi minh",
            Pattern.compile("(?<![a-z])haiphong(?![a-z])"), "hai phong");

    /** Tỉnh duy nhất trong gia phả được nêu trong câu (đã bỏ dấu); không có hoặc nhiều tỉnh thì null. */
    static String provinceIn(String normalized, Collection<String> provinces) {
        String text = normalized;
        for (Map.Entry<Pattern, String> alias : PLACE_ALIASES.entrySet()) text = alias.getKey().matcher(text).replaceAll(alias.getValue());
        String q = text;
        List<String> places = provinces.stream().filter(p -> {
            String place = place(p);
            return !place.isEmpty() && Pattern.compile("(?<![a-z])" + Pattern.quote(place) + "(?![a-z])").matcher(q).find();
        }).distinct().toList();
        return places.size() == 1 ? places.get(0) : null;
    }

    /** Tên tỉnh để so khớp: bỏ dấu, bỏ tiền tố "TP.", "thành phố", "tỉnh". */
    static String place(String province) {
        return normalize(province).replaceFirst("^(?:tp|thanh pho|tinh) ", "");
    }

    /**
     * LLM đôi khi bỏ sót bộ lọc (đánh giá 21/11/2026: "người nam" ra tổng số). Câu hỏi có từ khóa rõ nghĩa mà truy vấn
     * để trống thì máy chủ tự điền; không bao giờ ghi đè giá trị LLM đã điền.
     */
    static Query reconcile(Query q, String question) {
        if (q == null || question == null) return q;
        String gender = q.gender();
        if (gender == null) {
            boolean male = MALE.matcher(question).find(), female = FEMALE.matcher(question).find();
            if (male != female) gender = male ? "MALE" : "FEMALE";
        }
        Boolean deceased = q.deceased();
        if (deceased == null) {
            boolean dead = DEAD.matcher(question).find(), alive = ALIVE.matcher(question).find();
            if (dead != alive) deceased = dead;
        }
        return new Query(q.intent(), deceased, gender, q.province(), q.generation(), q.bornFrom(), q.bornTo());
    }

    /** Chữ thường, bỏ dấu, gộp khoảng trắng, bỏ dấu câu cuối: khóa so khớp và khóa bộ nhớ đệm. */
    static String normalize(String text) {
        String plain = Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").replace('đ', 'd').replace('Đ', 'D').toLowerCase(Locale.ROOT);
        return plain.replaceAll("[?!.,;:]+", " ").replaceAll("\\s+", " ").trim();
    }

    static Query fastPath(String normalized) {
        return PLAIN_TOTAL.matcher(normalized).matches()
                ? new Query(Intent.COUNT, null, null, null, null, null, null) : null;
    }

    static boolean looksAggregate(String normalized) {
        return AGGREGATE.matcher(normalized).find();
    }

    /** Schema JSON ép Gemini trả về (responseSchema): hoặc câu trả lời từ ngữ cảnh, hoặc truy vấn có cấu trúc. */
    static Map<String, Object> responseSchema() {
        return Map.of("type", "OBJECT",
                "properties", Map.of(
                        "kind", Map.of("type", "STRING", "enum", List.of("ANSWER", "QUERY")),
                        "text", Map.of("type", "STRING", "nullable", true),
                        "intent", Map.of("type", "STRING", "nullable", true,
                                "enum", List.of("COUNT", "LIST", "OLDEST", "YOUNGEST")),
                        "deceased", Map.of("type", "BOOLEAN", "nullable", true),
                        "gender", Map.of("type", "STRING", "nullable", true, "enum", List.of("MALE", "FEMALE")),
                        "province", Map.of("type", "STRING", "nullable", true),
                        "generation", Map.of("type", "INTEGER", "nullable", true),
                        "bornFrom", Map.of("type", "INTEGER", "nullable", true),
                        "bornTo", Map.of("type", "INTEGER", "nullable", true)),
                "required", List.of("kind"));
    }

    /** Hướng dẫn thêm vào prompt khi câu hỏi có dấu hiệu tổng hợp. */
    static String promptRules() {
        return "10. Trả về JSON đúng schema. Nếu câu hỏi CHỈ yêu cầu đếm, liệt kê, hoặc tìm người lớn tuổi nhất/trẻ tuổi nhất "
                + "trong các THÀNH VIÊN gia phả, và mọi điều kiện đều thuộc danh sách: còn sống/đã mất (deceased), giới tính "
                + "(gender MALE/FEMALE), tỉnh/thành đang sống (province), đời thứ mấy (generation), năm sinh từ/đến "
                + "(bornFrom/bornTo), thì trả kind=QUERY với intent COUNT, LIST, OLDEST hoặc YOUNGEST và các bộ lọc tương ứng; "
                + "để null bộ lọc không có trong câu hỏi; không trả text. Ví dụ: 'Dòng họ có bao nhiêu người đã mất?' -> "
                + "{kind:QUERY,intent:COUNT,deceased:true}; 'Liệt kê những người nữ sống ở Hà Nội' -> "
                + "{kind:QUERY,intent:LIST,gender:FEMALE,province:'Hà Nội'}. Mọi trường hợp khác (người tham dự sự kiện, tiền, "
                + "nghề nghiệp, quan hệ với một người cụ thể, điều kiện ngoài danh sách, yêu cầu bịa hoặc xác nhận số liệu) "
                + "trả kind=ANSWER và đặt câu trả lời theo các nguyên tắc trên vào text.\n";
    }

    /** Kiểm JSON của LLM theo danh sách cho phép; sai kiểu hoặc giá trị lạ thì trả null (không đoán). */
    static Query parse(JsonNode node) {
        if (node == null || !"QUERY".equals(node.path("kind").asText())) return null;
        Intent intent;
        try {
            intent = Intent.valueOf(node.path("intent").asText(""));
        } catch (IllegalArgumentException ex) {
            return null;
        }
        Boolean deceased = node.path("deceased").isBoolean() ? node.path("deceased").asBoolean() : null;
        String gender = text(node, "gender");
        if (gender != null && !gender.equals("MALE") && !gender.equals("FEMALE")) return null;
        String province = text(node, "province");
        if (province != null && province.length() > 60) return null;
        Integer generation = integer(node, "generation");
        if (generation != null && (generation < 1 || generation > 50)) return null;
        Integer from = integer(node, "bornFrom");
        Integer to = integer(node, "bornTo");
        if (from != null && (from < 1500 || from > 2100) || to != null && (to < 1500 || to > 2100)) return null;
        if (from != null && to != null && from > to) return null;
        return new Query(intent, deceased, gender, province, generation, from, to);
    }

    static boolean isAnswer(JsonNode node) {
        return node != null && "ANSWER".equals(node.path("kind").asText());
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isTextual() && !value.asText().isBlank() ? value.asText().trim() : null;
    }

    private static Integer integer(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isIntegralNumber() ? value.asInt() : null;
    }

    /**
     * Chạy truy vấn trên toàn bộ thành viên của gia đình (đã xóa mềm thì không có). Đếm tính cả trẻ em. Danh sách và
     * người trẻ nhất nêu tên trẻ dưới 16 tuổi nhưng không kèm năm sinh của trẻ; riêng truy vấn lọc theo tỉnh/thành thì
     * trẻ chỉ được đếm, không nêu tên (tên kèm điều kiện lọc sẽ cho biết nơi ở của trẻ). Quyết định của người dùng
     * 06/12/2026, thay cho quy tắc cũ "không nêu tên trẻ".
     */
    static Answer answer(GenealogyQuery genealogy, UUID familyId, LocalDate today, Collection<UUID> hiddenMinors,
                         Query query) {
        List<DirectoryPerson> matched = new ArrayList<>();
        int page = 0;
        GenealogyQuery.DirectoryPage result;
        do {
            result = genealogy.searchDirectoryPeople(familyId, null, null, null, today, null,
                    false, "fullName", true, page++, 100);
            result.people().stream().filter(p -> matches(p, query)).forEach(matched::add);
        } while (!result.people().isEmpty() && (long) page * 100 < result.total());

        String scope = describe(query);
        boolean nameMinors = query.province() == null;
        List<DirectoryPerson> named = nameMinors ? matched
                : matched.stream().filter(p -> !hiddenMinors.contains(p.id())).toList();
        int hidden = matched.size() - named.size();
        return switch (query.intent()) {
            case COUNT -> new Answer(query.hasFilter()
                    ? "Gia phả có " + matched.size() + " người" + scope + "."
                    : "Gia phả của dòng họ hiện có " + matched.size() + " thành viên.", List.of());
            case LIST -> list(named, hidden, scope, hiddenMinors);
            case OLDEST, YOUNGEST -> extreme(named, query.intent() == Intent.OLDEST, hidden, scope, hiddenMinors);
        };
    }

    private static Answer list(List<DirectoryPerson> named, int hidden, String scope, Collection<UUID> minors) {
        if (named.isEmpty() && hidden == 0) return new Answer("Gia phả không có người nào" + scope + ".", List.of());
        String names = named.stream().limit(MAX_NAMES).map(p -> label(p, minors)).reduce((a, b) -> a + ", " + b).orElse("");
        StringBuilder text = new StringBuilder("Có ").append(named.size() + hidden).append(" người").append(scope);
        if (!names.isEmpty()) text.append(": ").append(names);
        if (named.size() > MAX_NAMES) text.append(" và ").append(named.size() - MAX_NAMES).append(" người khác");
        text.append(".");
        if (hidden > 0) text.append(" Không hiển thị tên ").append(hidden).append(" trẻ dưới 16 tuổi.");
        return new Answer(text.toString(), sources(named.stream().filter(p -> !minors.contains(p.id())).toList()));
    }

    private static Answer extreme(List<DirectoryPerson> named, boolean oldest, int hidden, String scope,
                                  Collection<UUID> minors) {
        List<DirectoryPerson> known = named.stream().filter(p -> year(p) != null).toList();
        if (known.isEmpty()) return new Answer(ChatService.NOT_FOUND, List.of());
        Comparator<DirectoryPerson> byBirth = Comparator.comparing(PersonStats::birthKey);
        DirectoryPerson pick = oldest ? known.stream().min(byBirth).orElseThrow() : known.stream().max(byBirth).orElseThrow();
        String text = "Người " + (oldest ? "lớn tuổi nhất" : "trẻ tuổi nhất") + scope + " là " + label(pick, minors) + ".";
        if (!oldest && hidden > 0) text += " Không tính trẻ dưới 16 tuổi.";
        // Hồ sơ của trẻ không có trong chỉ mục AI nên không dẫn nguồn.
        return new Answer(text, minors.contains(pick.id()) ? List.of() : List.of(new SourceReference("PERSON", pick.id())));
    }

    private static boolean matches(DirectoryPerson p, Query q) {
        if (q.deceased() != null && p.deceased() != q.deceased()) return false;
        if (q.gender() != null && !q.gender().equals(p.gender())) return false;
        if (q.generation() != null && !q.generation().equals(p.generation())) return false;
        if (q.province() != null && (p.currentProvince() == null
                || !place(p.currentProvince()).contains(place(q.province())))) return false;
        Integer year = year(p);
        if ((q.bornFrom() != null || q.bornTo() != null) && year == null) return false;
        if (q.bornFrom() != null && year < q.bornFrom()) return false;
        return q.bornTo() == null || year <= q.bornTo();
    }

    private static String describe(Query q) {
        StringBuilder s = new StringBuilder();
        if (q.gender() != null) s.append(q.gender().equals("MALE") ? " là nam" : " là nữ");
        if (Boolean.TRUE.equals(q.deceased())) s.append(" đã mất");
        if (Boolean.FALSE.equals(q.deceased())) s.append(" còn sống");
        if (q.province() != null) s.append(" đang sống ở ").append(q.province());
        if (q.generation() != null) s.append(" thuộc đời thứ ").append(q.generation());
        if (q.bornFrom() != null && q.bornTo() != null) {
            s.append(q.bornFrom().equals(q.bornTo()) ? " sinh năm " + q.bornFrom()
                    : " sinh từ năm " + q.bornFrom() + " đến " + q.bornTo());
        } else if (q.bornFrom() != null) s.append(" sinh từ năm ").append(q.bornFrom()).append(" trở về sau");
        else if (q.bornTo() != null) s.append(" sinh từ năm ").append(q.bornTo()).append(" trở về trước");
        return s.toString();
    }

    private static Integer year(DirectoryPerson p) {
        return p.birthDate() != null ? Integer.valueOf(p.birthDate().getYear()) : p.birthYear();
    }

    private static LocalDate birthKey(DirectoryPerson p) {
        return p.birthDate() != null ? p.birthDate() : LocalDate.of(p.birthYear(), 7, 1);
    }

    /** Trẻ dưới 16 tuổi chỉ nêu họ tên, không kèm năm sinh. */
    private static String label(DirectoryPerson p, Collection<UUID> minors) {
        Integer year = minors.contains(p.id()) ? null : year(p);
        return year == null ? p.fullName() : p.fullName() + " (sinh năm " + year + ")";
    }

    private static List<SourceReference> sources(List<DirectoryPerson> people) {
        return people.stream().limit(MAX_SOURCES).map(p -> new SourceReference("PERSON", p.id())).toList();
    }
}
