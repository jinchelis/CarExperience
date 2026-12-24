# CarExperience — Session Handoff & Project Progress

**Last updated:** 2026-12-24  
**Workspace:** `D:\Projects\CarExperience`  
**Remote:** `origin` → `https://github.com/jinchelis/sls-amg-web-experience.git`

> **For the next agent:** Always verify `git status --short --branch` and `git log --oneline -15` first. Treat the repository as the source of truth.

---

## 1. Project Overview (Dual-Mode 3D Driving Experience)

Built with **Three.js (`^0.186.1`)**, **Rapier3D (`@dimforge/rapier3d-compat ^0.21.0`)**, **TypeScript**, and **Vite (`^8.3.5`)**, running two lazy-loaded driving modes from a shared architectural Pre-Start gallery:

1. **Vietnam B1/B2 Driving Exam Simulator (`?mode=exam` — Default)**
   - **Vehicle:** Toyota Corolla E180 (`public/models/cars/practice_sedan.glb`) with 3D seated driver, calibrated upright driving posture, interactive seat adjustment (`W/S` & `↑/↓`), live pre-aimed rear-wheel wing mirrors (`LiveMirrors.ts`), authentic **Toyota Vios 3-turn (`±1.5 vòng = ±540°`)** steering with natural auto-caster return, and sculpted 3-spoke virtual steering wheel.
   - **Course:** Complete **11-station Vietnam B1/B2 driving exam grounds** (`ExamCourseData.ts` + `ExamGrounds.ts`) modeled after QCVN, Thăng Bình reference video, Hậu Giang S-curve, and YouTube Short 2-court staggered Bài 7 vertical bays + free-practice parallel bay near Bài 11.
   - **Scoring & Exam Rules (`ExamScoring.ts`):** 100-point live grading, 2D XZ wheel-segment line sensors (`ống hơi`), AABB per-station trigger zones, official QCVN time limits, 4 instant-fail (Game Over) rules with explicit failure-cause banner, random ECOTEK `D` emergency hazard stop, Vietnamese female PA voice (`ExamVoice.ts`) + blinker/gear SFX.
   - **AI & Simulation:** Self-correcting 11/11 `ExamDemoDriver.ts` (`100/100` in ~352s) with in-place unstick/resume + toggleable queued AI training cars (`ExamTrafficCars.ts`) that pause the exam clock when queuing behind another car.
   - **Controllers:** Keyboard, Mouse/Touchpad (pinch-to-zoom + 2-finger scroll + `+/-`), Touchscreen multi-touch, **Xbox / Machenike G5 Gamepad** (with Dual-Rumble haptics), and **USB Racing Wheel & Pedals**.

2. **Mercedes-Benz SLS AMG — Sakura Canal Japanese Suburban Diorama (`?mode=scenic`, lazy-loaded)**
   - Complete interactive SLS AMG (gullwing doors, hood, trunk, cockpit hotspots, tachometer, lights, wipers, cabin audio).
   - Compact Japanese suburban diorama (JINDEV mountain terrain, 5 residential variants, animated canal water, vegetation sway, waterfowl wildlife crossings, right-hand traffic Auto Cruise with route-aware turn signals & wildlife yielding, Sunny/Cloudy/Rain + Day/Dusk/Night weather & auto-headlights/wipers).
   - **Constraint:** Preserve zero regressions in Scenic Mode when modifying shared systems.

---

## 2. Verified Git State (as of 2026-12-24)

- **Branch:** `main`
- **HEAD:** `f7236fb` (`feat(ui): auto-fade and hide sightline tip banner shortly after entering each station`)
- **Ahead of `origin/main`:** `35` local commits (`origin/main` is at `a40c47b`, Phase 5.5)
- **Push status:** **LOCAL ONLY — NEVER push without explicit user approval.**
- **Working tree:** Clean (before adding this `HANDOFF.md`).

---

## 3. Completed Milestones & Commit History

### A. SLS AMG Scenic World Milestones (All Complete)
| Milestone | Commit(s) | Highlights |
|---|---|---|
| Phase 5.5 | `a40c47b` | JINDEV mountain terrain, 5 Japanese house variants, canal & bridge approaches |
| Phase 6 & 6.1 | `645e26f`, `d560ebd` | Semantic road Auto Cruise (main loop, East Bypass, Market Lane), route-aware turn signals, hazards > manual > cruise priority |
| Phase 7 | `d3c748d`, `9ddb3c5`, `72ec86c` | Right-hand traffic lane offset, GPU-animated canal water & foliage motion, waterfowl wildlife crossings + dynamic Auto Cruise yielding |
| Phase 8 | `e74fbf2`, `c3b42b6` | Sunny/Cloudy/Rain + Day/Dusk/Night transitions, Auto Weather, camera-local rain, wet asphalt, auto headlights & wipers with hysteresis |
| UI Redesign | `13a3c0f` | StarryNightRider-inspired architectural Pre-Start gallery & minimal obsidian automotive HUD |

