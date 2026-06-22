

const MENU = window.MENU_DATA || [];
const PALETTE = ["#C9783C", "#7A9B76", "#E8A33D", "#B25B6E", "#5C7FA3", "#9A7B4F"];

let detections = [];       
let discountApplied = null; 
let paymentMethod = "cash";
let savedCustomers = [];
let currentImageUrl = null;
let stream = null;


const $ = (id) => document.getElementById(id);

const fileInput = $("fileInput");
const uploadBtn = $("uploadBtn");
const cameraBtn = $("cameraBtn");
const cameraWrap = $("cameraWrap");
const cameraVideo = $("cameraVideo");
const captureBtn = $("captureBtn");
const cancelCamBtn = $("cancelCamBtn");
const uploadButtons = $("uploadButtons");
const emptyZone = $("emptyZone");
const imagePreviewWrap = $("imagePreviewWrap");
const previewImg = $("previewImg");
const bboxLayer = $("bboxLayer");
const scanOverlay = $("scanOverlay");
const detectBtn = $("detectBtn");
const detectBtnLabel = $("detectBtnLabel");
const detectionSummary = $("detectionSummary");
const detectionCount = $("detectionCount");
const confidenceList = $("confidenceList");
const itemsSection = $("itemsSection");
const noItemsText = $("noItemsText");
const subtotalValue = $("subtotalValue");
const discountRowDisplay = $("discountRowDisplay");
const discountLabel = $("discountLabel");
const discountValue = $("discountValue");
const totalValue = $("totalValue");
const discountCodeInput = $("discountCode");
const applyDiscountBtn = $("applyDiscountBtn");
const discountAppliedText = $("discountAppliedText");
const cashBtn = $("cashBtn");
const transferBtn = $("transferBtn");
const printBillBtn = $("printBillBtn");
const customerName = $("customerName");
const customerPhone = $("customerPhone");
const saveCustomerCheckbox = $("saveCustomerCheckbox");
const customerListBtn = $("customerListBtn");
const customerDropdown = $("customerDropdown");
const billModalOverlay = $("billModalOverlay");
const billPaper = $("billPaper");
const printNowBtn = $("printNowBtn");
const newOrderBtn = $("newOrderBtn");
const receiptDate = $("receiptDate");


function formatVND(n) {
  return Math.round(n).toLocaleString("vi-VN") + "đ";
}

function updateReceiptDate() {
  const now = new Date();
  receiptDate.textContent = now.toLocaleDateString("vi-VN") + " · " + now.toLocaleTimeString("vi-VN");
}
updateReceiptDate();
setInterval(updateReceiptDate, 30000);

function uid() {
  return Math.random().toString(36).slice(2, 10);
}


uploadBtn.onclick = () => fileInput.click();

fileInput.onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    showImagePreview(ev.target.result);
    detections = [];
    renderItems();
    hideDetectionSummary();
  };
  reader.readAsDataURL(file);
  
  fileInput._lastFile = file;
};

function showImagePreview(dataUrl) {
  previewImg.src = dataUrl;
  emptyZone.classList.add("hidden");
  imagePreviewWrap.classList.remove("hidden");
  cameraWrap.classList.add("hidden");
  uploadButtons.classList.remove("hidden");
  detectBtn.classList.remove("hidden");
  bboxLayer.innerHTML = "";
}


cameraBtn.onclick = async () => {

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    alert(
      "Trình duyệt này không hỗ trợ truy cập camera, hoặc trang đang chạy " +
      "ở chế độ không an toàn (không phải http://localhost hay https://).\n\n" +
      "Hãy thử:\n" +
      "1. Mở đúng địa chỉ http://127.0.0.1:5000 hoặc http://localhost:5000\n" +
      "2. Dùng Chrome/Edge/Firefox bản mới"
    );
    return;
  }

  
  let lastError = null;
  for (const constraints of [{ video: { facingMode: "user" } }, { video: true }]) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      cameraVideo.srcObject = stream;
      cameraWrap.classList.remove("hidden");
      emptyZone.classList.add("hidden");
      imagePreviewWrap.classList.add("hidden");
      uploadButtons.classList.add("hidden");
      detectBtn.classList.add("hidden");
      return; 
    } catch (err) {
      lastError = err;
    }
  }

  
  console.error("Camera error:", lastError);
  let message = "Không thể kết nối camera.\n\n";

  switch (lastError && lastError.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      message +=
        "Trình duyệt đang CHẶN quyền truy cập camera cho trang này.\n\n" +
        "Cách sửa: bấm vào biểu tượng ổ khóa 🔒 hoặc camera 📷 ở đầu " +
        "thanh địa chỉ (cạnh URL) → chọn \"Cho phép\" (Allow) quyền Camera " +
        "→ tải lại trang (F5) → bấm \"Dùng camera\" lại.";
      break;
    case "NotFoundError":
    case "DevicesNotFoundError":
      message +=
        "Không tìm thấy thiết bị camera nào trên máy.\n\n" +
        "Cách sửa: kiểm tra laptop có webcam không, hoặc webcam có đang " +
        "bị tắt trong Device Manager (Windows) không.";
      break;
    case "NotReadableError":
    case "TrackStartError":
      message +=
        "Camera đang bị một ứng dụng khác chiếm dụng (Zoom, Teams, " +
        "Google Meet, OBS...).\n\n" +
        "Cách sửa: đóng các ứng dụng đó rồi thử lại.";
      break;
    case "OverconstrainedError":
      message += "Webcam không đáp ứng được yêu cầu video. Hãy thử dùng upload ảnh thay thế.";
      break;
    case "SecurityError":
      message +=
        "Trang web không chạy ở chế độ an toàn (cần http://localhost hoặc https://).\n\n" +
        "Cách sửa: truy cập đúng http://127.0.0.1:5000 hoặc http://localhost:5000.";
      break;
    default:
      message += `Lỗi: ${(lastError && lastError.message) || "không xác định"}.\nHãy thử dùng upload ảnh thay thế.`;
  }

  alert(message);
};

