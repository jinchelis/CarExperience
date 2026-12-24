import type { Language } from './i18n'

const STORAGE_KEY = 'car-exp-onboarding-accepted-v1'

const copy = {
  vi: {
    step1Tab: '1. Chào mừng',
    step2Tab: '2. Hướng dẫn',
    step3Tab: '3. Chính sách',
    welcomeBadge: 'HỆ THỐNG MÔ PHỎNG SÁT HẠCH LÁI XE',
    welcomeTitle: 'Chào mừng đến với Car Experience',
    welcomeLead: 'Nền tảng mô phỏng 11 bài thi sa hình hạng B1 / B2 chuẩn QCVN với gương chiếu hậu thật, chấm điểm tự động 100/100 và chế độ xe chạy mẫu trực quan.',
    welcomeBullets: [
      'Chạy trực tiếp trên trình duyệt — tối ưu cho cả máy tính trường sát hạch lẫn laptop, điện thoại.',
      'Đầy đủ 11 bài thi sa hình: Xuất phát, Dốc Đề-pa, Đôi đũa & Chữ Z, Ngã tư, Chữ S, Ghép dọc, Đường sắt, Tăng tốc, Ghép ngang, Kết thúc & Tình huống khẩn cấp.',
      'Hãy xem nhanh hướng dẫn ngắn ở bước tiếp theo để làm quen dễ dàng chỉ trong 1 phút.',
    ],
    guideTitle: 'Hướng dẫn sử dụng đơn giản',
    guideSub: 'Dành cho học viên mới và các thầy cô sát hạch — dễ nhớ, không cần biết kỹ thuật:',
    guideItems: [
      {
        icon: '🚗',
        title: 'Chọn cách tập',
        desc: 'Bấm "Vào Sân Tập Lái" → chọn "Thi Thật" để tự lái chấm điểm 100/100, bấm "Mô Phỏng" để xem xe tự chạy mẫu, hoặc chọn riêng 1 bài ở thanh trên cùng.',
      },
      {
        icon: '⌨️',
        title: 'Lái xe bằng phím hoặc chạm màn hình',
        desc: 'Phím W (Ga), S (Phanh), A/D (Đánh lái), F (Trả thẳng lái), Space (Phanh tay), Q/R (Xi-nhan Trái/Phải), H (Đèn khẩn cấp). Trên điện thoại hoặc chuột có thể bấm giữ nút GA / PHANH và Vô lăng.',
      },
      {
        icon: '🪞',
        title: 'Canh điểm & Gương chiếu hậu',
        desc: 'Bấm "Khoang Lái" để ngồi trong xe. Giữ phím Z để liếc ngang cột B canh vạch dừng. Bấm "Cụp gương" để soi bánh sau khi ghép chuồng dọc/ngang, và "Chỉnh ghế" để chỉnh tầm nhìn.',
      },
      {
        icon: '⚙️',
        title: 'Tối ưu cho máy cấu hình yếu',
        desc: 'Bấm biểu tượng bánh răng ⚙ góc trên phải để chọn mức đồ họa Thấp hoặc Cực thấp — máy chạy mượt mà vẫn giữ nguyên gương chiếu hậu và vạch canh.',
      },
    ],
    policyTitle: 'Chính sách sử dụng & Bản quyền',
    policyBlocks: [
      {
        heading: '1. Mục đích luyện tập',
        body: 'Car Experience là phần mềm mô phỏng hỗ trợ học viên và giáo viên ôn luyện kỹ năng sa hình lái xe hạng B1/B2. Kết quả chấm điểm chỉ mang tính chất tham khảo ôn tập, không thay thế chứng chỉ hay kỳ thi sát hạch chính thức.',
      },
      {
        heading: '2. Quyền sở hữu & Bản quyền (Copyright)',
        body: '© Car Experience. Toàn bộ mã nguồn, giao diện, thiết kế sân sa hình, âm thanh mô phỏng và nội dung hiển thị đều thuộc quyền sở hữu độc quyền của tác giả. Nghiêm cấm sao chép, chỉnh sửa, phân phối lại hoặc khai thác thương mại dưới mọi hình thức khi chưa có sự đồng ý bằng văn bản của chủ sở hữu.',
      },
      {
        heading: '3. Quyền riêng tư & Dữ liệu thiết bị',
        body: 'Hệ thống không thu thập thông tin cá nhân. Các tùy chọn đồ họa, âm lượng loa và vị trí ghế chỉ được lưu cục bộ trên trình duyệt của thiết bị bạn đang sử dụng.',
      },
    ],
    agreeLabel: 'Tôi đã đọc và đồng ý với Hướng dẫn & Chính sách sử dụng',
    back: '← Quay lại',
    next: 'Tiếp theo →',
    finish: 'Đồng ý & Bắt đầu ✓',
    close: 'Đóng',
    alertFirst: '🎉 Chào mừng bạn đến với Car Experience! Chúc bạn luyện tập vui vẻ và thi đạt 100/100!',
    alertReturn: '👋 Chào mừng trở lại! Chúc bạn có buổi luyện tập thật hiệu quả!',
  },
  en: {
    step1Tab: '1. Welcome',
    step2Tab: '2. Quick Guide',
    step3Tab: '3. Policy',
    welcomeBadge: 'DRIVING EXAM SIMULATOR',
    welcomeTitle: 'Welcome to Car Experience',
    welcomeLead: 'Practice all 11 official Vietnam B1/B2 driving exam stations with live wing mirrors, 100-point scoring, and an autonomous demonstration mode.',
    welcomeBullets: [
      'Runs right in your browser — optimized for both driving-school PCs and modern laptops or phones.',
      'Full 11-station course: Start, Hill Start, Wheel Track & Z-Turn, Signals, S-Curve, Vertical & Parallel Parking, Railway, Speed Change, Finish & Emergency Hazard.',
      'Take a quick 1-minute look at the guide on the next step to get started effortlessly.',
    ],
    guideTitle: 'Simple User Guide',
    guideSub: 'Written clearly for learners and driving instructors:',
    guideItems: [
      {
        icon: '🚗',
        title: 'Choose How to Practice',
        desc: 'Click "Enter Exam Grounds" → choose "Start Exam" for 100-point scoring, "Auto Demo" to watch a model run, or pick any single station from the top dropdown.',
      },
      {
        icon: '⌨️',
        title: 'Keyboard or On-Screen Controls',
        desc: 'Use W (Gas), S (Brake), A/D (Steer), F (Straighten), Space (Handbrake), Q/R (Left/Right Signal), H (Hazards) — or press & drag the on-screen GAS / BRAKE pedals and Wheel.',
      },
      {
        icon: '🪞',
        title: 'Mirrors & Sightlines',
        desc: 'Switch to "Cockpit" to sit inside. Hold Z for a 90° left B-pillar glance. Click "Dip Mirrors" for bay parking, and "Seat" to adjust your eye position.',
      },
      {
        icon: '⚙️',
        title: 'Weak / School PC Optimization',
        desc: 'Click the ⚙ Settings icon (top-right) to choose Low or Ultra-Low graphics — mirrors and parking sightlines always stay enabled.',
      },
    ],
    policyTitle: 'Usage Policy & Copyright',
    policyBlocks: [
      {
        heading: '1. Educational Purpose',
        body: 'Car Experience is a driving-exam practice simulator designed for B1/B2 training. Simulated scores are for practice only and do not replace official licensing exams.',
      },
      {
        heading: '2. Ownership & Copyright',
        body: '© Car Experience. All source code, UI design, exam course layouts, audio, and assets are the exclusive intellectual property of the author. Unauthorized copying, redistribution, or commercial use is strictly prohibited without prior written consent.',
      },
      {
        heading: '3. Local Device Storage',
        body: 'No personal data is collected. Graphics presets, audio volume, and seat preferences are stored locally in your browser only.',
      },
    ],
    agreeLabel: 'I have read and agree to the User Guide & Usage Policy',
    back: '← Back',
    next: 'Next →',
    finish: 'Agree & Continue ✓',
    close: 'Close',
    alertFirst: '🎉 Welcome to Car Experience! Have a fun practice session and ace 100/100!',
    alertReturn: '👋 Welcome back! Wishing you a great driving practice session!',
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
 * 3-step First-Visit Welcome, Non-Technical Guide & Copyright/Policy Modal
 * plus animated top-drop alert banner ("Chúc bạn luyện tập vui vẻ" / "Chào mừng trở lại!").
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
    this.dropAlert.append(this.dropAlertText)

    this.backdrop.className = 'onboarding-backdrop'
    this.backdrop.hidden = true
    this.backdrop.setAttribute('role', 'dialog')
    this.backdrop.setAttribute('aria-modal', 'true')
    this.backdrop.innerHTML = `
      <div class="onboarding-card">
        <div class="onboarding-head">
          <div class="onboarding-steps" role="tablist">
            <button type="button" class="onboarding-step-tab" data-step="1" aria-selected="true"></button>
            <button type="button" class="onboarding-step-tab" data-step="2" aria-selected="false"></button>
            <button type="button" class="onboarding-step-tab" data-step="3" aria-selected="false"></button>
          </div>
          <button type="button" class="onboarding-close" aria-label="Close" hidden>✕</button>
        </div>
        <div class="onboarding-body"></div>
        <div class="onboarding-foot">
          <button type="button" class="onboarding-btn onboarding-btn-ghost" data-action="back" hidden></button>
          <button type="button" class="onboarding-btn onboarding-btn-primary" data-action="next"></button>
        </div>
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
        this.showDropAlert(copy[this.language].alertFirst, 4400)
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

  /** Called once on app startup (skipped during automatic settings reloads). */
  initOnLaunch(skipAutoModal = false) {
    if (hasAcceptedOnboarding()) {
      if (!skipAutoModal) {
        window.setTimeout(() => this.showDropAlert(copy[this.language].alertReturn, 3800), 320)
      }
      return
    }
    if (!skipAutoModal) {
      this.open(false, 1)
    }
  }

  /** Opens the modal (reviewMode = true allows jumping to any tab & closing freely). */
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

  showDropAlert(message: string, durationMs = 4000) {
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
          <span class="onboarding-badge">${t.welcomeBadge}</span>
          <h2 class="onboarding-title">${t.welcomeTitle}</h2>
          <p class="onboarding-lead">${t.welcomeLead}</p>
          <ul class="onboarding-bullets">
            ${t.welcomeBullets.map(b => `<li>${b}</li>`).join('')}
          </ul>
        </div>
      `
      this.nextBtn.textContent = t.next
      this.nextBtn.disabled = false
    } else if (this.step === 2) {
      this.bodyEl.innerHTML = `
        <div class="onboarding-guide">
          <h2 class="onboarding-title">${t.guideTitle}</h2>
          <p class="onboarding-sub">${t.guideSub}</p>
          <div class="onboarding-guide-grid">
            ${t.guideItems.map(item => `
              <article class="onboarding-guide-item">
                <span class="onboarding-guide-icon" aria-hidden="true">${item.icon}</span>
                <div>
                  <h3>${item.title}</h3>
                  <p>${item.desc}</p>
                </div>
              </article>
            `).join('')}
          </div>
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