### B. Vietnam B1/B2 Driving Exam Mode Milestones (All Complete)
| Commit | Summary |
|---|---|
| `4d600d2` | Initial Exam Grounds, Corolla E180 rig, live side mirrors, Chase camera, lazy-loaded mode split |
| `c96a11f` | VN 2026–2027 11-station layout, steering axis fix, flush mirrors, Exam HUD & `docs/HUONG_DAN_TAP_LAI.md` |
| `6fc2fd8` | 100-point `ExamScoring`, VN female PA voice, 11-station `ExamDemoDriver`, wide S-curve, traffic signals, school building |
| `a21dd55` | B-pillar yellow stop lines aligned with white bumper lines; Bài 4 Đôi đũa sightline calibration |
| `5c1d536` | Rebuilt 11-station layout matching reference diagrams + human-like self-correcting Auto-Demo |
| `2f81655` | Open asphalt apron for Bài 6B S-curve with giant `B` ground markers and 2-bend layout |
| `630d485`, `4a9eebb`, `cd7d475` | Compact traffic junctions, textbook 4-stage vertical bay parking, straight Bài 4B → Ngã tư exit, 16 curbed grass islands + trees/shrubs |
| `2dcef4b`, `6dc71b5` | 2.15m hill, 3D seated driver, AI traffic cars, 7s green phase, Hậu Giang S-curve, QCVN T-box, blinker/gear SFX, upgraded railway, GPU optimizations |
| `b59a5c3` | Random ECOTEK `D` emergency hazard stop, 1-shot 7B parking, queued AI cars with clock pause, extended Bài 11 finish + free-practice bay |
| `b898757`, `7f13646`, `3516d08` | Thăng Bình 90° B-pillar sightlines (`Z`), forward cockpit seat, lowered 2.52m 4-sided horizontal traffic lights, 4.0m Bài 4B entry calibrated at `x=27.35` |
| `5862719` | Replaced Z/V toolbar chips with interactive driver seat adjuster (`W/S` & `↑/↓`, saved in `localStorage`) |
| `60785a6`, `cc080a7`, `257bde0` | Live bold `PHANH` / `GA` pedal highlight, Xbox (Machenike G5) & USB Racing Wheel support, Xbox guide dropdowns across Pre-Start / Controls / Help / MD guide, arrow-key gear hint `(↑ / ↓)` |
| `7f258f1` | GPU/CPU/DOM performance pass (dirty-checked HUD updates, throttled mirrors, reduced overdraw) + precision anti-jitter gamepad steering |
| `5761b32` | Authentic **Toyota Vios 3-turn (`±1.5 vòng = ±540°`)** steering across gamepad, HUD scale (`1.5v · 1.0 · 0.5 · 0°`), and `R3` straighten |
| `0bd2bde` | Pre-aimed wing mirrors to show rear tire track by default; ordered `LT Phanh / RT Ga`; reserved `L3` (`Nút chờ`) |
| `3615651` | Removed Sakura toolbar chip; added top-left quarter-sun exit button back to Pre-Start |
| `4cb3d50` | Rebuilt Bài 7 into 2 parallel staggered vertical courts (per YouTube Short) with right-right-left-left exit to Railway |
| `45f9ac6` | Dual-Rumble haptics (tín-tong / near-line warning / curb thump / emergency buzz), realistic sculpted 3-spoke Toyota wheel, natural auto-caster return on stick release (`F`/`R3` for fast snap) |
| `d72aec7` | Official QCVN time limits: Start (`>20s` `-5`, `>30s` Fail), Hill (`>30s` Fail), Vertical & Parallel bays (`-5` per `2 min` interval) |
| `60998f8` | 2D XZ wheel-segment line sensors (`ống hơi`), AABB per-station trigger zones, 4 direct-fail (Game Over) rules (wrong order, local timeout, curb climb, `>50cm` hill rollback) + prominent Game Over cause banner |
| `c95ea73` | Laptop touchpad 2-finger pinch (`wheel` + `ctrlKey` with `×8` boost & `preventDefault`), 2-finger scroll on `#app`, multi-touch 2-finger pinch, and keyboard `+`/`-` zoom in Overview & Follow cameras |
| `f7236fb` | Auto-fade (4.2s visible → 0.95s fade → `hidden = true`) on `.training-tip` ("Điểm canh") banner when entering/switching stations or restarting |