cancelCamBtn.onclick = stopCamera;

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  cameraWrap.classList.add("hidden");
  uploadButtons.classList.remove("hidden");
  if (!previewImg.src) emptyZone.classList.remove("hidden");
}

captureBtn.onclick = () => {
  const canvas = document.createElement("canvas");
  canvas.width = cameraVideo.videoWidth;
  canvas.height = cameraVideo.videoHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(cameraVideo, 0, 0);
  const dataUrl = canvas.toDataURL("image/jpeg");
  showImagePreview(dataUrl);
  detections = [];
  renderItems();
  hideDetectionSummary();

  canvas.toBlob((blob) => {
    fileInput._lastFile = new File([blob], "camera_capture.jpg", { type: "image/jpeg" });
  }, "image/jpeg");

  stopCamera();
};


detectBtn.onclick = async () => {
  const file = fileInput._lastFile;
  if (!file) {
    alert("Không tìm thấy ảnh để gửi. Hãy tải ảnh lên lại.");
    return;
  }

  detectBtn.disabled = true;
  detectBtnLabel.textContent = "Đang nhận diện...";
  scanOverlay.classList.remove("hidden");
  hideDetectionSummary();

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch("/api/detect", { method: "POST", body: formData });
    const data = await res.json();

    if (!res.ok) {
      alert(data.error || "Lỗi khi nhận diện ảnh");
      return;
    }

    detections = data.detections.map((d) => ({
      detection_id: d.detection_id,
      id: d.id,
      name: d.name,
      price: d.price,
      qty: d.qty,
      confidence: d.confidence,
      bbox: d.bbox,
    }));

    renderBboxes();
    renderItems();
    renderDetectionSummary();
  } catch (err) {
    alert("Không thể kết nối tới server. Hãy kiểm tra app.py đang chạy.");
    console.error(err);
  } finally {
    detectBtn.disabled = false;
    detectBtnLabel.textContent = "Nhận diện bánh trong khay";
    scanOverlay.classList.add("hidden");
  }
};

function renderBboxes() {
  bboxLayer.innerHTML = "";
  detections.forEach((d, i) => {
    if (!d.bbox) return;
    const color = PALETTE[i % PALETTE.length];
    const box = document.createElement("div");
    box.className = "bbox-box";
    box.style.left = d.bbox.x + "%";
    box.style.top = d.bbox.y + "%";
    box.style.width = d.bbox.w + "%";
    box.style.height = d.bbox.h + "%";
    box.style.border = `2px solid ${color}`;

    const label = document.createElement("span");
    label.className = "bbox-label";
    label.style.background = color;
    label.textContent = d.name;

    box.appendChild(label);
    bboxLayer.appendChild(box);
  });
}

function renderDetectionSummary() {
  if (detections.length === 0) {
    hideDetectionSummary();
    return;
  }
  detectionSummary.classList.remove("hidden");
  detectionCount.textContent = detections.length;
  confidenceList.innerHTML = "";
  detections
    .filter((d) => d.confidence !== null && d.confidence !== undefined)
    .forEach((d) => {
      const row = document.createElement("div");
      row.className = "confidence-row";
      row.innerHTML = `<span>${d.name}</span><span class="confidence-value">${Math.round(d.confidence * 100)}%</span>`;
      confidenceList.appendChild(row);
    });
}

function hideDetectionSummary() {
  detectionSummary.classList.add("hidden");
}


