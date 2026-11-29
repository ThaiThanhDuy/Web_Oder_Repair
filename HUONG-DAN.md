# HƯỚNG DẪN SỬ DỤNG BỘ KHUNG CLAUDE CODE
### 3 model · 7 agent · 10 lệnh

> Mục tiêu: để Haiku, Sonnet và Opus **phối hợp như một team**, mỗi model làm đúng phần việc của mình, ít tốn token mà vẫn ra sản phẩm chất lượng.

---

## MỤC LỤC

1. [Ý tưởng cốt lõi](#1-ý-tưởng-cốt-lõi)
2. [Cài đặt](#2-cài-đặt)
3. [Cấu trúc thư mục](#3-cấu-trúc-thư-mục)
4. [Team agent](#4-team-agent)
5. [Chi tiết 10 lệnh](#5-chi-tiết-10-lệnh)
6. [Các tình huống thực tế](#6-các-tình-huống-thực-tế)
7. [Lệnh có sẵn của Claude Code nên biết](#7-lệnh-có-sẵn-của-claude-code-nên-biết)
8. [Permission mode](#8-permission-mode)
9. [Tiết kiệm token và hạn mức gói Pro](#9-tiết-kiệm-token-và-hạn-mức-gói-pro)
10. [Tuỳ chỉnh](#10-tuỳ-chỉnh)
11. [Xử lý sự cố](#11-xử-lý-sự-cố)
12. [Câu hỏi thường gặp](#12-câu-hỏi-thường-gặp)
13. [Bảng tra nhanh](#13-bảng-tra-nhanh)

---

## 1. Ý tưởng cốt lõi

**Opus nghĩ, Sonnet làm, Haiku chạy việc vặt.**

- Bạn chỉ mở **1 phiên Claude Code** (chạy Sonnet). Phiên này là **người điều phối**: không tự đọc code mà giao việc cho các agent.
- Mỗi agent tự chạy với model riêng, làm xong trả về **4 dòng** (`STATUS / FILES / RESULT / NEXT`).
- Các agent **hiểu nhau qua file**, không qua hội thoại:
  - `CLAUDE.md`: luật chung, mọi agent đều đọc.
  - `docs/specs/<feature>.md`: hợp đồng cho từng feature.
  - `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PROGRESS.md`: bộ nhớ chung của dự án.
- Mọi feature và mọi lần sửa bug đều làm trên **nhánh riêng**. Không skill nào tự push, merge hay xoá nhánh.

```
Bạn ──► Phiên chính (Sonnet, điều phối)
            ├─ scout            (Haiku)  tìm code
            ├─ architect        (Opus)   viết spec
            ├─ implementer      (Sonnet) viết code
            ├─ verifier         (Haiku)  chạy lint/test/build
            ├─ test-designer    (Sonnet) bổ sung test
            ├─ reviewer         (Opus)   review diff
            └─ security-auditor (Opus)   audit bảo mật
```

---

## 2. Cài đặt

### 2.1. Yêu cầu
- Đã cài Claude Code và đăng nhập (gói Pro trở lên).
- Đã cài `git`.
- Muốn dùng `/pr` và `/release` (phần tạo GitHub release) thì cần GitHub CLI: cài `gh` rồi chạy `gh auth login`.

### 2.2. Dự án MỚI (thư mục trống)
1. Giải nén và chép **toàn bộ** nội dung vào thư mục dự án, kể cả thư mục ẩn `.claude/`.
2. Tạo `.gitignore` có dòng `.claude/settings.local.json`.
3. Mở terminal trong thư mục dự án và gõ `claude`.
4. Gõ `/kickoff <mô tả sản phẩm>` (xem [5.1](#51-kickoff)).

### 2.3. Dự án ĐÃ CÓ code
1. Tạo nhánh riêng: `git checkout -b chore/claude-onboard`.
2. Chép `.claude/`, `docs/`, `CLAUDE.md` và `HUONG-DAN.md` vào gốc repo.
   - Nếu repo **đã có** `CLAUDE.md`: đừng ghi đè. Hãy gộp các phần *Team*, *Workflows*, *Shared memory*, *Handoff format* và *Token rules* vào file cũ.
   - Nếu repo đã có `.claude/settings.json`: gộp các mục `allow`, `ask` và `deny`.
3. Gõ `claude`, rồi `/onboard` (xem [5.2](#52-onboard)).

### 2.4. Sau khi cài: thêm lệnh của dự án vào danh sách cho phép
Khi stack đã chốt, mở `.claude/settings.json` và thêm các lệnh test, lint, build của bạn vào `allow` để không bị hỏi xác nhận mỗi lần chạy. Ví dụ:
```json
"Bash(npm test *)", "Bash(npm run lint *)", "Bash(npm run build *)"
```
Python: `"Bash(pytest *)"`, `"Bash(ruff *)"`. Go: `"Bash(go test *)"`. Rust: `"Bash(cargo test *)"`, `"Bash(cargo clippy *)"`.

---

## 3. Cấu trúc thư mục

```
CLAUDE.md                     ← luật chung (giữ < 80 dòng, được nạp vào MỌI lượt)
HUONG-DAN.md                  ← file này
.claude/
  settings.json               ← model mặc định, mode, quyền allow/ask/deny
  agents/                     ← 7 agent
    scout.md  architect.md  implementer.md  verifier.md
    reviewer.md  test-designer.md  security-auditor.md
  skills/                     ← 10 lệnh /
    kickoff/  onboard/  feature/  fix/  continue/
    pr/  test-plan/  audit/  sync-docs/  release/
docs/
  ARCHITECTURE.md             ← bản đồ hệ thống (đọc khi cần)
  DECISIONS.md                ← nhật ký quyết định kiến trúc
  PROGRESS.md                 ← đang làm feature nào, task nào xong
  specs/_TEMPLATE.md          ← mẫu spec
  specs/<slug>.md             ← spec của từng feature hoặc bug
  security/audit-<ngày>.md    ← báo cáo audit bảo mật
<module>/CLAUDE.md            ← quy ước riêng từng module (do /onboard tạo)
```

**Thông tin được chia thành 3 tầng để tiết kiệm token:**

| Tầng | File | Khi nào được đọc |
|---|---|---|
| 1 | `CLAUDE.md` ở gốc | Tự động, mọi lượt. Vì vậy phải **ngắn** |
| 2 | `<module>/CLAUDE.md` | Khi Claude làm việc trong thư mục đó |
| 3 | `docs/ARCHITECTURE.md`, spec | Chỉ khi agent cần |

---

## 4. Team agent

| Agent | Model | Mode | Quyền | Việc làm |
|---|---|---|---|---|
| **Phiên chính** | Sonnet | Edit automatically | đầy đủ | Điều phối, không tự đọc code |
| **scout** | Haiku | Plan | chỉ đọc | Tìm file, symbol, cấu hình. Trả về danh sách `file:dòng` |
| **architect** | Opus | Edit automatically | chỉ ghi vào `docs/` (và `CLAUDE.md` khi chạy `/onboard`, `/sync-docs`) | Viết spec, ghi quyết định, chẩn đoán bug khó |
| **implementer** | Sonnet | Edit automatically | đọc, sửa, chạy lệnh | Mỗi lần **một task** hoặc **một bug**, kèm test. Có 3 chế độ: task, reproduce, fix |
| **verifier** | Haiku | theo phiên | đọc, chạy lệnh, **không sửa** | Chạy lint, type-check, test, build. Chỉ báo lỗi. Không chạy được kiểm tra nào thì báo `blocked` |
| **test-designer** | Sonnet | Edit automatically | chỉ ghi file test | Viết test plan, bổ sung test e2e, tích hợp, trường hợp biên |
| **reviewer** | Opus | Plan | chỉ đọc + git | Review `git diff BASE...HEAD` so với spec |
| **security-auditor** | Opus | theo phiên | đọc, chạy công cụ audit, chỉ ghi `docs/security/` | Threat model, dependency, secrets, code, cấu hình |

**Quy tắc chung của mọi agent:**
- Truyền **đường dẫn file**, không dán nội dung.
- Kết thúc bằng khối: `STATUS: done|blocked|failed / FILES / RESULT (≤3 dòng) / NEXT`.
- Implementer sửa 2 lần vẫn fail thì **dừng lại** và chuyển cho architect (Opus) chẩn đoán.
- Agent không gọi lồng agent khác (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH = 1`). Chỉ phiên chính điều phối.

---

## 5. Chi tiết 10 lệnh

> Tất cả lệnh đều đặt `disable-model-invocation: true`: **chỉ chạy khi bạn gõ**, Claude không tự kích hoạt.

### 5.1. `/kickoff`
**Dùng khi:** dự án trống, **chạy 1 lần duy nhất**.
**Cú pháp:** `/kickoff <mô tả sản phẩm>`
**Ví dụ:**
```
/kickoff app quản lý chi tiêu cá nhân, web + mobile, có đăng nhập Google
/kickoff REST API quản lý kho cho cửa hàng nhỏ, Python
```
**Các bước:**
1. Hỏi bạn tối đa 4 câu: nền tảng, ngôn ngữ/framework, database, nơi deploy.
2. Architect (Opus) viết `docs/specs/000-foundation.md`: stack, cấu trúc thư mục, công cụ test/lint, các task dựng nền.
3. **Dừng lại chờ bạn duyệt.**
4. Implementer và verifier dựng khung từng task. Task đầu tiên dựng công cụ test/lint và `.gitignore`; xong task này thì điền ngay *Commands* vào `CLAUDE.md`, trước khi chạy verifier.
5. Điền các mục *Stack*, *Structure* trong `CLAUDE.md`.
6. `git init` và commit đầu tiên `chore: project foundation`.

**Sau đó:** thêm lệnh test/lint vào `allow` ([2.4](#24-sau-khi-cài-thêm-lệnh-của-dự-án-vào-danh-sách-cho-phép)), rồi dùng `/feature`.

---

### 5.2. `/onboard`
**Dùng khi:** dự án **đã có code**, chạy 1 lần để Claude nắm được hệ thống. Chạy lại khi repo thay đổi quá nhiều; bình thường dùng `/sync-docs` là đủ.
**Cú pháp:** `/onboard [phạm vi]`
**Ví dụ:**
```
/onboard
/onboard backend only        ← repo lớn: chia nhỏ
/onboard apps/mobile
```
**Các bước:**
1. Phiên chính đọc README, manifest và CI, chia repo thành khoảng 8 khu vực.
2. **Mỗi khu vực một scout (Haiku), chạy song song**. Scout chỉ đọc và trả báo cáo về; phiên chính ghi vào `docs/onboarding/<khu-vực>.md`.
3. Verifier tìm và **chạy thử** các lệnh test, lint, build thật.
4. Architect (Opus) tổng hợp thành `ARCHITECTURE.md`, `DECISIONS.md` (đánh dấu "(inferred)") và `CLAUDE.md` cho từng module.
5. Điền `CLAUDE.md` gốc, chỉ ghi những lệnh đã chạy được.
6. Tóm tắt ≤15 dòng gửi bạn: bản đồ module, lệnh đã xác nhận, 5 rủi ro lớn nhất.
7. Bạn sửa chỗ sai, rồi commit `docs: onboard codebase for Claude`.

**⚠️ Nhớ làm:** kiểm tra kỹ các quyết định ghi **"(inferred)"**, vì đó là chỗ Claude đoán. Nếu test hiện tại đang fail, sửa hoặc ghi chú vào `CLAUDE.md` trước khi làm feature mới.

---

### 5.3. `/feature`
**Dùng khi:** thêm một tính năng mới, hoặc thay đổi hành vi của tính năng có sẵn.
**Cú pháp:** `/feature <mô tả>`
**Ví dụ:**
```
/feature quên mật khẩu, gửi link đặt lại qua email, hết hạn sau 15 phút
/feature xuất báo cáo chi tiêu theo tháng ra file CSV
/feature thêm dark mode cho toàn bộ app
```
**Các bước:**

| Bước | Ai làm | Việc |
|---|---|---|
| 0. Branch | Phiên chính | Tìm nhánh gốc (BASE), kiểm tra thay đổi chưa commit, `git pull --ff-only` nếu có remote, tạo nhánh `feat/<slug>` |
| 1. Scout | Haiku | Tìm code liên quan, liệt kê cái đã có và cái còn thiếu |
| 2. Spec | Opus | Viết `docs/specs/<slug>.md`. Thay đổi nhỏ (≤2 file, không đụng dữ liệu, API hay bảo mật) thì phiên chính tự viết spec 5 dòng |
| 3. Duyệt | **Bạn** | Đọc mục tiêu, quyết định, danh sách task (≤12 dòng). **Claude dừng lại chờ bạn.** Duyệt xong thì commit spec |
| 4. Build | Sonnet → Haiku | Mỗi task: implementer, rồi verifier. Fail thì sửa tối đa 2 lần; vẫn fail thì Opus chẩn đoán. Mỗi task xong là một commit |
| 4.5. Test | Sonnet | Feature không đơn giản: test-designer bổ sung test biên. Bug tìm được thì implementer sửa |
| 5. Review | Opus | Reviewer xem diff. Feature nhạy cảm (auth, thanh toán, dữ liệu người dùng, upload, tích hợp ngoài) thì chạy thêm security-auditor |
| 6. Xong | Phiên chính | Kiểm tra `git status` sạch, tóm tắt ≤5 dòng, gợi ý `/pr` và `/clear` |

**Claude sẽ dừng lại hỏi bạn khi:**
- Có thay đổi chưa commit, vì không tự stash, xoá hay commit thay bạn.
- Đang ở nhánh khác, hoặc nhánh `feat/<slug>` đã tồn tại.
- Đang ở trạng thái detached HEAD, hoặc `git pull` thất bại.
- Đến bước duyệt spec.
- Spec mơ hồ (implementer báo `blocked`).

**Mẹo viết yêu cầu tốt:** nêu **ai dùng, làm được gì, ràng buộc gì**. Ví dụ: *"Admin xuất CSV đơn hàng theo khoảng ngày, tối đa 10.000 dòng, múi giờ VN"* tốt hơn hẳn *"thêm xuất CSV"*.

---

### 5.4. `/fix`
**Dùng khi:** sửa một bug cụ thể. Nhẹ hơn `/feature` vì không qua spec và review của Opus.
**Cú pháp:** `/fix <mô tả lỗi | thông báo lỗi | link issue>`
**Ví dụ:**
```
/fix đăng nhập bằng email có chữ hoa bị báo sai mật khẩu
/fix TypeError: Cannot read properties of undefined (reading 'id') ở trang /orders
/fix #142
```
**Các bước:**
1. Tạo nhánh `fix/<slug>`, cùng quy tắc với `/feature`.
2. Scout khoanh vùng code. Nếu có stack trace, chỉ đưa vài dòng đầu.
3. **Viết test tái hiện lỗi TRƯỚC**, xác nhận test fail, rồi commit `test(<slug>): reproduce bug`.
   - Không tái hiện được thì **dừng lại hỏi bạn** các bước, dữ liệu, log. Không đoán cách sửa.
4. Implementer sửa bằng thay đổi nhỏ nhất để test pass.
5. Verifier chạy **toàn bộ** test suite.
6. Sửa 2 lần vẫn fail, hoặc lỗi có vẻ thuộc về kiến trúc, thì Opus chẩn đoán.
7. Commit `fix(<slug>): ...` và báo: nguyên nhân gốc, file đã sửa, tên test bảo vệ lỗi này.

**Mẹo:** dán thông báo lỗi nguyên văn, kèm các bước tái hiện nếu biết. Càng cụ thể thì càng ít token.

---

### 5.5. `/continue`
**Dùng khi:**
- Sáng hôm sau mở máy làm tiếp.
- Vừa `/clear` giữa chừng một feature.
- Phiên cũ bị đóng, hoặc bạn chạm hạn mức 5 giờ rồi quay lại.

**Cú pháp:** `/continue [slug]`
**Ví dụ:**
```
/continue
/continue password-reset     ← khi có nhiều spec dang dở
```
**Các bước:**
1. Đọc nhánh hiện tại, `git status`, `git log BASE..HEAD`.
2. Đọc `PROGRESS.md` và phần *Tasks* và *Notes* của spec. **Không đọc code.**
3. Đối chiếu: nếu `PROGRESS.md` lệch với git thì **tin git** và sửa lại `PROGRESS.md`.
4. Báo ≤6 dòng: nhánh, feature, task đã xong và còn lại, blocker, bước tiếp theo.
5. Hỏi bạn có làm tiếp không. Đồng ý thì làm tiếp đúng bước của `/feature` hoặc `/fix`.

**Đây là lệnh tiết kiệm token nhiều nhất**: nhờ nó bạn có thể `/clear` thoải mái.

---

### 5.6. `/pr`
**Dùng khi:** feature hoặc bug fix đã xong và muốn mở pull request lên GitHub.
**Cú pháp:** `/pr [--draft]`
**Các bước:**
1. Kiểm tra: không ở nhánh gốc, `git status` sạch, có ít nhất 1 commit, `gh` đã đăng nhập.
2. Verifier chạy lại toàn bộ kiểm tra. **Có lỗi thì không mở PR.**
3. Viết mô tả PR từ spec: *Goal, Changes, How to test, Out of scope*.
4. `git push -u origin <nhánh>`: **sẽ hỏi bạn trước**. Không bao giờ force push.
5. `gh pr create`: **sẽ hỏi bạn trước**.
6. Báo link PR. **Không merge.** Bạn tự review và merge trên GitHub.

**Dùng `--draft`** khi muốn đồng nghiệp xem sớm nhưng chưa sẵn sàng merge.

---

### 5.7. `/test-plan`
**Dùng khi:**
- Muốn bổ sung test cho **feature cũ** chưa được test kỹ.
- Một vùng code hay có bug và muốn "gia cố" trước khi refactor.
- Chuẩn bị release và muốn tăng độ tin cậy.

(Với feature mới làm bằng `/feature`, bước 4.5 đã tự chạy test-designer, không cần gọi lại.)

**Cú pháp:** `/test-plan <slug | đường dẫn>`
**Ví dụ:**
```
/test-plan password-reset
/test-plan src/payments
```
**Các bước:**
1. Có spec thì dùng spec. Nếu chỉ có đường dẫn, scout tóm tắt hành vi và test hiện có.
2. Đang ở nhánh gốc thì tạo nhánh `test/<slug>`.
3. Test-designer viết *Test plan* và các test còn thiếu: happy path, giá trị biên, input sai, phân quyền, chạy đồng thời.
4. Verifier chạy toàn bộ.
5. Báo số test đã thêm và **bug tìm được**. Mỗi bug được gợi ý một lệnh `/fix` tương ứng, và test fail đó dùng luôn làm bước tái hiện.

---

### 5.8. `/audit`
**Dùng khi:**
- Trước khi release (`/release` sẽ nhắc).
- Định kỳ, khoảng mỗi tháng một lần.
- Sau khi thêm dependency mới hoặc nâng version lớn.
- Trước khi đưa app ra internet hoặc giao cho khách.
- Nghi ngờ có lỗ hổng.

**Cú pháp:** `/audit [phạm vi]`
**Ví dụ:**
```
/audit deps            ← chỉ quét dependency (RẺ, nên chạy thường xuyên)
/audit secrets         ← chỉ tìm secrets bị lộ
/audit src/auth        ← một khu vực
/audit password-reset  ← theo feature
/audit                 ← toàn repo (TỐN, chạy khi cần)
```
**Các bước:**

0. Tạo nhánh `docs/security-audit-<ngày>` trước khi ghi file (đang ở nhánh khác thì Claude hỏi bạn).
1. Repo lớn và không giới hạn phạm vi: chia tối đa 4 khu vực, mỗi khu vực một security-auditor chạy song song.
2. Mỗi auditor ghi `docs/security/audit-<ngày>[-khu-vực].md`: tóm tắt, bảng findings (ID, mức độ, file:dòng, vấn đề, tác động, cách sửa), những gì chưa kiểm tra.
3. Tóm tắt ≤15 dòng gửi bạn, liệt kê mọi lỗi critical và high.
4. Commit báo cáo (trước khi sửa lỗi, để không còn thay đổi chưa commit).
5. Hỏi bạn sửa lỗi nào (mặc định là tất cả critical và high), rồi chuyển mỗi lỗi thành một `/fix`.

**Phân biệt với `/security-review` (lệnh có sẵn):**

| | `/security-review` | `/audit` |
|---|---|---|
| Phạm vi | Chỉ phần diff của nhánh hiện tại | Toàn hệ thống hoặc một vùng |
| Chi phí | Thấp | Cao (Opus, đọc nhiều) |
| Khi nào | Mỗi PR có đụng bảo mật | Trước release, định kỳ |

---

### 5.9. `/sync-docs`
**Dùng khi:**
- Sau mỗi 3–5 feature.
- Sau refactor lớn, đổi tên hoặc di chuyển module.
- Thấy agent làm sai vì "tin" tài liệu cũ.

**Cú pháp:** `/sync-docs [phạm vi]`
**Các bước:**

0. Tạo nhánh `docs/sync-<ngày>` trước khi sửa file.
1. Mỗi khu vực một scout, chạy song song, chỉ báo những chỗ **lệch** giữa tài liệu và code.
2. Verifier chạy thử mọi lệnh trong `CLAUDE.md`.
3. Tóm tắt ≤15 dòng, hỏi bạn sửa chỗ nào.
4. Architect cập nhật tài liệu. `DECISIONS.md` chỉ được **thêm**, không xoá lịch sử; quyết định cũ bị thay thế thì đánh dấu là đã thay thế.
5. Commit trên nhánh đó. **Không đụng vào code.**

> Tài liệu sai còn tệ hơn không có tài liệu, vì agent sẽ tin vào nó.

---

### 5.10. `/release`
**Dùng khi:** phát hành phiên bản mới (đánh số version, changelog, tag).
**Cú pháp:** `/release [major|minor|patch]`
**Ví dụ:**
```
/release            ← tự đề xuất version từ commit
/release minor
```
**Các bước:**
1. Phải đang ở nhánh gốc, `git status` sạch, đã `git pull`.
2. Verifier phải pass toàn bộ.
3. **Kiểm tra bảo mật:** chưa audit từ lần release trước thì hỏi bạn chạy `/audit deps` hay `/audit`. Còn lỗi critical đang mở thì **không release**, trừ khi bạn chấp nhận rủi ro.
4. Đề xuất version: có `BREAKING CHANGE` thì tăng major, có `feat` thì tăng minor, còn lại tăng patch. **Chờ bạn xác nhận.**
5. Cập nhật `CHANGELOG.md` (Added, Fixed, Changed) và file version (`package.json`, `pyproject.toml`…).
6. Commit `chore(release): vX.Y.Z` và tạo tag `vX.Y.Z`.
7. **Hỏi bạn trước khi push.** Có thể tạo thêm GitHub release.

---

## 6. Các tình huống thực tế

### 6.1. Một ngày làm việc bình thường
```
claude
/continue                     ← xem hôm qua làm tới đâu
   (làm tiếp, hoặc nếu không có gì dang dở:)
/feature <việc hôm nay>
   ... duyệt spec ... chờ build ...
/pr
/clear                        ← sang việc tiếp theo
/feature <việc tiếp>  hoặc  /fix <bug>
```

### 6.2. Feature lớn, làm trong nhiều ngày
- Ngày 1: `/feature …`, duyệt spec, làm vài task. Cuối ngày cứ thoát ra, mọi thứ đã được commit theo từng task.
- Ngày 2, 3…: `/continue` để làm tiếp từ task còn dang dở.
- Giữa chừng hội thoại quá dài: `/compact giữ các quyết định trong spec <slug>`, hoặc `/clear` rồi `/continue`.
- Spec quá lớn (hơn 8 task): khi duyệt, yêu cầu architect **chia thành 2–3 spec**, mỗi spec một PR.

### 6.3. Đang làm feature thì có bug gấp (hotfix)
1. Commit phần đang làm (nói Claude "commit WIP của task hiện tại"), hoặc tự `git stash`.
2. `/clear`.
3. `/fix <bug gấp>`: tạo nhánh `fix/…` từ nhánh gốc.
4. `/pr`, rồi merge hotfix.
5. Quay lại: `git switch feat/<slug>`, rồi `/continue`.

### 6.4. Bug không biết nằm ở đâu, không có thông báo lỗi
- `/fix` kèm mô tả **hành vi**: *"tổng tiền giỏ hàng sai khi có mã giảm giá và phí ship"*.
- Nếu scout không khoanh vùng được, Claude sẽ hỏi thêm thông tin. Hãy cung cấp log, dữ liệu mẫu và các bước tái hiện.
- Lỗi khó (race condition, chỉ xảy ra trên production): khi Claude chuyển lên Opus, cung cấp thêm log production.

### 6.5. Reviewer trên GitHub để lại comment trong PR
```
git switch feat/<slug>
claude
/continue
"Sửa theo các comment review sau: <dán comment>"
```
Claude giao cho implementer và verifier, commit `fix(<slug>): address review`, rồi bạn tự `git push` (hoặc nói Claude push, sẽ được hỏi trước).

### 6.6. Test trên CI fail sau khi mở PR
- Dán log lỗi (phần quan trọng) và nói: *"CI fail: <log>. Sửa trên nhánh này."*
- Hoặc `/fix CI fail: <thông báo lỗi>` khi đang ở nhánh feature. Claude sẽ hỏi bạn làm trên nhánh hiện tại hay tạo nhánh mới; chọn **nhánh hiện tại**.

### 6.7. Bị conflict khi merge hoặc rebase
- Tự chạy `git merge origin/main` (hoặc rebase) để có conflict, rồi nói: *"Giải quyết conflict, giữ logic của cả hai bên theo spec <slug>, sau đó chạy verifier."*
- Claude không tự rebase hay force push. Những việc đó bạn quyết định.

### 6.8. Thay đổi lớn khắp codebase (migrate, đổi thư viện, đổi tên API)
- Dùng lệnh có sẵn **`/batch <chỉ dẫn>`**. Nó tự chia việc thành 5–30 phần và chạy song song, mỗi phần trong một worktree riêng.
  Ví dụ: `/batch migrate src/ from JavaScript to TypeScript`
- Trước đó nên chạy `/test-plan` cho các vùng quan trọng để có lưới an toàn.

### 6.9. Làm 2 feature song song
- **Không** mở 2 phiên trên cùng một thư mục, vì chúng sẽ sửa đè lên nhau.
- Cách đúng: tạo git worktree riêng cho feature thứ hai (`git worktree add ../app-feat-b -b feat/b`), mở `claude` trong thư mục đó; hoặc dùng `/fork` trong Claude Code.
- Trên gói Pro, làm song song sẽ tiêu hạn mức nhanh gấp đôi.

### 6.10. Claude đi sai hướng giữa chừng
- Sai một bước: dùng `/rewind` để quay code và hội thoại về checkpoint trước.
- Sai từ spec: sửa trực tiếp `docs/specs/<slug>.md` rồi nói *"spec đã cập nhật, làm lại task T3"*.
- Muốn thử hướng khác mà không mất hướng hiện tại: dùng `/branch`.

### 6.11. Muốn bàn kiến trúc lâu với Opus
- `/model opus` (bấm `s` để chỉ đổi cho phiên hiện tại), bàn xong thì `/model sonnet`.
- Hoặc `/advisor opus`: phiên vẫn chạy Sonnet nhưng hỏi ý kiến Opus ở các thời điểm quan trọng.
- Hỏi nhanh một câu không liên quan task: `/btw <câu hỏi>`.

### 6.12. Thêm dependency mới
- Spec phải ghi rõ dependency (theo quy ước trong `CLAUDE.md`). Khi duyệt spec, kiểm tra mục này.
- Sau khi merge: `/audit deps`.

### 6.13. Chuẩn bị đưa app ra production lần đầu
```
/test-plan <các feature chính>
/audit
/fix ... (cho từng lỗi critical/high)
/sync-docs
/release minor
```

### 6.14. Nhận lại dự án cũ, lâu không động tới
```
git checkout -b chore/claude-onboard
/onboard
/audit deps
/test-plan <vùng quan trọng nhất>
```

### 6.15. Gần chạm hạn mức 5 giờ
- `/usage` để xem còn bao nhiêu.
- Để task hiện tại chạy xong và được commit, tránh bỏ dở giữa chừng.
- Ưu tiên các việc rẻ: `/fix` nhỏ, `/audit deps`. Hoãn các việc nặng (`/audit` toàn repo, `/onboard`, feature lớn).
- Khi hạn mức reset: `/continue`.

---

## 7. Lệnh có sẵn của Claude Code nên biết

| Giai đoạn | Lệnh | Dùng khi |
|---|---|---|
| **Thiết lập** | `/init` | Tạo `CLAUDE.md` nhanh (đơn giản hơn `/onboard`) |
| | `/memory` | Sửa `CLAUDE.md` |
| | `/permissions` | Xem và sửa các quy tắc allow, ask, deny |
| | `/mcp` | Kết nối công cụ ngoài (GitHub, database…) |
| | `/hooks` | Xem các hook tự động |
| **Đang làm** | `/plan <mô tả>` | Vào Plan mode, chỉ phân tích, chưa sửa |
| | `/model` | Đổi model (bấm `s` để chỉ đổi cho phiên hiện tại) |
| | `/effort` | Chỉnh mức suy luận (`low` → `max`) |
| | `/advisor opus` | Sonnet làm, Opus cố vấn |
| | `/context` | Xem cái gì đang chiếm context |
| | `/compact [trọng tâm]` | Tóm tắt hội thoại dài, **cùng task** |
| | `/btw <câu hỏi>` | Hỏi ngang, không làm bẩn lịch sử |
| | `/subtask <việc>` | Giao việc phụ cho agent chạy nền |
| | `/tasks` | Xem agent nào đang chạy hoặc đã xong |
| | `/batch <chỉ dẫn>` | Thay đổi lớn, chạy song song |
| | `/usage` | Xem chi phí và hạn mức |
| **Trước khi ship** | `/diff` | Xem thay đổi |
| | `/verify` | Build và chạy app thật để xác nhận |
| | `/run` | Mở app để tự xem |
| | `/code-review [--fix]` | Tìm bug trong diff hoặc PR |
| | `/simplify` | Dọn code (không tìm bug) |
| | `/security-review` | Kiểm tra bảo mật phần diff |
| **Chuyển việc** | `/clear` | **Task mới**: xoá context, giữ `CLAUDE.md` |
| | `/resume` | Mở lại phiên cũ |
| | `/branch` | Rẽ nhánh hội thoại để thử hướng khác |
| | `/fork` | Sao chép phiên ra một phiên chạy nền |
| **Sự cố** | `/rewind` | Quay code và hội thoại về checkpoint |
| | `/doctor` | Claude Code lỗi, cấu hình có vấn đề |
| | `/debug` | Chẩn đoán lỗi phát sinh trong phiên |
| | `/skill-doctor` | Xem mỗi skill tốn bao nhiêu context |

**`/compact` hay `/clear`?** Cùng task, chỉ là hội thoại dài thì `/compact`. Sang task mới thì `/clear`, rồi `/continue` nếu cần.

> Gõ `/` trong Claude Code để xem danh sách đầy đủ. Một số lệnh chỉ hiện tuỳ gói và nền tảng.

---

## 8. Permission mode

Bấm **`Shift+Tab`** để chuyển giữa các mode.

| Mode | Tự làm không hỏi | Dùng khi |
|---|---|---|
| **Manual** | Chỉ đọc | Việc nhạy cảm: migration database, đụng production, xoá dữ liệu, repo lạ |
| **Edit automatically** *(mặc định của bộ khung)* | Đọc, sửa file, lệnh filesystem cơ bản | Code theo spec đã duyệt, review lại bằng `/diff` |
| **Plan** | Chỉ đọc (và lệnh được bộ phân loại duyệt, nếu có Auto) | Khảo sát, thiết kế |
| **Auto** | Mọi thứ, có bộ phân loại kiểm tra | Task dài đã có spec rõ ràng |
| Bypass | Mọi thứ, không kiểm tra | **Chỉ** dùng trong container hoặc VM cách ly |

**Đã cài sẵn trong `settings.json`:**
- **allow** (chạy không hỏi): `git status`, `diff`, `log`, `add`, `commit`, `branch`, `switch`, `remote`, `symbolic-ref`, `describe`, `pull --ff-only`, `gh auth status`.
- **ask** (luôn hỏi): `git push`, `git tag`, `gh pr create`, `gh release create`.
- **deny** (cấm tuyệt đối, có hiệu lực ở mọi mode): `git push --force`, `git push -f`, `git reset --hard`, `rm -rf`, đọc `.env`, `.env.*`, `secrets/**`.

Lưu ý: khi chạy ở **Auto**, `permissionMode` trong file agent bị bỏ qua. Giới hạn quyền thật sự của mỗi agent nằm ở **danh sách `tools`**.

---

## 9. Tiết kiệm token và hạn mức gói Pro

### 9.1. Hạn mức
- Gói Pro có **giới hạn theo phiên 5 giờ** và **giới hạn theo tuần**, dùng chung cho Claude trên web, app, Claude Code và IDE.
- Anthropic **không công bố số token cụ thể**. Lượng dùng phụ thuộc vào model, độ dài hội thoại và file. **Opus tiêu hạn mức nhanh hơn Sonnet nhiều, Haiku chậm nhất.**
- Xem thực tế: `/usage` trong Claude Code, hoặc **Settings → Usage** trên web.

### 9.2. Thói quen tiết kiệm
| Làm | Tránh |
|---|---|
| `/clear` sau mỗi feature hoặc bug | Một phiên kéo dài cả ngày |
| `/continue` khi làm tiếp | Giải thích lại từ đầu |
| Mô tả yêu cầu cụ thể | "Làm cái gì đó cho đẹp" |
| Dán đúng phần lỗi quan trọng | Dán cả file log 2000 dòng |
| Để scout (Haiku) tìm code | Bảo phiên chính "đọc hết thư mục src" |
| `/audit deps`, `/audit <vùng>` | `/audit` toàn repo hàng tuần |
| `/btw` cho câu hỏi ngang | Hỏi lan man trong phiên đang làm task |
| Giữ `CLAUDE.md` dưới 80 dòng | Nhồi mọi thứ vào `CLAUDE.md` |

### 9.3. Khi hay bị chạm hạn mức
- Đổi `reviewer` sang `model: sonnet` cho các dự án nhỏ.
- Feature nhỏ thì nói rõ *"thay đổi nhỏ, bỏ qua architect và reviewer"*.
- Giảm `effort` bằng `/effort medium` cho việc thường.
- Cân nhắc gói Max (gấp 5 hoặc 20 lần Pro).

---

## 10. Tuỳ chỉnh

| Muốn | Sửa ở đâu |
|---|---|
| Đổi model của một agent | Dòng `model:` trong `.claude/agents/<tên>.md` (`haiku`, `sonnet`, `opus`, `inherit`) |
| Đổi model của phiên chính | `"model"` trong `.claude/settings.json`, hoặc `/model` |
| Cho chạy một lệnh không cần hỏi | Thêm vào `allow` trong `settings.json` |
| Cấm tuyệt đối một lệnh | Thêm vào `deny` (deny luôn thắng allow) |
| Agent chạy quá lâu | Giảm `maxTurns` trong file agent |
| Thêm quy ước cho một module | Tạo hoặc sửa `<module>/CLAUDE.md` (≤20 dòng) |
| Thêm quy tắc chung | `CLAUDE.md` gốc, **nhớ giữ ngắn** |
| Cài đặt chỉ cho riêng bạn, không commit | `.claude/settings.local.json` |
| Đổi các bước của một quy trình | Sửa `.claude/skills/<lệnh>/SKILL.md` |
| Thêm lệnh mới | Tạo `.claude/skills/<tên>/SKILL.md` có frontmatter `description`. Dùng `$ARGUMENTS` để nhận phần chữ gõ sau lệnh |

**Lưu ý khi viết agent hoặc skill:**
- `description` phải **ngắn và nói rõ khi nào dùng**, vì Claude dựa vào nó để quyết định giao việc.
- Hướng dẫn chi tiết đặt trong phần thân markdown, chỉ được nạp khi agent chạy.
- Viết prompt bằng tiếng Anh thường tốn ít token hơn. Claude vẫn trả lời bạn bằng tiếng Việt theo quy định trong `CLAUDE.md`.

---

## 11. Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Gõ `/feature` mà không có | Chưa chép `.claude/skills/`, hoặc mở `claude` sai thư mục | Mở `claude` ở gốc repo, gõ `/skills` để kiểm tra |
| Agent không được gọi, phiên chính tự làm | `description` của agent không khớp | Nói rõ: *"dùng scout để…"*. Kiểm tra file trong `.claude/agents/` |
| Bị hỏi xác nhận liên tục | Lệnh test/lint chưa có trong `allow` | Thêm vào `allow` ([2.4](#24-sau-khi-cài-thêm-lệnh-của-dự-án-vào-danh-sách-cho-phép)) |
| Verifier báo `blocked`, không có kiểm tra nào | `CLAUDE.md` chưa điền mục *Commands* | Điền tay, hoặc chạy `/onboard` / `/kickoff` |
| Verifier báo lỗi không liên quan | Test của dự án vốn đã fail sẵn | Sửa trước bằng `/fix`, hoặc ghi chú vào `CLAUDE.md` các test đã biết là fail |
| `git pull --ff-only` thất bại | Nhánh gốc ở local lệch với remote | Tự xử lý git (merge hoặc rebase), rồi chạy lại |
| `/pr` báo lỗi `gh` | Chưa cài hoặc chưa đăng nhập GitHub CLI | `gh auth login` |
| Claude "quên" quyết định trước đó | Hội thoại quá dài, đã bị compact | Quyết định quan trọng phải nằm trong **spec** hoặc `DECISIONS.md`, không chỉ trong chat |
| Agent làm sai do tài liệu cũ | `ARCHITECTURE.md` hoặc `CLAUDE.md` đã lỗi thời | `/sync-docs` |
| `PROGRESS.md` sai | Agent quên cập nhật | `/continue` tự đối chiếu với git và sửa |
| Hết hạn mức giữa chừng | Task quá lớn hoặc dùng Opus nhiều | Chờ reset rồi `/continue`. Xem [9.3](#93-khi-hay-bị-chạm-hạn-mức) |
| Claude Code lỗi lạ | Cài đặt hoặc cấu hình có vấn đề | `/doctor` |

---

## 12. Câu hỏi thường gặp

**Mở 1 hay 3 cửa sổ cho 3 model?**
→ **1 cửa sổ.** Phiên chính tự gọi agent với đúng model. Mở nhiều cửa sổ thì chúng không thấy nhau, tốn token và dễ sửa đè file của nhau.

**Có cần tự gõ `/model` mỗi lần không?**
→ Không. Model của từng agent đã gắn trong file agent. Chỉ đổi khi muốn tự trò chuyện với Opus.

**Feature rất nhỏ (đổi màu nút, sửa chữ) có cần `/feature` không?**
→ Không cần. Nói thẳng yêu cầu là được. Hoặc dùng `/feature`, nó tự bỏ qua architect với thay đổi ≤2 file.

**Có nên commit thư mục `.claude/` không?**
→ **Có**, để cả team dùng chung agent và quy trình. Riêng `.claude/settings.local.json` thì **không** commit.

**Dùng cho mobile, desktop, nhúng được không?**
→ Được cho phần code. Hãy ghi rõ lệnh build, test, emulator vào `CLAUDE.md`. Claude không tự nạp firmware vào board thật, không ký app hay đưa app lên store. Những việc đó bạn làm.

**Thiết kế PCB hoặc cơ khí thì sao?**
→ Hạn chế. Claude chỉ làm tốt các việc dạng văn bản: review netlist hoặc BOM, chạy DRC bằng `kicad-cli`, CAD bằng code (OpenSCAD, CadQuery). **Luôn cần kỹ sư duyệt** trước khi đặt mạch hoặc gia công.

**Claude có tự push hay merge không?**
→ Không. Push, tag, tạo PR và release đều **hỏi bạn**. Force push và `reset --hard` bị **cấm**. Merge và xoá nhánh do bạn tự làm.

**Auto mode có an toàn không?**
→ Auto giảm số lần hỏi và có bộ phân loại chặn lệnh nguy hiểm, nhưng **không đảm bảo tuyệt đối**. Với các thao tác nhạy cảm, hãy dùng Manual và các quy tắc deny.

---

## 13. Bảng tra nhanh

```
DỰ ÁN MỚI        /kickoff <ý tưởng>
DỰ ÁN CŨ         /onboard [phạm vi]
FEATURE          /feature <mô tả>
BUG              /fix <lỗi>
LÀM TIẾP         /continue [slug]
MỞ PR            /pr [--draft]
GIA CỐ TEST      /test-plan <slug | đường dẫn>
BẢO MẬT          /audit [deps | secrets | vùng]     (nhanh: /security-review)
SỬA TÀI LIỆU     /sync-docs [phạm vi]
PHÁT HÀNH        /release [major|minor|patch]

TASK MỚI         /clear        HỘI THOẠI DÀI   /compact
HỎI NGANG        /btw          ĐI SAI          /rewind
XEM HẠN MỨC      /usage        XEM CONTEXT     /context
THAY ĐỔI LỚN     /batch        ĐỔI MODE        Shift+Tab
```

**Chu trình chuẩn:**
```
/continue → /feature hoặc /fix → (duyệt spec) → /pr → merge trên GitHub → /clear
                     cứ 3–5 feature:  /sync-docs
                     trước release:   /audit → /release
```
