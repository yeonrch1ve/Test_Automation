let currentTabId = null;
let latestAuditData = null; 

// 이미지 파일 없이 크롬 툴바 아이콘을 브라우저 메모리상에서 동적으로 그리는 함수
function setDynamicToolbarIcon() {
  const sizes = [16, 48]; // 툴바용(16), 확장프로그램 관리자용(48)
  const iconData = {};

  sizes.forEach(size => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // 1. 투명 배경 리셋
    ctx.clearRect(0, 0, size, size);

    // 2. 해상도 비율 스케일링
    const scale = size / 24;
    ctx.scale(scale, scale);

    // 3. 트렌디한 블루~퍼플 그라데이션 선 설정
    const gradient = ctx.createLinearGradient(0, 0, 24, 24);
    gradient.addColorStop(0, '#007bc0');
    gradient.addColorStop(1, '#4f46e5');
    ctx.strokeStyle = gradient;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 4. 돋보기 원형 렌즈 레이아웃
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(11, 11, 6, 0, 2 * Math.PI);
    ctx.stroke();

    // 5. 돋보기 손잡이 레이아웃
    ctx.beginPath();
    ctx.moveTo(16, 16);
    ctx.lineTo(21, 21);
    ctx.stroke();

    // 6. 접근성 진단 성공을 상징하는 내부 체크마크(✓) 포인트
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(9, 11);
    ctx.lineTo(10.5, 12.5);
    ctx.lineTo(13.5, 9.5);
    ctx.stroke();

    // 이미지 데이터 추출
    iconData[size] = ctx.getImageData(0, 0, size, size);
  });

  // 크롬 시스템 아이콘으로 동적 강제 매핑
  chrome.action.setIcon({ imageData: iconData });
}

// 팝업이 열릴 때 브라우저 창의 최상단 활성 탭을 안전하게 고정 획득
async function init() {
  // 동적 아이콘 생성 엔진 가동
  setDynamicToolbarIcon();

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;
    
    currentTabId = tab.id;

    chrome.scripting.executeScript({
      target: { tabId: currentTabId },
      func: () => {
        return { width: window.innerWidth, height: window.innerHeight, title: document.title };
      }
    }, (results) => {
      if (chrome.runtime.lastError) {
        document.getElementById('vpInfo').innerText = "불가";
        document.getElementById('titleInfo').innerText = "크롬 기본 페이지 등은 검사할 수 없습니다.";
        return;
      }
      if (results && results[0] && results[0].result) {
        const res = results[0].result;
        document.getElementById('vpInfo').innerText = `${res.width} x ${res.height}`;
        document.getElementById('titleInfo').innerText = res.title;
      }
    });
  } catch (e) {
    console.error("초기화 실패:", e);
  }
}

document.addEventListener('DOMContentLoaded', init);

// --- [1] Touch Target 크기 시각화 토글 이벤트 ---
document.getElementById('targetSizeToggle').addEventListener('change', async (e) => {
  if (!currentTabId) return;
  const isChecked = e.target.checked;

  if (isChecked) {
    chrome.scripting.executeScript({
      target: { tabId: currentTabId },
      func: () => window.innerWidth
    }, (results) => {
      if (!results || !results[0]) return;
      const width = results[0].result;
      const allowedWidths = [1920, 320, 375];
      if (!allowedWidths.includes(width)) {
        alert(`⚠️ 경고: 현재 뷰포트 너비는 ${width}px입니다.\nTouch Target 시각화는 1920px, 320px, 375px 해상도에서만 지원됩니다.`);
        e.target.checked = false; 
        return;
      }
      chrome.scripting.executeScript({ target: { tabId: currentTabId }, function: injectTargetHighlighter });
    });
  } else {
    chrome.scripting.executeScript({ target: { tabId: currentTabId }, function: removeTargetHighlighter });
  }
});

// --- [2] Text Spacing 스타일 강제 적용 토글 이벤트 ---
document.getElementById('textSpacingToggle').addEventListener('change', async (e) => {
  if (!currentTabId) return;
  if (e.target.checked) {
    chrome.scripting.executeScript({ target: { tabId: currentTabId }, function: injectTextSpacing });
  } else {
    chrome.scripting.executeScript({ target: { tabId: currentTabId }, function: removeTextSpacing });
  }
});

