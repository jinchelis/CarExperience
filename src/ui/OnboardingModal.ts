import type { Language } from './i18n'

const STORAGE_KEY = 'car-exp-onboarding-accepted-v1'

const svgIcons = {
  route: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>`,
  controls: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.2"/><path d="M12 14.2V21M3.6 9.5h16.8"/></svg>`,
  mirror: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 10l3-2M7 14l6-4"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.2.64.75 1.09 1.42 1.1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
} as const

const copy = {
  vi: {
    step1Tab: '01 · Giới thiệu',
    step2Tab: '02 · Hướng dẫn',
    step3Tab: '03 · Chính sách',
    welcomeTitle: 'Chào mừng đến với Car Experience',
    welcomeLead: 'Hệ thống mô phỏng 11 bài thi sa hình hạng B (Số tự động / Số sàn) chuẩn QCVN dành cho học viên và giáo viên hướng dẫn — hoạt động trực tiếp trên trình duyệt, không cần cài đặt.',
    welcomeSpecs: [
      { label: 'Sa hình chuẩn QCVN (20 phút)', value: 'Đủ 11 bài liên hoàn, chấm điểm tự động 100/100. Tổng thời gian trên mô phỏng được nới lên 20 phút (so với 18 phút thực tế) để phù hợp thao tác máy tính/điện thoại.' },
      { label: 'Gương & Điểm canh thật', value: 'Gương chiếu hậu trực tiếp, chức năng cụp gương lùi, liếc cột B và chỉnh vị trí ghế.' },
      { label: 'Tương thích máy trường lái', value: 'Tự nhận diện cấu hình yếu, giữ nguyên gương và vạch canh kể cả ở mức đồ họa Cực thấp.' },
    ],
    guideTitle: 'Hướng dẫn sử dụng nhanh',
    guideSub: 'Tóm tắt ngắn gọn, dễ nhớ cho học viên mới và các thầy cô sát hạch:',
    guideItems: [
      {
        icon: svgIcons.route,
        label: 'Chọn chế độ tập',
        desc: 'Bấm "Vào Sân Tập Lái" → chọn "Thi Thật" để tự lái chấm điểm 100/100, bấm "Mô Phỏng" để xem xe chạy mẫu, hoặc chọn riêng từng bài ở thanh trên cùng.',
      },
      {
        icon: svgIcons.controls,
        label: 'Điều khiển xe',
        desc: 'Dùng phím W (Ga), S (Phanh), A/D (Lái trái/phải), F (Trả thẳng lái), Space (Phanh tay), Q/R (Xi-nhan Trái/Phải), H (Đèn khẩn cấp). Có thể chạm kéo trực tiếp nút GA / PHANH và Vô lăng trên màn hình.',
      },
      {
        icon: svgIcons.mirror,
        label: 'Canh điểm & Gương',
        desc: 'Chuyển sang góc nhìn "Khoang Lái" để ngồi trong xe. Giữ phím Z để liếc ngang cột B canh vạch dừng. Bấm "Cụp gương" khi ghép chuồng dọc/ngang và "Chỉnh ghế" để chỉnh tầm mắt.',
      },
      {
        icon: svgIcons.settings,
        label: 'Máy cấu hình yếu',
        desc: 'Bấm biểu tượng cài đặt ở góc trên phải để chuyển sang mức Thấp hoặc Cực thấp — tắt bớt cảnh phụ nhưng vẫn giữ trọn vẹn gương chiếu hậu và vạch cảm biến.',
      },
    ],
    policyTitle: 'Chính sách sử dụng & Bản quyền',
    policyBlocks: [
      {
        heading: 'Mục đích ôn luyện & Thời gian bài mô phỏng',
        body: 'Car Experience là công cụ mô phỏng hỗ trợ luyện tập kỹ năng sa hình hạng B. Tổng thời gian hoàn thành 11 bài trên hệ thống được điều chỉnh thành 20 phút (thay vì 18 phút thi thực tế) để phù hợp với thao tác bàn phím, chuột, cảm ứng và giúp học viên tập canh điểm thoải mái hơn. Điểm số chỉ phục vụ mục đích thực hành, không thay thế kỳ thi sát hạch chính thức.',
      },
      {
        heading: 'Bản quyền & Quyền sở hữu',
        body: '© Car Experience. Toàn bộ mã nguồn, giao diện, bố cục sân sa hình, âm thanh mô phỏng và tư liệu hiển thị thuộc quyền sở hữu độc quyền của tác giả. Nghiêm cấm sao chép, phân phối lại hoặc khai thác thương mại khi chưa có sự đồng ý bằng văn bản.',
      },
      {
        heading: 'Dữ liệu cục bộ trên thiết bị',
        body: 'Hệ thống không thu thập thông tin cá nhân. Các tùy chọn đồ họa, âm lượng loa và vị trí ghế chỉ được lưu cục bộ ngay trong trình duyệt trên thiết bị của bạn.',
      },
    ],
    agreeLabel: 'Tôi đã đọc và đồng ý với Hướng dẫn sử dụng & Chính sách bản quyền',
    back: 'Quay lại',
    next: 'Tiếp theo',
    finish: 'Đồng ý & Tiếp tục',
    close: 'Đóng',
    alertFirst: 'Chào mừng đến với Car Experience — Chúc bạn luyện tập thật hiệu quả và thi đạt 100/100.',
    alertReturn: 'Chào mừng bạn trở lại — Chúc bạn có buổi luyện tập thật suôn sẻ.',
  },
  en: {
    step1Tab: '01 · Overview',
    step2Tab: '02 · Guide',
    step3Tab: '03 · Policy',
    welcomeTitle: 'Welcome to Car Experience',
    welcomeLead: 'A browser-based simulator for all 11 official Vietnam Class B driving exam stations with live wing mirrors, 100-point automated scoring, and autonomous demonstration runs.',
    welcomeSpecs: [
      { label: 'Official 11-Station Rules (20 min)', value: 'Full QCVN 100-point scoring with a comfortable 20-minute simulator timer (vs 18 min in real exams) suited for keyboard, mouse, and touch controls.' },
      { label: 'Live Mirrors & Sightlines', value: 'Real cockpit wing mirrors, parking dip toggle, 90° B-pillar glance, and adjustable seating.' },
      { label: 'Low-Spec Ready', value: 'Auto-detects integrated school PCs while keeping mirrors and bay markings intact.' },
    ],
    guideTitle: 'Quick User Guide',
    guideSub: 'Plain-language controls for learners and driving instructors:',
    guideItems: [
      {
        icon: svgIcons.route,
        label: 'Practice Modes',
        desc: 'Click "Enter Exam Grounds" → choose "Start Exam" for 100-point scoring, "Auto Demo" to watch a reference run, or pick any single station from the top menu.',
      },
      {
        icon: svgIcons.controls,
        label: 'Driving Controls',
        desc: 'Use W (Gas), S (Brake), A/D (Steer), F (Straighten), Space (Handbrake), Q/R (Left/Right Signal), and H (Hazards) — or press and drag the on-screen GAS / BRAKE pedals and Wheel.',
      },
      {
        icon: svgIcons.mirror,
        label: 'Mirrors & Sightlines',
        desc: 'Switch to "Cockpit" to sit inside. Hold Z for a 90° left B-pillar glance, click "Dip Mirrors" for bay parking, and use "Seat" to fine-tune eye height.',
      },
      {
        icon: svgIcons.settings,
        label: 'Graphics Presets',
        desc: 'Open the top-right Settings icon to choose Low or Ultra-Low for older PCs — mirrors and parking sightlines remain active at every tier.',
      },
    ],
    policyTitle: 'Usage Policy & Copyright',
    policyBlocks: [
      {
        heading: 'Educational Purpose & 20-Minute Simulator Timer',
        body: 'Car Experience is a practice simulator for Class B driving skills. Total course time is extended to 20 minutes (compared to 18 minutes on real exam grounds) to comfortably accommodate keyboard, mouse, and touch input. Simulated results are for training only and do not replace official licensing exams.',
      },
      {
        heading: 'Ownership & Copyright',
        body: '© Car Experience. All source code, interface design, exam course layouts, audio, and visual assets are the exclusive property of the author. Unauthorized copying, redistribution, or commercial use is prohibited without written consent.',
      },
      {
        heading: 'Local Storage Only',
        body: 'No personal data is collected. Graphics settings, audio volume, and driver seat preferences are stored locally in your browser.',
      },
    ],
    agreeLabel: 'I have read and agree to the User Guide & Copyright Policy',
    back: 'Back',
    next: 'Continue',
    finish: 'Agree & Continue',
    close: 'Close',
    alertFirst: 'Welcome to Car Experience — Wishing you a productive practice session and a 100/100 score.',
    alertReturn: 'Welcome back — Wishing you a smooth and focused driving practice session.',
  },
} as const