---

## 4. Key Source Files Map

### Exam Mode Core
- `src/world/ExamCourseData.ts` — 11-station coordinates, sightlines, 2D XZ wheel-segment sensors (`ống hơi`), AABB trigger zones, vertical/parallel bay geometry (`evaluateNearestBay`), curb zones, hill height profile.
- `src/world/ExamGrounds.ts` — Procedural 3D exam yard mesh builder (asphalt, lane markings, curbs, giant `B` markers, 2.52m 4-sided horizontal traffic lights, railway crossing, school building with PA speakers, grass islands & instanced trees/shrubs).
- `src/exam/ExamScoring.ts` — 100-point grading state machine, QCVN timers, 2D wheel-to-segment crossing checks, 4 direct-fail rules (`failReasonVi`/`failReasonEn`), random ECOTEK `D` emergency stop.
- `src/exam/ExamDemoDriver.ts` — Autonomous 11/11 demonstration driver with human-like tight-bay self-correction, in-place unstick/resume, and full blinker/gear/hazard choreography.
- `src/exam/ExamTrafficCars.ts` — Toggleable queued AI exam cars sharing the circuit and pausing the player's exam clock when queuing.
- `src/exam/ExamVoice.ts` — Vietnamese female PA announcer + tín-tong, blinker click, gear shift, and emergency alarm audio.

### Vehicle, Mirrors & Input
- `src/car/PracticeSedanRig.ts` — Corolla E180 visual rig, 3D seated driver, wheels, lights, turn signals, calibrated cockpit eye (`0.345, y, z`).
- `src/car/LiveMirrors.ts` — Real-time render-target wing mirrors pre-aimed at rear tire tracks + toggleable dip angle.
- `src/car/TrainingSteering.ts` — ±540° (`±1.5 vòng`) steering model, natural auto-caster return, hold-steering toggle, turn-count formatter.
- `src/car/DrivingInput.ts` — Keyboard + virtual wheel/pedals + seat-adjust input coordinator.
- `src/car/GamepadInput.ts` — Xbox / Machenike G5 gamepad + USB Racing Wheel auto-detection, anti-jitter curve, Dual-Rumble haptics.
- `src/car/VehiclePhysics.ts` — Rapier3D chassis/wheel physics, B1 creep (~3.5 km/h) & B2 half-clutch/hill-hold simulation.

### Camera, Core & UI
- `src/camera/CameraManager.ts` & `src/camera/MiniatureCamera.ts` — Follow (`Sau Xe`), Cockpit (`Khoang Lái`), Overview (`Toàn Cảnh`), touchpad pinch/2-finger scroll/touch pinch/`+/-` zoom, 90° left B-pillar glance (`Z`), right mirror glance (`V`).
- `src/core/Experience.ts` — Main app coordinator, lazy-loading Exam vs Scenic modes, wiring physics/scoring/audio/haptics/UI.
- `src/ui/PreStartDirector.ts` — Architectural Pre-Start screen with mode selector & Xbox guide dropdown.
- `src/ui/TrainingPanel.ts` — Exam HUD (100-pt scoreboard, Game Over banner, station dropdown, auto-fade sightline tip, seat adjuster, ±1.5v steering bar, gearbox card, 3-spoke virtual wheel & pedals).
- `src/debug/Overlay.ts` — Top-right audio/controls/help popovers, quarter-sun exit button, toast notifications.
- `src/ui/i18n.ts` — VI/EN localization strings.
- `src/styles/main.css` — Full styling for Pre-Start, Scenic HUD, and Exam HUD.
- `docs/HUONG_DAN_TAP_LAI.md` — Player-facing Vietnamese driving exam & Machenike G5 / keyboard guide.

---

## 5. Current Controls Summary (Exam Mode)

