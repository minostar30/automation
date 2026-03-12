/**
 * 도미노피자 재고·발주 자동화
 * - 재고 부족 기준: 현재재고 < 안전재고
 * - 발주권장수량: MAX(MOQ, 안전재고 - 현재재고)
 */

const API_BASE = './data';

// 재고 부족 여부 판단
function isShortage(item) {
  return item.currentStock < item.safetyStock;
}

// 부족 수량 계산
function getShortageQty(item) {
  return Math.max(0, item.safetyStock - item.currentStock);
}

// 발주 권장 수량: MAX(MOQ, 안전재고 - 현재재고)
function getOrderQty(item) {
  if (!isShortage(item)) return 0;
  const shortage = getShortageQty(item);
  return Math.max(item.moq, shortage);
}

// 이메일 본문 생성
function buildEmailBody(supplier, items, storeName) {
  const itemList = items
    .map((it) => `- ${it.name}: ${getOrderQty(it)}${it.unit} (현재 ${it.currentStock}${it.unit}, 안전재고 ${it.safetyStock}${it.unit})`)
    .join('\n');

  return `안녕하세요 ${supplier.name} ${supplier.manager} 담당자님.

도미노피자 ${storeName}입니다.
아래 품목에 대해 발주 요청드립니다.

${itemList}

첨부한 발주서 확인 부탁드립니다.
감사합니다.`;
}

// 이메일 제목 생성
function buildEmailSubject(supplier, storeName) {
  const today = new Date().toISOString().slice(0, 10);
  return `[발주요청] ${storeName} / ${supplier.name} / ${today}`;
}

// mailto 링크 생성
function createMailtoLink(supplier, items, storeName) {
  const subject = encodeURIComponent(buildEmailSubject(supplier, storeName));
  const body = encodeURIComponent(buildEmailBody(supplier, items, storeName));
  return `mailto:${supplier.email}?subject=${subject}&body=${body}`;
}

// API로 이메일 직접 발송 (Gmail SMTP)
async function sendEmailViaAPI(supplier, items, storeName, btnEl) {
  const originalText = btnEl.textContent;
  btnEl.disabled = true;
  btnEl.textContent = '발송 중...';

  try {
    const res = await fetch('/api/send-order-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplier, items, storeName }),
    });
    const data = await res.json();

    if (data.success) {
      btnEl.textContent = '✓ 발송 완료';
      btnEl.classList.add('sent');
      showToast('이메일이 발송되었습니다.', 'success');
    } else {
      throw new Error(data.error || '발송 실패');
    }
  } catch (err) {
    showToast(err.message || '이메일 발송에 실패했습니다. Vercel 배포 후 환경 변수를 설정했는지 확인하세요.', 'error');
    btnEl.disabled = false;
    btnEl.textContent = originalText;
  }
}