// --- [3] 기타 접근성 항목 스캔 버튼 이벤트 ---
document.getElementById('runAuditBtn').addEventListener('click', async () => {
  if (!currentTabId) {
    alert("스캔할 수 있는 활성화된 웹페이지 탭이 없습니다.");
    return;
  }

  chrome.scripting.executeScript({
    target: { tabId: currentTabId },
    function: runRemainingAudit,
  }, (results) => {
    if (chrome.runtime.lastError) {
      alert("이 페이지에서는 스캔 스크립트를 실행할 수 없습니다.");
      return;
    }
    if (results && results[0] && results[0].result) {
      latestAuditData = results[0].result; 
      displayAuditResults(latestAuditData, currentTabId);
      document.getElementById('exportReportBtn').style.display = 'block'; 
    }
  });
});

// --- [4] 보고서 출력 기능 (커스텀 파일명 다운로드 로직 적용) ---
document.getElementById('exportReportBtn').addEventListener('click', () => {
  if (!latestAuditData) return;

  const categories = [
    { title: "❌ 이미지/Alt 오류", items: latestAuditData.imgIssues, color: "#dc3545" },
    { title: "🚩 페이지 Title 오류", items: latestAuditData.titleIssues, color: "#dc3545" },
    { title: "🖼️ Iframe Title 오류", items: latestAuditData.iframeIssues, color: "#dc3545" },
    { title: "ℹ️ 헤딩 마크업 구조", items: latestAuditData.headings, color: "#0d6efd" },
    { title: "⚠️ 링크/HREF 오류", items: latestAuditData.linkIssues, color: "#fd7e14" },
    { title: "🏷️ ARIA 레이블 오류", items: latestAuditData.ariaIssues, color: "#fd7e14" },
    { title: "🔗 새 창 안내 오류", items: latestAuditData.windowIssues, color: "#dc3545" }
  ];

  let sectionsHtml = "";
  categories.forEach(cat => {
    sectionsHtml += `
      <div class="report-section">
        <h2 style="border-left: 5px solid ${cat.color};">${cat.title} (${cat.items.length})</h2>
        ${cat.items.length === 0 ? '<p class="no-issue">탐지된 접근성 이슈가 없습니다. 정상입니다.</p>' : ''}
        <div class="cards-grid">
          ${cat.items.map((item, idx) => `
            <div class="issue-card">
              <div class="card-header">
                <span class="badge" style="background:${cat.color}">${item.tag}</span>
                <strong>Issue #${idx + 1}</strong>
              </div>
              <div class="card-body">
                <p class="issue-desc"><strong>현상:</strong> ${item.text}</p>
                ${item.cleanText ? `<p class="issue-desc"><strong>내용:</strong> ${item.cleanText}</p>` : ''}
                ${item.outerHtml ? `<div class="code-box"><pre><code>${escapeHtml(item.outerHtml)}</code></pre></div>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  });

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>웹 접근성 진단 보고서</title>
      <style>
        body { font-family: 'Segoe UI', system-ui, sans-serif; background: #f8fafc; color: #1e293b; padding: 40px 20px; margin: 0; line-height: 1.6; }
        .container { max-width: 1100px; margin: 0 auto; position: relative; }
        .header { background: linear-gradient(135deg, #007bc0, #005684); color: white; padding: 30px; border-radius: 12px; margin-bottom: 30px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
        .header h1 { margin: 0 0 10px 0; font-size: 28px; }
        .meta-info { font-size: 14px; opacity: 0.9; }
        
        .utility-bar { display: flex; justify-content: flex-end; margin-bottom: 20px; }
        .print-btn { 
          background-color: #0284c7; color: white; border: none; padding: 10px 20px; 
          font-size: 14px; font-weight: bold; border-radius: 6px; cursor: pointer; 
          display: flex; align-items: center; gap: 8px; transition: background 0.2s;
          box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        .print-btn:hover { background-color: #0369a1; }

        .report-section { background: white; padding: 24px; border-radius: 12px; margin-bottom: 25px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
        .report-section h2 { margin-top: 0; padding-left: 12px; font-size: 18px; color: #0f172a; }
        .no-issue { color: #828b94; font-size: 13px; background: #f1f5f9; padding: 12px; border-radius: 6px; }
        .cards-grid { display: grid; grid-template-columns: 1fr; gap: 16px; margin-top: 15px; }
        .issue-card { border: 1px solid #e2e8f0; border-radius: 8px; background: #ffffff; padding: 16px; page-break-inside: avoid; }
        .card-header { font-size: 13px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 12px; display: flex; align-items: center; }
        .badge { color: white; padding: 2px 6px; border-radius: 4px; font-size: 11px; font-weight: bold; margin-right: 10px; }
        .issue-desc { margin: 0 0 8px 0; font-size: 14px; color: #334155; }
        .code-box { background: #1e1e1e; border-radius: 6px; padding: 12px; overflow-x: auto; max-height: 200px; margin-top: 10px; }
        .code-box pre { margin: 0; }
        .code-box code { color: #9cdcfe; font-family: 'Consolas', monospace; font-size: 12px; white-space: pre-wrap; word-break: break-all; }
        
        footer { margin-top: 40px; text-align: center; font-size: 12px; color: #94a3b8; }

        @media print {
          body { background: white; padding: 0; color: #000; }
          .container { max-width: 100%; }
          .utility-bar { display: none !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .report-section { box-shadow: none; border: 1px solid #cbd5e1; page-break-inside: auto; }
          .issue-card { page-break-inside: avoid; border: 1px solid #cbd5e1; }
          .code-box { max-height: none; overflow: visible; background: #f1f5f9 !important; border: 1px solid #cbd5e1; }
          .code-box code { color: #0f172a !important; }
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="utility-bar">
          <button class="print-btn" onclick="window.print()">
            🖨️ PDF 문서로 인쇄/저장하기
          </button>
        </div>

        <div class="header">
          <h1>Web Accessibility Audit Report</h1>
          <div class="meta-info">
            <strong>Target Page Title:</strong> ${latestAuditData.metaTitle || '-'}<br>
            <strong>Generated Date:</strong> ${new Date().toLocaleString()}
          </div>
        </div>
        ${sectionsHtml}

        <footer>
          Copyright 2026. <strong>yeonrch1ve</strong> All rights reserved.
        </footer>
      </div>
    </body>
    </html>
  `;

  const blob = new Blob([htmlContent], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  
  const rawTitle = latestAuditData.metaTitle || 'Untitled';
  const cleanTitle = rawTitle.replace(/[\\/:*?"<>|]/g, '');
  
  a.href = url;
  a.download = `${cleanTitle}_Report.html`;
  
  document.body.appendChild(a);
  a.click();
  
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
});

// 진단 결과 리스트 출력
function displayAuditResults(data, tabId) {
  const listContainer = document.getElementById('resultList');
  listContainer.innerHTML = '';

  const renderSection = (title, items, typeClass) => {
    const sTitle = document.createElement('span');
    sTitle.className = 'section-title';
    sTitle.innerText = `${title} (${items.length})`;
    listContainer.appendChild(sTitle);

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'item'; empty.style.color = '#999'; empty.innerText = "이슈가 없습니다.";
      listContainer.appendChild(empty);
      return;
    }

    items.forEach(item => {
      const div = document.createElement('div');
      div.className = 'item';
      div.innerHTML = `
        <div><span class="badge ${typeClass}">${item.tag}</span> ${item.text}</div>
        ${item.outerHtml ? `<div class="code-view">${escapeHtml(item.outerHtml)}</div>` : ''}
      `;
      div.addEventListener('click', () => {
        if (item.uuid) {
          chrome.runtime.sendMessage({ action: "scroll_to_element", tabId: tabId, uuid: item.uuid });
        }
      });
      listContainer.appendChild(div);
    });
  };

  renderSection("❌ 이미지/Alt 오류", data.imgIssues, "bg-red");  
  renderSection("🚩 페이지 Title 오류", data.titleIssues, "bg-red");
  renderSection("🖼️ Iframe Title 오류", data.iframeIssues, "bg-red");
  renderSection("ℹ️ 헤딩 구조", data.headings, "bg-blue");
  renderSection("⚠️ 링크/HREF 오류", data.linkIssues, "bg-orange");
  renderSection("🏷️ ARIA 레이블 오류", data.ariaIssues, "bg-orange"); 
  renderSection("🔗 새 창(New Window) 안내 오류", data.windowIssues, "bg-red");
}

function injectTargetHighlighter() {
  const existing = document.getElementById('ax-target-container');
  if (existing) existing.remove();
  const container = document.createElement('div');
  container.id = 'ax-target-container';
  container.style.cssText = 'position:absolute; top:0; left:0; width:100%; height:100%; pointer-events:none; z-index:2147483646; overflow:hidden;';
  const focusables = document.querySelectorAll('a, button, [role="link"], [role="button"], input, select, textarea');
  focusables.forEach(el => {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;
    if (el.offsetParent === null && style.position !== 'fixed') return;
    const pageX = rect.left + window.scrollX;
    const pageY = rect.top + window.scrollY;
    const centerX = pageX + (rect.width / 2);
    const centerY = pageY + (rect.height / 2);
    const isPass = rect.width >= 24 || rect.height >= 24;
    const circleColor = isPass ? 'rgba(40, 167, 69, 0.3)' : 'rgba(220, 53, 69, 0.4)'; 
    const circleBorder = isPass ? '1px solid #28a745' : '1px solid #dc3545';           
    const dashedColor = isPass ? 'rgba(40, 167, 69, 0.4)' : 'rgba(0, 123, 192, 0.6)'; 
    const circle = document.createElement('div');
    circle.style.cssText = `position: absolute; width: 24px; height: 24px; left: ${centerX - 12}px; top: ${centerY - 12}px; border-radius: 50%; background-color: ${circleColor}; border: ${circleBorder}; box-sizing: border-box; pointer-events: none;`;
    const boxGuide = document.createElement('div');
    boxGuide.style.cssText = `position: absolute; width: ${rect.width}px; height: ${rect.height}px; left: ${pageX}px; top: ${pageY}px; border: 1px dashed ${dashedColor}; box-sizing: border-box; pointer-events: none;`;
    container.appendChild(circle);
    container.appendChild(boxGuide);
  });
  document.body.appendChild(container);
}

function removeTargetHighlighter() {
  const container = document.getElementById('ax-target-container');
  if (container) container.remove();
}

function injectTextSpacing() {
  const existing = document.getElementById('ax-text-spacing-style');
  if (existing) existing.remove();
  const styleEl = document.createElement('style');
  styleEl.id = 'ax-text-spacing-style';
  styleEl.textContent = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }`;
  document.head.appendChild(styleEl);
}

function removeTextSpacing() {
  const styleEl = document.getElementById('ax-text-spacing-style');
  if (styleEl) styleEl.remove();
}

function runRemainingAudit() {
  const content = document.body;
  const results = { metaTitle: document.title, windowIssues: [], titleIssues: [], iframeIssues: [], imgIssues: [], linkIssues: [], ariaIssues: [], headings: [] };
  const generateUuid = () => Math.random().toString(36).substring(2, 11);

  const getElementMeta = (el) => {
    if (!el.dataset.axUuid) el.dataset.axUuid = generateUuid();
    return {
      tag: el.tagName,
      uuid: el.dataset.axUuid,
      outerHtml: el.outerHTML.substring(0, 300) + (el.outerHTML.length > 300 ? '...' : ''),
      cleanText: el.innerText.trim() || el.getAttribute('alt') || el.getAttribute('aria-label') || el.getAttribute('title')
    };
  };

  const fullTitle = document.title;
  if (fullTitle.split('|').length <= 1 && fullTitle.split('-').length <= 1) {
    results.titleIssues.push({ tag: 'TITLE', text: `맥락 정보 부족 (단순 사이트명이나 단순 메뉴명만 제공됨)` });
  }
  if (/([!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?])\1{1,}/.test(fullTitle)) {
    results.titleIssues.push({ tag: 'TITLE', text: `특수 기호 지양 (무의미한 장식용 기호 연속 사용 탐지)` });
  }

  const vagueTerms = [
    'learn more', 'buy now', 'watch now', 'shop now', 'shop', 'buy', 'more', 'click', 'click here',
    '더 보기', '더보기', '바로가기', '바로 가기', '구매하기', '자세히 보기', '자세히보기', '보기', '이동'
  ];

  const interactive = content.querySelectorAll('a, button, [role="link"], [role="button"]');
  
  interactive.forEach(el => {
    const meta = getElementMeta(el);
    const text = el.innerText.trim();
    const lowerText = text.toLowerCase();
    const aria = (el.getAttribute('aria-label') || "").toLowerCase();
    const title = (el.getAttribute('title') || "").toLowerCase();
    
    const blindText = Array.from(el.querySelectorAll('.blind, .hidden, [class*="blind"], [class*="hidden"], [class*="sr-only"]'))
                           .map(b => b.innerText.toLowerCase()).join(' ');
    
    const hasNewWindowInfo = `${aria} ${title} ${blindText}`.includes('new window') || 
                             `${aria} ${title} ${blindText}`.includes('새 창') || 
                             `${aria} ${title} ${blindText}`.includes('새창') ||
                             `${aria} ${title} ${blindText}`.includes('새로운 창') ||
                             `${aria} ${title} ${blindText}`.includes('다른 창') ||
                             `${aria} ${title} ${blindText}`.includes('다른창');

    if (el.tagName === 'A') {
      if (el.getAttribute('target') === "_blank" && !hasNewWindowInfo) {
        results.windowIssues.push({ tag: 'WIN', text: `새 창 열림 안내 누락: "${text.substring(0,12)}..."`, ...meta });
      } else if (el.getAttribute('target') !== "_blank" && hasNewWindowInfo) {
        results.windowIssues.push({ tag: 'WIN', text: `부적절한 새 창 안내 (target 없음): "${text.substring(0,12)}..."`, ...meta });
      }
    }
    
    if (['#', 'tbd', 'javascript:void(0)', 'javascript:;'].includes(el.getAttribute('href'))) {
      results.linkIssues.push({ tag: 'HREF', text: `무의미한 href 주소 사용: ${el.getAttribute('href')}`, ...meta });
    }
    
    if (vagueTerms.includes(lowerText) && !aria && !title && !blindText) {
      results.linkIssues.push({ tag: 'VAGUE', text: `목적을 알 수 없는 모호한 링크 텍스트 기재: "${text}"`, ...meta });
    }
    
    if (aria && lowerText && !aria.includes(lowerText)) {
      results.ariaIssues.push({ tag: 'ARIA', text: `화면 가시 텍스트와 대체 대체 레이블(aria-label) 불일치: "${text}" vs aria="${aria}"`, ...meta });
    }
  });

  content.querySelectorAll('iframe').forEach(f => { 
    const titleAttr = f.getAttribute('title');
    if (!titleAttr || titleAttr.includes('untitled') || titleAttr.trim() === "" || titleAttr.includes('빈 프레임')) {
      results.iframeIssues.push({ tag: 'IFRAME', text: `인라인 프레임(iframe)의 의미 있는 title 속성 누락`, ...getElementMeta(f) }); 
    }
  });

  content.querySelectorAll('img').forEach(img => { 
    if (img.getAttribute('alt') === null) {
      results.imgIssues.push({ tag: 'IMG', text: `대체 텍스트(alt) 속성 자체가 누락되었습니다.`, ...getElementMeta(img) }); 
    } else if (img.getAttribute('alt').trim() === "" && (img.clientWidth > 10 || img.clientHeight > 10)) {
      results.imgIssues.push({ tag: 'IMG', text: `alt 속성이 비어 있습니다 (숨김 처리 목적이 아니라면 기재 필요).`, ...getElementMeta(img) });
    }
  });

  content.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(h => { 
    results.headings.push({ tag: h.tagName, text: h.innerText.trim() || "(텍스트 내용이 없는 빈 헤딩)", ...getElementMeta(h) }); 
  });

  return results;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}