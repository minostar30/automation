/**
 * 도미노피자 재고·발주 자동화
 * - 재고 부족 기준: 현재재고 < 안전재고
 * - 발주권장수량: MAX(MOQ, 안전재고 - 현재재고)
 * - LocalStorage로 재고 추가/수정/삭제 데이터 저장
 */

const API_BASE = './data';
const STORAGE_KEY = 'domino_inventory_data';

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

// LocalStorage에서 데이터 로드
function loadStoredData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// LocalStorage에 데이터 저장
function saveStoredData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    showToast('저장 실패: ' + err.message, 'error');
    return false;
  }
}

// 초기 데이터 (JSON) 로드
async function loadDefaultData() {
  const res = await fetch(`${API_BASE}/inventory.json`);
  if (!res.ok) throw new Error('데이터를 불러올 수 없습니다.');
  return res.json();
}

// 데이터 로드 및 UI 렌더링
async function loadAndRender(dataOverride) {
  let data = dataOverride;
  if (!data) {
    const stored = loadStoredData();
    if (stored) {
      data = stored;
    } else {
      try {
        data = await loadDefaultData();
        saveStoredData(data); // 최초 로드 시 저장하여 추가/수정 시 base 데이터 확보
      } catch (err) {
        document.body.innerHTML = `<div style="padding:40px;text-align:center;color:#dc3545">데이터 로드 실패: ${err.message}<br>data/inventory.json 파일을 확인해주세요.</div>`;
        return;
      }
    }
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
      (item, idx) => `
    <tr data-index="${idx}">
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
      <td class="td-actions">
        <button type="button" class="btn-icon btn-edit" data-index="${idx}" title="수정">✎</button>
        <button type="button" class="btn-icon btn-delete" data-index="${idx}" title="삭제">✕</button>
      </td>
    </tr>
  `
    )
    .join('');

  // 테이블 수정/삭제 버튼 이벤트는 초기화 시 한 번만 등록 (아래 참조)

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

  return data;
}

// 모달 열기/닫기
function openInventoryModal(mode = 'add', item = null, index = -1) {
  const modal = document.getElementById('inventoryModal');
  const form = document.getElementById('inventoryForm');
  const title = document.getElementById('modalTitle');
  document.getElementById('editIndex').value = String(index);

  const supplierSelect = document.getElementById('supplier');
  const data = loadStoredData() || { suppliers: [] };
  supplierSelect.innerHTML = data.suppliers.map((s) => `<option value="${s.name}">${s.name} (${s.manager})</option>`).join('');

  if (mode === 'edit' && item) {
    title.textContent = '재고 수정';
    document.getElementById('code').value = item.code;
    document.getElementById('name').value = item.name;
    document.getElementById('spec').value = item.spec || '';
    document.getElementById('unit').value = item.unit;
    document.getElementById('currentStock').value = item.currentStock;
    document.getElementById('safetyStock').value = item.safetyStock;
    document.getElementById('moq').value = item.moq;
    document.getElementById('supplier').value = item.supplier;
  } else {
    title.textContent = '재고 추가';
    form.reset();
    document.getElementById('editIndex').value = '-1';
  }
  modal.classList.add('show');
}

function closeInventoryModal() {
  document.getElementById('inventoryModal').classList.remove('show');
}

function openEditModal(index, data) {
  const item = data.inventory[index];
  if (!item) return;
  openInventoryModal('edit', item, index);
}

function openDeleteConfirm(index, data) {
  const modal = document.getElementById('deleteModal');
  modal.dataset.deleteIndex = String(index);
  modal.classList.add('show');
}

function closeDeleteModal() {
  document.getElementById('deleteModal').classList.remove('show');
  delete document.getElementById('deleteModal').dataset.deleteIndex;
}