- **Keyboard:** `W/S` Gas/Brake (or Seat Forward/Back when Seat Adjust active), `A/D` Steer, `F` Fast Straighten, `↑/↓` Shift `P/R/N/D`, `Space` Handbrake, `Q/R` Left/Right Blinker, `H` Hazards, `Z` Hold 90° B-pillar glance, `V` Hold right-mirror glance, `C` Switch Camera, `+`/`-` Zoom in Overview/Follow, `E` Ignition, `L` Headlights, `X` Wipers.
- **Machenike G5 / Xbox Gamepad:** `Left Stick` Steer (±1.5 turns, auto-caster on release), `RT` Gas, `LT` Brake, `LB/RB` Left/Right Blinker, `A` Handbrake, `B` Hazards, `X` Camera, `Y` Hold Steering toggle, `D-Pad ↑/↓` Shift `P/R/N/D`, `R3` Fast Straighten, `L3` Reserved (`Nút chờ` — open for user to pick a function later).
- **Touchpad / Touch (Overview & Follow):** Drag / 1-finger drag to orbit; 2-finger pinch OR 2-finger scroll OR touchscreen 2-finger pinch to zoom.

---

## 6. Build & Test Commands

> **Windows PowerShell 5.1 note:** Do NOT chain with `&&`; use `; if ($?) { ... }`.

```powershell
# Dev server
npx vite --host 127.0.0.1 --port 5173

# Typecheck + production build
npm run build

# Primary automated Node tests
node scripts/test-exam-training.mjs
node scripts/test-cameras.mjs
node scripts/test-weather-atmosphere.mjs
node scripts/test-wildlife.mjs
node scripts/test-auto-cruise.mjs

# Whitespace / diff sanity check
git diff --check
```

**Latest verified test baseline (2026-12-24):**
- `npm run build` (`tsc && vite build`): **PASS** (note: `mode-exam` chunk is ~5 MB due to bundled Rapier WASM + exam modules — candidate for Phase 9 code-splitting).
- `node scripts/test-exam-training.mjs`: **PASS** (B1/B2 physics, 11 stations, 100-pt ExamScoring + QCVN timers, 2D XZ sensors, 4 direct-fail rules, full 11/11 Auto-Demo `352s, 100/100`).
- `node scripts/test-cameras.mjs`: **PASS**.
- Live Chrome verification (`http://127.0.0.1:5173/?mode=exam&skipIntro=1`): **PASS** (`0` console errors).

---

## 7. Remaining Roadmap & Next Priorities

1. **3D Visual Polish (Separate high-priority workstream)**
   - Audit & polish SLS AMG exterior/materials/cockpit and Japanese town (Scenic Mode).
   - Polish Exam Grounds visuals (lighting, road/curb textures, foliage, Corolla material/shadow polish, removing any subtle shadow acne on white paint if visible).
2. **Optional Exam Mode Polish (as requested by user)**
   - Decide binding for reserved `L3` button on Machenike G5 (e.g., quick B-pillar glance or horn/unstick).
   - Any further real-world B1/B2 sightline or bay-scoring refinements from user practice sessions.
   - Class C/D/E layouts remain explicitly deferred (`chưa phát triển nên bỏ qua`).
3. **Phase 9 — Performance Optimization, Audio Balance & Public HTTPS Release**
   - Split large `mode-exam` production bundle (~5 MB) / lazy-load Rapier WASM cleanly.
   - Profile sustained FPS, frame time, draw calls, and memory on laptop hardware.
   - Balance engine + PA voice + environmental audio mix and browser autoplay handling.
   - Verify asset licenses/provenance, cross-browser compatibility, and deploy publicly **only after explicit user approval** (also get explicit approval before pushing local commits to `origin/main`).

---

## 8. Working Rules & User Preferences

- **Language & Style:** Communicate in casual Vietnamese (`mày/tao`), concise and direct, with clickable `file://` links.
- **Autonomy:** Execute autonomously end-to-end; use at most 2 agents; only ask when a real product decision is missing.
- **Verification:** Never claim a UI, 3D, or driving change works from code/unit tests alone — always verify live in Chrome and inspect screenshots.
- **Git Safety:** Commit locally with conventional commit messages after passing build + tests + browser checks. **NEVER push**, force-push, or discard uncommitted work without explicit user approval.
- **Out of Scope:** Do NOT start VR/WebXR unless explicitly requested.

---

## 9. Starter Prompt for a New Session

Copy and paste this into a new session to continue immediately:

```text
Đọc file `D:\Projects\CarExperience\docs\HANDOFF.md` rồi kiểm tra nhanh `git status --short --branch` và `git log --oneline -10` để nắm đúng trạng thái hiện tại của dự án CarExperience. Giữ nguyên mọi quy tắc trong handoff (nói chuyện mày/tao ngắn gọn, không tự push git, test thật trên Chrome trước khi báo xong). Xong thì báo ngắn tình trạng hiện tại và hỏi tao muốn làm tiếp hạng mục nào!
```
