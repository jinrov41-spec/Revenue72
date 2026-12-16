'use strict';

/**
 * 판매 상태 및 결제·문의 채널 설정 (승인 후 링크만 채우면 즉시 반영)
 */
const ORDERDESK_CONFIG = {
  releaseMode: 'live', // 'pre_launch' | 'live'
  standardCheckoutUrl: 'https://ctee.kr/item/store/125127',
  starterCheckoutUrl: '', // 프로 멀티·가이드 팩은 크티 옵션 등록 전까지 index.html 카카오 문의 링크 유지
  contactEmail: 'jinrov72@gmail.com',
  openChatUrl: 'https://open.kakao.com/o/swGMGB1i',
};

// 1. Native <dialog> light-dismiss fallback for browsers without closedBy (e.g. Safari)
function installDialogLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;

  const isOutside = (event, dialog) => {
    const r = dialog.getBoundingClientRect();
    return (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    );
  };

  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dialog)) {
        dialog.close();
      }
    });
  }
}

// 2. Lightbox modal for screenshots
function initLightbox() {
  const dialog = document.getElementById('lightbox-dialog');
  const img = document.getElementById('lightbox-img');
  const caption = document.getElementById('lightbox-caption');
  if (!dialog || !img || !caption) return;

  for (const btn of document.querySelectorAll('[data-lightbox-src]')) {
    btn.addEventListener('click', () => {
      const src = btn.getAttribute('data-lightbox-src');
      const cap = btn.getAttribute('data-lightbox-caption') || '';
      const thumb = btn.querySelector('img');
      img.src = src;
      img.alt = thumb ? thumb.alt : cap;
      caption.textContent = cap;
      dialog.showModal();
    });
  }

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });
}

// 3. Accessible Tabs (supports native focusgroup + fallback keyboard navigation + hidden=until-found)
function initTabs() {
  const tablist = document.querySelector('[role="tablist"]');
  if (!tablist) return;

  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
  const panels = tabs.map((tab) =>
    document.querySelector(`[role="tabpanel"][aria-labelledby="${tab.id}"]`)
  );

  function selectTab(targetTab, moveFocus = false) {
    tabs.forEach((tab, idx) => {
      const selected = tab === targetTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.toggleAttribute('focusgroupstart', selected);
      if (!('focusGroup' in HTMLElement.prototype)) {
        tab.tabIndex = selected ? 0 : -1;
      }
      const panel = panels[idx];
      if (panel) {
        if (selected) {
          panel.removeAttribute('hidden');
          panel.tabIndex = 0;
        } else {
          panel.setAttribute('hidden', 'until-found');
          panel.removeAttribute('tabindex');
        }
      }
    });

    targetTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (moveFocus) targetTab.focus();
  }

  tabs.forEach((tab, idx) => {
    if (!('focusGroup' in HTMLElement.prototype)) {
      tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
    }

    tab.addEventListener('click', () => selectTab(tab));

    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        selectTab(tabs[(idx + 1) % tabs.length], true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectTab(tabs[(idx - 1 + tabs.length) % tabs.length], true);
      } else if (e.key === 'Home') {
        e.preventDefault();
        selectTab(tabs[0], true);
      } else if (e.key === 'End') {
        e.preventDefault();
        selectTab(tabs[tabs.length - 1], true);
      }
    });

    const panel = panels[idx];
    if (panel) {
      panel.addEventListener('beforematch', () => selectTab(tab));
    }
  });
}

// 4. Time savings calculator
function initCalculator() {
  const clientsEl = document.getElementById('calc-clients');
  const daysEl = document.getElementById('calc-days');
  const minsEl = document.getElementById('calc-minutes');
  const hoursOut = document.getElementById('calc-saved-hours');
  const detailOut = document.getElementById('calc-detail');
  if (!clientsEl || !daysEl || !minsEl || !hoursOut || !detailOut) return;

  const clampNum = (val, min, max, fallback) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  function update() {
    const clients = clampNum(clientsEl.value, 1, 200, 8);
    const days = clampNum(daysEl.value, 1, 31, 20);
    const mins = clampNum(minsEl.value, 1, 120, 8);

    const totalHours = (clients * days * mins) / 60;
    const savedHours = totalHours * 0.7;
    const remainingHours = totalHours - savedHours;

    hoursOut.textContent = savedHours.toFixed(1);
    detailOut.textContent =
      `현재 추정 월 수작업 ${totalHours.toFixed(1)}시간 → 도입 후 약 ${remainingHours.toFixed(1)}시간 (최초 1회 양식 매핑 설정 시간 제외)`;
  }

  for (const el of [clientsEl, daysEl, minsEl]) {
    el.addEventListener('input', update);
  }
  update();
}