function renderItems() {
  itemsSection.innerHTML = "";

  if (detections.length === 0) {
    itemsSection.appendChild(noItemsText);
    updateTotals();
    return;
  }

  detections.forEach((d) => {
    const row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML = `
      <div class="item-info">
        <p class="item-name">${d.name}</p>
        <p class="item-unit-price">${formatVND(d.price)} / cái</p>
      </div>
      <div class="item-qty-controls">
        <button class="qty-btn" data-action="minus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg></button>
        <span class="qty-value">${d.qty}</span>
        <button class="qty-btn" data-action="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14m-7-7h14"/></svg></button>
      </div>
      <p class="item-total">${formatVND(d.price * d.qty)}</p>
      <button class="remove-btn" data-action="remove"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-7 0v12a1 1 0 001 1h6a1 1 0 001-1V7"/></svg></button>
    `;

    row.querySelector('[data-action="minus"]').onclick = () => updateQty(d.detection_id, -1);
    row.querySelector('[data-action="plus"]').onclick = () => updateQty(d.detection_id, 1);
    row.querySelector('[data-action="remove"]').onclick = () => removeItem(d.detection_id);

    itemsSection.appendChild(row);
  });

  updateTotals();
}

function updateQty(detectionId, delta) {
  const item = detections.find((d) => d.detection_id === detectionId);
  if (!item) return;
  item.qty = Math.max(0, item.qty + delta);
  if (item.qty === 0) {
    detections = detections.filter((d) => d.detection_id !== detectionId);
  }
  renderItems();
  renderBboxes();
}

function removeItem(detectionId) {
  detections = detections.filter((d) => d.detection_id !== detectionId);
  renderItems();
  renderBboxes();
}

function getSubtotal() {
  return detections.reduce((sum, d) => sum + d.price * d.qty, 0);
}

function updateTotals() {
  const subtotal = getSubtotal();
  subtotalValue.textContent = formatVND(subtotal);

  if (discountApplied) {
    const amount = Math.round((subtotal * discountApplied.percent) / 100);
    discountRowDisplay.classList.remove("hidden");
    discountLabel.textContent = `Giảm giá (${discountApplied.percent}%)`;
    discountValue.textContent = "-" + formatVND(amount);
    totalValue.textContent = formatVND(subtotal - amount);
  } else {
    discountRowDisplay.classList.add("hidden");
    totalValue.textContent = formatVND(subtotal);
  }
}


applyDiscountBtn.onclick = () => {
  const code = discountCodeInput.value.trim().toUpperCase();
  const table = { BANH10: 10, BANH20: 20 };

  if (code === "") {
    discountApplied = null;
    discountAppliedText.classList.add("hidden");
  } else if (table[code]) {
    discountApplied = { code, percent: table[code] };
    discountAppliedText.classList.remove("hidden");
    discountAppliedText.innerHTML = `<svg class="icon-inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 13l4 4L19 7"/></svg> Đã áp dụng mã ${code}: giảm ${table[code]}%`;
  } else {
    alert("Mã giảm giá không hợp lệ. Thử: BANH10 hoặc BANH20");
    return;
  }
  updateTotals();
};


const qrPaymentBox = $("qrPaymentBox");

cashBtn.onclick = () => setPaymentMethod("cash");
transferBtn.onclick = () => setPaymentMethod("transfer");

function setPaymentMethod(method) {
  paymentMethod = method;
  cashBtn.classList.toggle("active", method === "cash");
  transferBtn.classList.toggle("active", method === "transfer");
  if (qrPaymentBox) {
    qrPaymentBox.classList.toggle("hidden", method !== "transfer");
  }
}


customerListBtn.onclick = async () => {
  if (customerDropdown.classList.contains("hidden")) {
    await loadCustomers();
    renderCustomerDropdown();
    customerDropdown.classList.remove("hidden");
  } else {
    customerDropdown.classList.add("hidden");
  }
};

async function loadCustomers() {
  try {
    const res = await fetch("/api/customers");
    savedCustomers = await res.json();
  } catch (err) {
    savedCustomers = [];
  }
}

function renderCustomerDropdown() {
  customerDropdown.innerHTML = "";
  if (savedCustomers.length === 0) {
    const p = document.createElement("p");
    p.className = "customer-dropdown-empty";
    p.textContent = "Chưa có khách hàng nào được lưu";
    customerDropdown.appendChild(p);
    return;
  }
  savedCustomers.forEach((c) => {
    const item = document.createElement("div");
    item.className = "customer-dropdown-item";
    item.innerHTML = `<span>${c.name}</span><span class="customer-dropdown-phone">${c.phone}</span>`;
    item.onclick = () => {
      customerName.value = c.name;
      customerPhone.value = c.phone;
      customerDropdown.classList.add("hidden");
    };
    customerDropdown.appendChild(item);
  });
}


