# Car Experience — Sân Sát Hạch Lái Xe Hạng B (3D Web & PWA)

> Mô phỏng **11 bài thi sa hình liên hoàn chuẩn QCVN Việt Nam** trên nền web 3D (Three.js + Rapier3D Physics), hỗ trợ **hạng B1 (số tự động)** & **hạng B (số sàn R/N/1/2 + chân côn)**, chấm điểm tự động **100/100**, gương chiếu hậu 3D thời gian thực, giọng loa sát hạch tiếng Việt, và tối ưu chạy mượt trên cả **máy tính iGPU trường lái lẫn điện thoại (PWA)**.

---

## Tính năng nổi bật

- **11 bài thi sa hình liên hoàn chuẩn QCVN Việt Nam:**
  1. **Xuất phát** — Dừng thẳng trước vạch nghe loa *"Bắt đầu thi!"*, bật xi-nhan trái (`Q`), tắt xi-nhan đúng lúc sau khi qua vạch (tự tắt cơ khí khi trả lái ~105°–120°).
  2. **Dừng xe nhường đường cho người đi bộ** — Điểm canh cột B (`Z` liếc trái 90°) ngang cọc đỏ-trắng & vạch vàng, sai số chuẩn `±50 cm`.
  3. **Dừng và khởi hành ngang dốc (Đề-pa)** — Dốc `12%` (10% QCVN + 2% biên độ tập trên máy), 2 vùng cảm biến chuẩn luật (dừng non `-5đ`, dừng lố / vượt qua không dừng / tụt dốc `>50 cm` / quá `30s` → loại trực tiếp `0đ`).
  4. **Qua vệt bánh xe (Đôi đũa) & Đường hẹp vuông góc (Chữ Z)** — Đường chạy đà thẳng cân đối trước/sau đôi đũa, ống hơi cảm biến, sai/bỏ vệt bánh xe loại trực tiếp.
  5. **Qua ngã tư có tín hiệu điều khiển giao thông** — Đèn xanh 7s / vàng 3s / đỏ 10s có đồng hồ đếm ngược, biển báo chuẩn QCVN 41:2019, vạch vàng nét liền phân làn (`-5đ`), vượt đèn đỏ liên tiếp bị truất quyền thi.
  6. **Đường vòng quanh co (Chữ S)** — Đường chữ S khép kín `4.60m` kèm cảm biến ống hơi hai bên.
  7. **Ghép xe dọc vào nơi đỗ (2 chuồng 7B)** — Gương chiếu hậu cụp nhìn vệt bánh xe, cột mốc đỏ chói, 2 vạch vàng cảm biến sau, giới hạn 2 phút/bài (`-5đ` mỗi 2 phút quá giờ).
  8. **Tạm dừng ở chỗ có đường sắt chạy qua** — Biển W.211a + chữ thập X đỏ-trắng W.242a + đèn nháy đường sắt, dừng chuẩn `±50 cm`.
  9. **Thay đổi số trên đường bằng (Tăng tốc)** — Làn đơn `5.8m` có 3 biển báo chuẩn QCVN cắm lề phải (`BẮT ĐẦU TĂNG SỐ`, `20` xanh, `20` đỏ) + vạch vàng ngang. Xe số sàn **Hạng B** cần lên **Số `2`** vượt `> 20 km/h` rồi giảm `< 20 km/h` về **Số `1`** trước biển `20` đỏ.
  10. **Ghép xe ngang vào nơi đỗ (10B)** — Chuồng dài rộng `7.40m × 2.40m`, cột canh góc **vàng chói** dễ nhìn trong gương cụp, 2 vạch vàng cảm biến sau, đèn giao thông ngã tư cuối + xi-nhan phải.
  11. **Kết thúc** — Bật xi-nhan phải (`R`) qua vạch đích → đỗ trả xe trước Nhà điều hành hoặc chạy vào **Bãi đỗ xe** bên trường.
- **Tình huống khẩn cấp (3 Điểm D1–D3):** Kích hoạt ngẫu nhiên tối đa 1 lần/lượt thi, đèn chữ **D** nháy đỏ cảnh báo sớm trong cụm đồng hồ, phanh dừng + bật Hazard (`H`) chờ 10s tới tiếng *"Tút!"* rồi tắt Hazard đi tiếp.
- **Hộp số & vật lý lái chân thực (Rapier3D 60Hz):**
  - **Hạng B1 (Số tự động `P / R / N / D`):** Tự bò chậm ~3.8 km/h để canh điểm, chân ga lũy tiến mượt.
  - **Hạng B (Số sàn `R / N / 1 / 2` + Chân côn):** Đạp côn `≥ 78%` cắt hoàn toàn không bò, rà tới điểm **Nửa côn (`46%`)** rồi nhả phanh tay xe tự bò vượt dốc Đề-pa `12%` không cần đệm ga, Số `1` khỏe leo dốc (giới hạn ~19.5 km/h), Số `2` kéo Bài 9 lên `32 km/h`.
  - **Luật quá tốc độ QCVN:** Chạy `> 24 km/h` ngoài Bài 9 trừ `1đ` mỗi `3s` liên tục (dưới `80đ` báo trượt).