function addOrUpdateItem(formData, editIndex) {
  const data = loadStoredData();
  const defaultData = { storeName: '강남점', suppliers: [], inventory: [] };
  const base = data || defaultData;

  if (!base.suppliers || base.suppliers.length === 0) {
    showToast('거래처 데이터가 없습니다. 초기 데이터를 먼저 불러오세요.', 'error');
    return;
  }

  const item = {
    code: formData.code.trim(),
    name: formData.name.trim(),
    spec: formData.spec.trim() || '',
    unit: formData.unit.trim(),
    currentStock: parseInt(formData.currentStock, 10) || 0,
    safetyStock: parseInt(formData.safetyStock, 10) || 0,
    moq: parseInt(formData.moq, 10) || 0,
    supplier: formData.supplier,
  };

  let inventory = [...(base.inventory || [])];
  if (editIndex >= 0) {
    inventory[editIndex] = item;
    showToast('재고가 수정되었습니다.', 'success');
  } else {
    inventory.push(item);
    showToast('재고가 추가되었습니다.', 'success');
  }

  const newData = { ...base, inventory };
  if (saveStoredData(newData)) loadAndRender(newData);
  closeInventoryModal();
}

function deleteItem(index) {
  const data = loadStoredData();
  if (!data || !data.inventory) return;
  const inventory = data.inventory.filter((_, i) => i !== index);
  const newData = { ...data, inventory };
  if (saveStoredData(newData)) {
    loadAndRender(newData);
    showToast('재고가 삭제되었습니다.', 'success');
  }
  closeDeleteModal();
}

function resetToDefault() {
  if (!confirm('저장된 데이터를 초기화하고 기본 데이터로 되돌리시겠습니까?')) return;
  localStorage.removeItem(STORAGE_KEY);
  loadDefaultData().then((data) => {
    saveStoredData(data);
    loadAndRender(data);
    showToast('초기 데이터로 되돌렸습니다.', 'success');
  });
}

// 초기화
document.addEventListener('DOMContentLoaded', () => {
  loadAndRender();

  // 테이블 수정/삭제 버튼 (이벤트 위임)
  document.getElementById('inventoryTable').addEventListener('click', (e) => {
    const editBtn = e.target.closest('.btn-edit');
    const delBtn = e.target.closest('.btn-delete');
    const data = loadStoredData();
    if (!data) return;
    if (editBtn) openEditModal(parseInt(editBtn.dataset.index, 10), data);
    if (delBtn) openDeleteConfirm(parseInt(delBtn.dataset.index, 10), data);
  });

  document.getElementById('btnAdd').addEventListener('click', () => openInventoryModal('add'));

  document.getElementById('btnReset').addEventListener('click', resetToDefault);

  // 이메일 직접 발송 버튼 (이벤트 위임)
  document.querySelector('.main').addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-send-api');
    if (!btn) return;
    const name = btn.dataset.supplierName;
    const data = loadStoredData();
    if (!data) return;
    const supplier = data.suppliers.find((s) => s.name === name);
    const enriched = (data.inventory || []).map((it) => ({ ...it }));
    const items = enriched.filter((it) => it.supplier === name && isShortage(it));
    if (supplier && items.length > 0) {
      sendEmailViaAPI(supplier, items, data.storeName || '강남점', btn);
    }
  });

  document.getElementById('inventoryForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const editIndex = parseInt(document.getElementById('editIndex').value, 10);
    addOrUpdateItem(Object.fromEntries(fd), editIndex >= 0 ? editIndex : -1);
  });

  document.getElementById('btnModalClose').addEventListener('click', closeInventoryModal);
  document.getElementById('btnModalCancel').addEventListener('click', closeInventoryModal);

  document.getElementById('inventoryModal').addEventListener('click', (e) => {
    if (e.target.id === 'inventoryModal') closeInventoryModal();
  });

  document.getElementById('btnDeleteClose').addEventListener('click', closeDeleteModal);
  document.getElementById('btnDeleteCancel').addEventListener('click', closeDeleteModal);
  document.getElementById('btnDeleteConfirm').addEventListener('click', () => {
    const idx = document.getElementById('deleteModal').dataset.deleteIndex;
    if (idx != null) {
      const data = loadStoredData();
      if (data) deleteItem(parseInt(idx, 10));
    }
  });

  document.getElementById('deleteModal').addEventListener('click', (e) => {
    if (e.target.id === 'deleteModal') closeDeleteModal();
  });
});