// 5. Pricing / Inquiry dialog wiring
function initInquiryDialog() {
  const dialog = document.getElementById('inquiry-dialog');
  const tierLabel = document.getElementById('inquiry-tier-label');
  const statusText = document.getElementById('inquiry-status-text');
  const contactBox = document.getElementById('inquiry-contact-box');
  const templatePre = document.getElementById('inquiry-template-text');
  const copyBtn = document.getElementById('copy-inquiry-btn');
  const copyFeedback = document.getElementById('copy-feedback');
  if (!dialog || !tierLabel || !statusText || !contactBox || !templatePre || !copyBtn) return;

  for (const trigger of document.querySelectorAll('[data-action="inquire"]')) {
    const tier = trigger.getAttribute('data-tier');
    const isStarter = tier === 'starter';
    const initialUrl = isStarter
      ? ORDERDESK_CONFIG.starterCheckoutUrl
      : ORDERDESK_CONFIG.standardCheckoutUrl;

    if (ORDERDESK_CONFIG.releaseMode === 'live' && initialUrl) {
      trigger.setAttribute('href', initialUrl);
      trigger.setAttribute('target', '_blank');
      trigger.setAttribute('rel', 'noopener noreferrer');
    }

    trigger.addEventListener('click', (e) => {
      const checkoutUrl = isStarter
        ? ORDERDESK_CONFIG.starterCheckoutUrl
        : ORDERDESK_CONFIG.standardCheckoutUrl;

      if (ORDERDESK_CONFIG.releaseMode === 'live' && checkoutUrl) {
        trigger.setAttribute('href', checkoutUrl);
        trigger.setAttribute('target', '_blank');
        trigger.setAttribute('rel', 'noopener noreferrer');
        return;
      }

      e.preventDefault();
      tierLabel.textContent = isStarter
        ? '선택 구성: 프로 멀티·가이드 팩 (2PC 영구 · 129,000원)'
        : '선택 구성: 스탠다드 1PC 영구 라이선스 (99,000원)';

      statusText.textContent = isStarter
        ? '프로 멀티·가이드 팩(129,000원)은 동일 사업장 2PC 영구 라이선스(69,000원 절약) + 5단계 가이드 영상(MP4) + 업종별/월말정산 .xlsx 템플릿 4종 + 직원 인수인계 1장 체크리스트 + 비동기 1회 양식 호환성 점검이 포함된 패키지입니다.'
        : 'Windows 11 실기기 검증이 완료되었습니다. 아래 공식 문의 채널로 연락 주시면 체험 및 양식 호환 여부를 확인해 드립니다.';

      contactBox.replaceChildren();
      const actions = document.createElement('div');
      actions.className = 'contact-actions';

      if (ORDERDESK_CONFIG.openChatUrl) {
        const chatLink = document.createElement('a');
        chatLink.href = ORDERDESK_CONFIG.openChatUrl;
        chatLink.target = '_blank';
        chatLink.rel = 'noopener noreferrer';
        chatLink.className = 'btn btn-primary btn-sm';
        chatLink.textContent = '1순위 · 카카오톡 1:1 문의 열기';
        actions.appendChild(chatLink);
      }

      const mailLink = document.createElement('a');
      mailLink.href = `mailto:${ORDERDESK_CONFIG.contactEmail}?subject=${encodeURIComponent('[발주데스크 문의] ' + (isStarter ? '스타터 패키지' : '스탠다드'))}`;
      mailLink.className = 'btn btn-secondary btn-sm';
      mailLink.textContent = `이메일 보내기 (${ORDERDESK_CONFIG.contactEmail})`;
      actions.appendChild(mailLink);
      contactBox.appendChild(actions);

      const note = document.createElement('p');
      note.className = 'contact-note';
      note.textContent = '※ 개인 메일과 겸용 중이므로 이메일 문의 시 제목에 반드시 [발주데스크 문의]를 포함해 주세요.';
      contactBox.appendChild(note);

      templatePre.textContent =
        `[발주데스크 도입/체험 문의]\n` +
        `1. 희망 구성: ${isStarter ? '프로 멀티·가이드 팩 (2PC 영구 · 129,000원)' : '스탠다드 (99,000원)'}\n` +
        `2. 사용 PC 환경: Windows 11 x64 / Microsoft Excel (예/아니오)\n` +
        `3. 발주서 파일 형식: XLSX / CSV (예상 거래처 수:  곳)\n` +
        `4. 요청사항: (민감정보 제외 3~5행 샘플 호환 점검 요청 등)`;

      copyFeedback.textContent = '';
      dialog.showModal();
    });
  }

  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(templatePre.textContent);
      copyFeedback.textContent = '복사되었습니다.';
    } catch {
      copyFeedback.textContent = '직접 드래그하여 복사해 주세요.';
    }
  });

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });
}

installDialogLightDismissFallback();
initLightbox();
initTabs();
initCalculator();
initInquiryDialog();