printBillBtn.onclick = async () => {
  if (detections.length === 0) {
    alert("Chưa có bánh nào trong đơn. Hãy nhận diện hoặc thêm bánh trước.");
    return;
  }

  const payload = {
    items: detections.map((d) => ({ id: d.id, name: d.name, price: d.price, qty: d.qty })),
    customer: { name: customerName.value.trim(), phone: customerPhone.value.trim() },
    discount_code: discountApplied ? discountApplied.code : "",
    payment_method: paymentMethod,
    save_customer: saveCustomerCheckbox.checked,
  };

  try {
    const res = await fetch("/api/bill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const bill = await res.json();
    renderBillModal(bill);
    billModalOverlay.classList.remove("hidden");
  } catch (err) {
    alert("Không thể tạo bill. Hãy kiểm tra server.");
    console.error(err);
  }
};

function renderBillModal(bill) {
  let itemsHtml = bill.items
    .map(
      (it) => `<div class="bill-item-row"><span class="bill-item-name">${it.name} x${it.qty}</span><span>${formatVND(it.price * it.qty)}</span></div>`
    )
    .join("");

  let discountHtml = "";
  if (bill.discount_percent > 0) {
    discountHtml = `<div class="bill-meta-row"><span>Giảm giá (${bill.discount_percent}%)</span><span>-${formatVND(bill.discount_amount)}</span></div>`;
  }

  let customerHtml = "";
  if (bill.customer && bill.customer.name) {
    customerHtml = `<div class="bill-meta-row"><span>Khách hàng</span><span>${bill.customer.name}</span></div>`;
  }

  let qrHtml = "";
  if (bill.payment_method === "transfer" && window.QR_PAYMENT_URL) {
    qrHtml = `<img src="${window.QR_PAYMENT_URL}" alt="QR chuyển khoản" class="bill-qr-img" />`;
  }

  billPaper.innerHTML = `
    <p class="bill-shop-name">3ITECH BAKERY</p>
    <p class="bill-addr">123 Đường Bánh Mì, Q.1, TP.HCM</p>
    <p class="bill-addr">SĐT: 028 1234 5678</p>
    <div class="bill-dashed-divider"></div>
    <div class="bill-meta-row"><span>Số bill</span><span>${bill.bill_code}</span></div>
    <div class="bill-meta-row"><span>Ngày</span><span>${bill.datetime}</span></div>
    ${customerHtml}
    <div class="bill-dashed-divider"></div>
    ${itemsHtml}
    <div class="bill-dashed-divider"></div>
    <div class="bill-meta-row"><span>Tạm tính</span><span>${formatVND(bill.subtotal)}</span></div>
    ${discountHtml}
    <div class="bill-grand-total"><span>TỔNG CỘNG</span><span>${formatVND(bill.total)}</span></div>
    <div class="bill-meta-row"><span>Thanh toán</span><span>${bill.payment_method === "cash" ? "Tiền mặt" : "Chuyển khoản"}</span></div>
    ${qrHtml}
    <div class="bill-dashed-divider"></div>
    <p class="bill-thanks">Cảm ơn quý khách đã ủng hộ!</p>
    <p class="bill-thanks-small">Hẹn gặp lại tại 3ITECH Bakery</p>
  `;
}

billModalOverlay.onclick = (e) => {
  if (e.target === billModalOverlay) billModalOverlay.classList.add("hidden");
};

printNowBtn.onclick = () => window.print();

newOrderBtn.onclick = () => {
  detections = [];
  discountApplied = null;
  discountCodeInput.value = "";
  discountAppliedText.classList.add("hidden");
  customerName.value = "";
  customerPhone.value = "";
  saveCustomerCheckbox.checked = false;
  previewImg.src = "";
  fileInput._lastFile = null;
  fileInput.value = "";
  emptyZone.classList.remove("hidden");
  imagePreviewWrap.classList.add("hidden");
  detectBtn.classList.add("hidden");
  hideDetectionSummary();
  renderItems();
  billModalOverlay.classList.add("hidden");
};


const MANUAL_ADD_STORAGE_KEY = "manualAddQueue";

function importManualAddQueue() {
  let queue = [];
  try {
    const raw = localStorage.getItem(MANUAL_ADD_STORAGE_KEY);
    queue = raw ? JSON.parse(raw) : [];
  } catch (err) {
    queue = [];
  }

  if (queue.length === 0) return;

  queue.forEach((entry) => {
    detections.push({
      detection_id: entry.detection_id || `manual_${entry.id}_${uid()}`,
      id: entry.id,
      name: entry.name,
      price: entry.price,
      qty: entry.qty,
      confidence: null,
      bbox: null,
    });
  });

  localStorage.removeItem(MANUAL_ADD_STORAGE_KEY);
  renderItems();
}


renderItems();
importManualAddQueue();