function showToast(message, type = 'info') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// 데이터 로드 및 UI 렌더링
async function loadAndRender() {
  let data;
  try {
    const res = await fetch(`${API_BASE}/inventory.json`);
    if (!res.ok) throw new Error('데이터를 불러올 수 없습니다.');
    data = await res.json();
  } catch (err) {
    document.body.innerHTML = `<div style="padding:40px;text-align:center;color:#dc3545">데이터 로드 실패: ${err.message}<br>data/inventory.json 파일을 확인해주세요.</div>`;
    return;
  }

  const { storeName, suppliers, inventory } = data;

  // 재고 항목에 계산된 값 추가
  const enriched = inventory.map((item) => {
    const shortage = getShortageQty(item);
    const orderQty = getOrderQty(item);
    const status = isShortage(item) ? '발주 필요' : '정상';
    let msg = '';
    if (isShortage(item)) {
      msg = `${item.name} 재고 부족 - 현재 ${item.currentStock}${item.unit}, 안전재고 ${item.safetyStock}${item.unit}, 권장발주 ${orderQty}${item.unit}`;
    }
    return { ...item, shortage, orderQty, status, msg };
  });

  // 요약 통계
  const totalItems = enriched.length;
  const shortageItems = enriched.filter(isShortage).length;
  const totalOrderQty = enriched.reduce((sum, it) => sum + it.orderQty, 0);
  const statusText = shortageItems > 0 ? '담당자 확인 필요' : '정상';
  const statusClass = shortageItems > 0 ? 'alert' : 'normal';

  // 요약 카드 업데이트
  document.getElementById('storeName').textContent = storeName;
  document.getElementById('totalItems').textContent = totalItems;
  document.getElementById('shortageItems').textContent = shortageItems;
  document.getElementById('totalOrderQty').textContent = totalOrderQty;
  document.getElementById('statusBadge').textContent = statusText;
  document.getElementById('statusBadge').className = `card-value status-badge ${statusClass}`;

  // 재고 테이블 렌더링
  const tbody = document.getElementById('inventoryBody');
  tbody.innerHTML = enriched
    .map(
      (item) => `
    <tr>
      <td>${item.code}</td>
      <td>${item.name}</td>
      <td>${item.spec}</td>
      <td>${item.unit}</td>
      <td>${item.currentStock}</td>
      <td>${item.safetyStock}</td>
      <td>${item.moq}</td>
      <td>${item.supplier}</td>
      <td>${item.shortage}</td>
      <td>${item.orderQty}</td>
      <td><span class="${item.status === '발주 필요' ? 'status-shortage' : 'status-normal'}">${item.status}</span></td>
      <td class="msg-cell">${item.msg || '-'}</td>
    </tr>
  `
    )
    .join('');

  // 거래처별 발주 카드 렌더링
  const supplierCards = document.getElementById('supplierCards');
  const supplierMap = Object.fromEntries(suppliers.map((s) => [s.name, s]));

  const cardsHtml = suppliers.map((supplier) => {
    const shortageItemsList = enriched.filter(
      (it) => it.supplier === supplier.name && isShortage(it)
    );
    const hasShortage = shortageItemsList.length > 0;
    const mailtoLink = createMailtoLink(supplier, shortageItemsList, storeName);

    const itemsHtml =
      shortageItemsList.length > 0
        ? `
      <ul>
        ${shortageItemsList
          .map(
            (it) =>
              `<li><strong>${it.name}</strong>: ${it.orderQty}${it.unit} (현재 ${it.currentStock} → 안전재고 ${it.safetyStock})</li>`
          )
          .join('')}
      </ul>
    `
        : '<span class="empty-supplier">발주 필요 품목 없음</span>';

    return `
    <div class="supplier-card ${hasShortage ? '' : 'no-shortage'}" data-supplier-name="${supplier.name}">
      <div class="supplier-card-header">
        <div>
          <span class="supplier-name">${supplier.name}</span>
          <span class="supplier-info">(${supplier.manager} · ${supplier.email})</span>
        </div>
        <div>
          ${hasShortage ? `<span class="supplier-info">발주 필요 ${shortageItemsList.length}건 / 총 ${shortageItemsList.reduce((s, it) => s + it.orderQty, 0)}${shortageItemsList[0]?.unit || ''}</span>` : ''}
        </div>
      </div>
      <div class="supplier-items">${itemsHtml}</div>
      <div class="email-buttons">
        ${hasShortage ? `<button type="button" class="btn-email btn-send-api" data-supplier-name="${supplier.name}">📧 이메일로 직접 발송</button>` : ''}
        <a href="${hasShortage ? mailtoLink : '#'}" 
           class="btn-email btn-mailto ${hasShortage ? '' : 'disabled'}" 
           ${hasShortage ? '' : 'onclick="return false"'}
           target="_blank" rel="noopener">
          📤 이메일 클라이언트로 열기
        </a>
      </div>
    </div>
  `;
  });

  supplierCards.innerHTML = cardsHtml.join('');

  // 이메일 직접 발송 버튼 클릭 (API 호출)
  supplierCards.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-send-api');
    if (!btn) return;
    const name = btn.dataset.supplierName;
    const supplier = suppliers.find((s) => s.name === name);
    const items = enriched.filter((it) => it.supplier === name && isShortage(it));
    if (supplier && items.length > 0) {
      sendEmailViaAPI(supplier, items, storeName, btn);
    }
  });
}

loadAndRender();