- **Chế độ Mô Phỏng (Auto-Demo 11/11):** Xe tự lái hoàn chỉnh toàn bộ 11 bài đạt **100/100**, có dừng hẳn đánh lái chuẩn điểm canh, nhường xe khác theo luật giao thông, và hỗ trợ học viên bấm **Tiếp MP / Dừng MP** bất kỳ lúc nào.
- **Gương chiếu hậu 3D thời gian thực & Cụp gương lùi:** Luôn duy trì gương chiếu hậu hai bên ở mọi mức đồ họa để học viên quan sát vệt bánh xe và góc chuồng.
- **Tối ưu 3 mức đồ họa + Tự nhận diện iGPU yếu:**
  - **Mặc định:** Đầy đủ bóng đổ, khử răng cưa, gương ngoài `512×320`.
  - **Thấp:** Tắt bóng đổ thời gian thực, giảm pixel ratio, vẫn giữ chuyển cảnh mượt & gương `256×160`.
  - **Cực thấp (Máy trường lái iGPU):** Tắt khử răng cưa, bỏ cây trang trí & xe NPC, giới hạn nhịp 32 FPS ổn định, bỏ chuyển cảnh, vẫn giữ nguyên 100% vạch kẻ, biển báo, cọc canh và gương chiếu hậu `160×100`.
- **PWA & Điều khiển đa thiết bị:** Cài như ứng dụng trên điện thoại (xoay ngang `landscape`), Service Worker cache tài nguyên tĩnh, hỗ trợ **Bàn phím**, **Vô-lăng / Ga-Phanh cảm ứng**, và **Tay cầm Gamepad (Xbox/PS)**.

---

## Phím tắt điều khiển

| Phím | Chức năng |
| --- | --- |
| `W` / `S` | Đạp ga / Đạp phanh |
| `A` / `D` | Đánh lái trái / phải |
| `Shift + A` / `Shift + D` | Khóa hết lái trái / hết lái phải (bấm lại hoặc đánh ngược để nhả) |
| `F` | Trả thẳng lái |
| `Space` | Kéo / Hạ phanh tay |
| `Q` / `R` / `H` | Xi-nhan trái / Xi-nhan phải / Đèn khẩn cấp (Hazard) |
| `↑` / `↓` (hoặc `1` / `2` ở Số sàn) | Chuyển số (`P/R/N/D` ở B1 · `R/N/1/2` ở Số sàn B) |
| `Shift trái` / `Ctrl trái` | Đạp côn hết / Đỡ nửa côn `46%` (khi chọn Số sàn B) |
| `Z` / `V` (giữ) | Liếc ngang 90° cột B trái / gương phải để canh điểm |
| `C` | Đổi góc nhìn (`Sau xe` / `Khoang lái` / `Toàn cảnh`) |
| `L` / `E` | Bật/tắt đèn pha / Khởi động-tắt máy |
| `Shift + H` | **Photo Mode** — Ẩn/hiện toàn bộ giao diện HUD để chụp ảnh 3D sạch |

---

## Cài đặt & Chạy Local

Yêu cầu: **Node.js ≥ 20** (khuyến nghị Node 22/24).

```bash
# 1. Cài dependencies
npm install

# 2. Chạy server dev (mở http://localhost:5173)
npm run dev

# 3. Build production (TypeScript check + Vite bundle)
npm run build

# 4. Chạy full 19 bộ test vật lý Rapier 3D & chấm điểm 11 bài
node scripts/test-exam-training.mjs
```

---

## Kiến trúc dự án

```text
src/
├── car/          # Vật lý Rapier3D (VehiclePhysics), trạng thái xe, B1/B2, gương 3D (LiveMirrors), âm thanh
├── core/         # Experience lifecycle, GraphicsSettings (3 presets + WebGL iGPU detect), Renderer, SceneManager
├── exam/         # ExamScoring (100đ QCVN), ExamDemoDriver (Auto-Demo 11/11), ExamTrafficCars, ExamVoice
├── ui/           # TrainingPanel HUD, PreStartDirector, OnboardingModal, i18n (VI/EN)
├── world/        # ExamGrounds (sân 3D & biển báo QCVN 41:2019), ExamCourseData (tọa độ, cảm biến, chuồng)
└── styles/       # Hệ thống thiết kế Editorial Obsidian + Champagne (main.css)
public/
├── audio/exam/   # Giọng loa sát hạch tiếng Việt & hiệu ứng chuông Bính boong
├── icons/        # Logo & Favicon Neon trên nền xanh đậm Lexus/BMW (SVG + PNG 192/512)
├── models/cars/  # Mô hình 3D Toyota Corolla/Vios tập lái (lazy-load tách biệt với chế độ Scenic)
├── manifest.json # Cấu hình PWA (Car Experience, landscape)
└── service-worker.js
```

> **Lưu ý kiến trúc tách biệt:** Chế độ **Sân Sát Hạch (Exam Mode)** được tách chunk hoàn toàn độc lập khỏi chế độ ngắm cảnh **Sakura Canal SLS AMG** (`mode-scenic` chỉ lazy-load khi người dùng chủ động chuyển tab), đảm bảo thời gian tải ban đầu nhẹ nhất cho máy tính trường thi và mạng di động.

---

## Bản quyền & Nguồn tài nguyên

- Phát triển & sở hữu bởi **Hữu Hiếu (`jinchelis`)**.
- Chi tiết ghi công mô hình 3D & âm thanh tham khảo tại các file `ATTRIBUTION.md` trong `public/models/` và `public/audio/`.
