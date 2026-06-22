// ============================================================
// manual_add.js — Trang riêng để thêm bánh thủ công vào đơn hàng.
//
// Cách hoạt động: danh sách bánh thêm thủ công được lưu tạm vào
// localStorage (key "manualAddQueue"). Khi quay lại trang chính
// (index.html), script.js sẽ đọc danh sách này, gộp vào đơn hàng
// đang mở, rồi xoá khỏi localStorage.
// ============================================================

const MENU = window.MENU_DATA || [];
const STORAGE_KEY = "manualAddQueue";

const $ = (id) => document.getElementById(id);
const manualPageGrid = $("manualPageGrid");
const manualCartList = $("manualCartList");
const manualCartEmpty = $("manualCartEmpty");

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function formatVND(n) {
  return Math.round(n).toLocaleString("vi-VN") + "đ";
}

function loadQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    return [];
  }
}

function saveQueue(queue) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

let queue = loadQueue();

// ── Render lưới chọn bánh ─────────────────────────────────
function renderMenuGrid() {
  manualPageGrid.innerHTML = "";
  MENU.forEach((item) => {
    const card = document.createElement("button");
    card.className = "manual-page-card";
    card.innerHTML = `
      <span class="manual-page-card-name">${item.name}</span>
      <span class="manual-page-card-price">${formatVND(item.price)}</span>
      <span class="manual-page-card-add">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14m-7-7h14"/></svg>
        Thêm
      </span>
    `;
    card.onclick = () => addToQueue(item);
    manualPageGrid.appendChild(card);
  });
}

// ── Thêm vào giỏ tạm ──────────────────────────────────────
function addToQueue(item) {
  // Nếu loại bánh này đã có trong giỏ tạm, chỉ tăng số lượng thay vì
  // tạo thêm dòng mới — gọn hơn khi thêm cùng 1 loại nhiều lần.
  const existing = queue.find((q) => q.id === item.id);
  if (existing) {
    existing.qty += 1;
  } else {
    queue.push({
      detection_id: `manual_${item.id}_${uid()}`,
      id: item.id,
      name: item.name,
      price: item.price,
      qty: 1,
      confidence: null,
      bbox: null,
    });
  }
  saveQueue(queue);
  renderCart();
}

function updateQueueQty(detectionId, delta) {
  const entry = queue.find((q) => q.detection_id === detectionId);
  if (!entry) return;
  entry.qty = Math.max(0, entry.qty + delta);
  if (entry.qty === 0) {
    queue = queue.filter((q) => q.detection_id !== detectionId);
  }
  saveQueue(queue);
  renderCart();
}

function removeFromQueue(detectionId) {
  queue = queue.filter((q) => q.detection_id !== detectionId);
  saveQueue(queue);
  renderCart();
}

// ── Render giỏ tạm bên phải ───────────────────────────────
function renderCart() {
  manualCartList.innerHTML = "";

  if (queue.length === 0) {
    manualCartList.appendChild(manualCartEmpty);
    return;
  }

  queue.forEach((entry) => {
    const row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML = `
      <div class="item-info">
        <p class="item-name">${entry.name}</p>
        <p class="item-unit-price">${formatVND(entry.price)} / cái</p>
      </div>
      <div class="item-qty-controls">
        <button class="qty-btn" data-action="minus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg></button>
        <span class="qty-value">${entry.qty}</span>
        <button class="qty-btn" data-action="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14m-7-7h14"/></svg></button>
      </div>
      <p class="item-total">${formatVND(entry.price * entry.qty)}</p>
      <button class="remove-btn" data-action="remove"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-7 0v12a1 1 0 001 1h6a1 1 0 001-1V7"/></svg></button>
    `;
    row.querySelector('[data-action="minus"]').onclick = () => updateQueueQty(entry.detection_id, -1);
    row.querySelector('[data-action="plus"]').onclick = () => updateQueueQty(entry.detection_id, 1);
    row.querySelector('[data-action="remove"]').onclick = () => removeFromQueue(entry.detection_id);
    manualCartList.appendChild(row);
  });
}

// ── Init ─────────────────────────────────────────────────
renderMenuGrid();
renderCart();