export function hasAcceptedOnboarding(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function markOnboardingAccepted(): void {
  try {
    localStorage.setItem(STORAGE_KEY, '1')
  } catch { /* ignore storage errors */ }
}

/**
 * Editorial 3-step Welcome, User Guide & Policy Modal + restrained Top-Drop Notification Banner.
 * Designed strictly according to DESIGN.md (obsidian surface, warm champagne accent, hairline dividers, monochrome SVG icons).
 */
export class OnboardingModal {
  private readonly backdrop = document.createElement('div')
  private readonly dropAlert = document.createElement('div')
  private readonly dropAlertText = document.createElement('span')
  private readonly stepTabs: HTMLButtonElement[] = []
  private readonly bodyEl: HTMLElement
  private readonly backBtn: HTMLButtonElement
  private readonly nextBtn: HTMLButtonElement
  private readonly closeBtn: HTMLButtonElement
  private language: Language
  private step: 1 | 2 | 3 = 1
  private agreed = false
  private reviewMode = false
  private alertTimer = 0
  private isOpen = false

  constructor(container: HTMLElement, language: Language) {
    this.language = language

    this.dropAlert.className = 'onboarding-drop-alert'
    this.dropAlert.setAttribute('role', 'status')
    this.dropAlert.setAttribute('aria-live', 'polite')
    this.dropAlert.dataset.visible = 'false'
    this.dropAlert.innerHTML = `<span class="onboarding-drop-icon">${svgIcons.check}</span>`
    this.dropAlert.append(this.dropAlertText)

    this.backdrop.className = 'onboarding-backdrop'
    this.backdrop.hidden = true
    this.backdrop.setAttribute('role', 'dialog')
    this.backdrop.setAttribute('aria-modal', 'true')
    this.backdrop.innerHTML = `
      <div class="onboarding-card">
        <header class="onboarding-head">
          <nav class="onboarding-steps" role="tablist" aria-label="Onboarding steps">
            <button type="button" class="onboarding-step-tab" data-step="1" aria-selected="true"></button>
            <button type="button" class="onboarding-step-tab" data-step="2" aria-selected="false"></button>
            <button type="button" class="onboarding-step-tab" data-step="3" aria-selected="false"></button>
          </nav>
          <button type="button" class="onboarding-close" aria-label="Close" hidden>✕</button>
        </header>
        <div class="onboarding-body"></div>
        <footer class="onboarding-foot">
          <button type="button" class="onboarding-btn onboarding-btn-ghost" data-action="back" hidden></button>
          <button type="button" class="onboarding-btn onboarding-btn-primary" data-action="next"></button>
        </footer>
      </div>
    `

    container.append(this.dropAlert, this.backdrop)
    this.bodyEl = this.backdrop.querySelector('.onboarding-body')!
    this.backBtn = this.backdrop.querySelector('[data-action="back"]')!
    this.nextBtn = this.backdrop.querySelector('[data-action="next"]')!
    this.closeBtn = this.backdrop.querySelector('.onboarding-close')!

    this.backdrop.querySelectorAll<HTMLButtonElement>('.onboarding-step-tab').forEach(btn => {
      this.stepTabs.push(btn)
      btn.onclick = () => {
        const target = Number(btn.dataset.step) as 1 | 2 | 3
        if (this.reviewMode || target <= this.step) {
          this.step = target
          this.render()
        }
      }
    })

    this.backBtn.onclick = () => {
      if (this.step > 1) {
        this.step = (this.step - 1) as 1 | 2 | 3
        this.render()
      }
    }

    this.nextBtn.onclick = () => {
      if (this.step < 3) {
        this.step = (this.step + 1) as 1 | 2 | 3
        this.render()
        return
      }
      if (!this.agreed) return
      const firstTime = !hasAcceptedOnboarding()
      markOnboardingAccepted()
      this.close()
      if (firstTime) {
        this.showDropAlert(copy[this.language].alertFirst, 4200)
      }
    }

    this.closeBtn.onclick = () => this.close()
    this.backdrop.addEventListener('click', e => {
      if (this.reviewMode && e.target === this.backdrop) this.close()
    })
    window.addEventListener('keydown', this.onKeyDown)

    this.render()
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (!this.isOpen) return
    if (e.key === 'Escape' && this.reviewMode) {
      e.preventDefault()
      this.close()
    }
  }

  initOnLaunch(skipAutoModal = false) {
    if (hasAcceptedOnboarding()) {
      if (!skipAutoModal) {
        window.setTimeout(() => this.showDropAlert(copy[this.language].alertReturn, 3600), 320)
      }
      return
    }
    if (!skipAutoModal) {
      this.open(false, 1)
    }
  }

  open(reviewMode = true, startStep: 1 | 2 | 3 = 1) {
    this.reviewMode = reviewMode
    this.agreed = reviewMode || hasAcceptedOnboarding()
    this.step = startStep
    this.isOpen = true
    this.backdrop.hidden = false
    this.render()
  }

  close() {
    this.isOpen = false
    this.backdrop.hidden = true
  }

  showDropAlert(message: string, durationMs = 3800) {
    if (this.alertTimer) {
      window.clearTimeout(this.alertTimer)
      this.alertTimer = 0
    }
    this.dropAlertText.textContent = message
    this.dropAlert.dataset.visible = 'true'
    this.alertTimer = window.setTimeout(() => {
      this.dropAlert.dataset.visible = 'false'
      this.alertTimer = 0
    }, durationMs)
  }

  setLanguage(language: Language) {
    this.language = language
    this.render()
  }

  private render() {
    const t = copy[this.language]
    this.stepTabs[0]!.textContent = t.step1Tab
    this.stepTabs[1]!.textContent = t.step2Tab
    this.stepTabs[2]!.textContent = t.step3Tab
    this.stepTabs.forEach((tab, idx) => {
      const n = idx + 1
      tab.setAttribute('aria-selected', String(n === this.step))
      tab.dataset.done = String(n < this.step)
    })
    this.closeBtn.hidden = !this.reviewMode
    this.closeBtn.setAttribute('aria-label', t.close)
    this.backBtn.textContent = t.back
    this.backBtn.hidden = this.step === 1

    if (this.step === 1) {
      this.bodyEl.innerHTML = `
        <div class="onboarding-welcome">
          <h2 class="onboarding-title">${t.welcomeTitle}</h2>
          <p class="onboarding-lead">${t.welcomeLead}</p>
          <dl class="onboarding-spec-list">
            ${t.welcomeSpecs.map(s => `
              <div class="onboarding-spec-row">
                <dt>${s.label}</dt>
                <dd>${s.value}</dd>
              </div>
            `).join('')}
          </dl>
        </div>
      `
      this.nextBtn.textContent = t.next
      this.nextBtn.disabled = false
    } else if (this.step === 2) {
      this.bodyEl.innerHTML = `
        <div class="onboarding-guide">
          <h2 class="onboarding-title">${t.guideTitle}</h2>
          <p class="onboarding-sub">${t.guideSub}</p>
          <ul class="onboarding-guide-list">
            ${t.guideItems.map(item => `
              <li class="onboarding-guide-row">
                <div class="onboarding-guide-meta">
                  <span class="onboarding-guide-icon">${item.icon}</span>
                  <h3>${item.label}</h3>
                </div>
                <p>${item.desc}</p>
              </li>
            `).join('')}
          </ul>
        </div>
      `
      this.nextBtn.textContent = t.next
      this.nextBtn.disabled = false
    } else {
      this.bodyEl.innerHTML = `
        <div class="onboarding-policy">
          <h2 class="onboarding-title">${t.policyTitle}</h2>
          <div class="onboarding-policy-scroll">
            ${t.policyBlocks.map(b => `
              <section class="onboarding-policy-block">
                <h3>${b.heading}</h3>
                <p>${b.body}</p>
              </section>
            `).join('')}
          </div>
          <label class="onboarding-agree">
            <input type="checkbox" class="onboarding-agree-input" ${this.agreed ? 'checked' : ''} />
            <span>${t.agreeLabel}</span>
          </label>
        </div>
      `
      const cb = this.bodyEl.querySelector<HTMLInputElement>('.onboarding-agree-input')!
      cb.onchange = () => {
        this.agreed = cb.checked
        this.nextBtn.disabled = !this.agreed
      }
      this.nextBtn.textContent = this.reviewMode ? t.close : t.finish
      this.nextBtn.disabled = !this.agreed
    }
    this.bodyEl.scrollTop = 0
  }

  dispose() {
    if (this.alertTimer) window.clearTimeout(this.alertTimer)
    window.removeEventListener('keydown', this.onKeyDown)
    this.dropAlert.remove()
    this.backdrop.remove()
  }
}
