

import os
import json
import random
import uuid
from datetime import datetime

from flask import Flask, render_template, request, jsonify, send_from_directory
from werkzeug.utils import secure_filename


BASE_DIR = os.path.dirname(os.path.abspath(__file__))

USE_MOCK_MODEL = False
UPLOAD_FOLDER  = os.path.join(BASE_DIR, "uploads")
ALLOWED_EXT    = {"png", "jpg", "jpeg", "webp"}
MENU_FILE      = os.path.join(BASE_DIR, "menu.json")
BILLS_DIR      = os.path.join(BASE_DIR, "bills")
CUSTOMERS_FILE = os.path.join(BASE_DIR, "customers.json")


app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static"),
)
app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16MB

os.makedirs(UPLOAD_FOLDER, exist_ok=True)


def check_required_files():
    problems = []
    if not os.path.exists(MENU_FILE):
        problems.append(f"  ✗ Không tìm thấy menu.json tại: {MENU_FILE}")
    if not os.path.isdir(os.path.join(BASE_DIR, "templates")):
        problems.append(f"  ✗ Không tìm thấy thư mục templates/ tại: {BASE_DIR}")
    if not os.path.isdir(os.path.join(BASE_DIR, "static")):
        problems.append(f"  ✗ Không tìm thấy thư mục static/ tại: {BASE_DIR}")

    if problems:
        print("\n" + "=" * 64)
        print("  LỖI: Thiếu file/thư mục cần thiết để chạy app")
        print("=" * 64)
        for p in problems:
            print(p)
        print(f"\n  Thư mục app.py đang chạy từ: {BASE_DIR}")
        print("=" * 64 + "\n")
        raise SystemExit(1)


def load_menu():
    with open(MENU_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXT



_segmenter = None
_classifier = None


def get_pipeline():
    global _segmenter, _classifier
    if _segmenter is None or _classifier is None:
        from models.sam_segmenter import SAMSegmenter
        from models.cnn_classifier import CNNClassifier
        _segmenter = SAMSegmenter()
        _classifier = CNNClassifier()
    return _segmenter, _classifier


def mock_detect(menu):
    num_items = random.randint(2, 5)
    picked = random.sample(menu, min(num_items, len(menu)))
    results = []
    for item in picked:
        results.append({
            "detection_id": str(uuid.uuid4())[:8],
            "id": item["id"],
            "name": item["name"],
            "price": item["price"],
            "confidence": round(random.uniform(0.82, 0.99), 3),
            "qty": random.randint(1, 3),
            "bbox": {
                "x": round(random.uniform(5, 60), 1),
                "y": round(random.uniform(5, 60), 1),
                "w": round(random.uniform(18, 32), 1),
                "h": round(random.uniform(18, 32), 1),
            },
        })
    return results



MIN_CONFIDENCE_THRESHOLD = 0.55


def real_detect(image_path, menu):
    segmenter, classifier = get_pipeline()
    masks = segmenter.segment(image_path)

    results = []
    menu_by_id = {m["id"]: m for m in menu}

    for mask in masks:
        class_id, confidence = classifier.classify(mask["crop_image"])

        if class_id not in menu_by_id:
            continue

        
        if confidence < MIN_CONFIDENCE_THRESHOLD:
            continue

        item = menu_by_id[class_id]
        results.append({
            "detection_id": str(uuid.uuid4())[:8],
            "id": item["id"],
            "name": item["name"],
            "price": item["price"],
            "confidence": round(float(confidence), 3),
            "qty": 1,
            "bbox": mask["bbox"],
        })

    return results


def _bbox_overlap_ratio(b1, b2):
    
    x1 = max(b1["x"], b2["x"])
    y1 = max(b1["y"], b2["y"])
    x2 = min(b1["x"] + b1["w"], b2["x"] + b2["w"])
    y2 = min(b1["y"] + b1["h"], b2["y"] + b2["h"])
    if x2 <= x1 or y2 <= y1:
        return 0.0
    inter = (x2 - x1) * (y2 - y1)
    area1 = b1["w"] * b1["h"]
    area2 = b2["w"] * b2["h"]
    union = area1 + area2 - inter
    return inter / union if union > 0 else 0.0


def _bbox_center_distance(b1, b2):
    
    cx1 = b1["x"] + b1["w"] / 2
    cy1 = b1["y"] + b1["h"] / 2
    cx2 = b2["x"] + b2["w"] / 2
    cy2 = b2["y"] + b2["h"] / 2
    return ((cx1 - cx2) ** 2 + (cy1 - cy2) ** 2) ** 0.5


def merge_duplicate_items(detections):
    
    OVERLAP_THRESHOLD     = 0.05   
    CENTER_DIST_THRESHOLD = 40.0   

    groups = {}
    for d in detections:
        key = d["id"]
        if key not in groups:
            groups[key] = []
        groups[key].append(d)

    out = []
    for class_id, items in groups.items():
        kept = []
        for item in items:
            is_duplicate = False
            for kept_item in kept:
                if item.get("bbox") and kept_item.get("bbox"):
                    overlap = _bbox_overlap_ratio(item["bbox"], kept_item["bbox"])
                    dist    = _bbox_center_distance(item["bbox"], kept_item["bbox"])
                    if overlap > OVERLAP_THRESHOLD or dist < CENTER_DIST_THRESHOLD:
                        is_duplicate = True
                        break
            if not is_duplicate:
                kept.append(item)

        base = kept[0]
        out.append({
            **base,
            "qty":  len(kept),
            "bbox": base["bbox"],
        })

    return out




@app.route("/")
def index():
    menu = load_menu()
    return render_template("index.html", menu=menu, use_mock=USE_MOCK_MODEL)


@app.route("/them-banh-thu-cong")
def manual_add_page():
    menu = load_menu()
    return render_template("manual_add.html", menu=menu)


@app.route("/api/menu")
def api_menu():
    return jsonify(load_menu())


@app.route("/api/detect", methods=["POST"])
def api_detect():
    if "file" not in request.files:
        return jsonify({"error": "Không có file ảnh"}), 400

    file = request.files["file"]
    if file.filename == "" or not allowed_file(file.filename):
        return jsonify({"error": "File không hợp lệ"}), 400

    filename = secure_filename(f"{uuid.uuid4().hex}_{file.filename}")
    filepath = os.path.join(app.config["UPLOAD_FOLDER"], filename)
    file.save(filepath)

    menu = load_menu()

    try:
        if USE_MOCK_MODEL:
            raw_detections = mock_detect(menu)
        else:
            raw_detections = real_detect(filepath, menu)
    except Exception as e:
        return jsonify({"error": f"Lỗi khi nhận diện: {str(e)}"}), 500

    detections = merge_duplicate_items(raw_detections)

    return jsonify({
        "image_url": f"/uploads/{filename}",
        "detections": detections,
        "mock": USE_MOCK_MODEL,
    })


@app.route("/uploads/<filename>")
def uploaded_file(filename):
    return send_from_directory(app.config["UPLOAD_FOLDER"], filename)


@app.route("/api/bill", methods=["POST"])
def api_bill():
    data = request.get_json()
    items = data.get("items", [])
    customer = data.get("customer", {})
    discount_code = (data.get("discount_code") or "").strip().upper()
    payment_method = data.get("payment_method", "cash")

    subtotal = sum(item["price"] * item["qty"] for item in items)

    discount_table = {"BANH10": 10, "BANH20": 20}
    discount_percent = discount_table.get(discount_code, 0)
    discount_amount = round(subtotal * discount_percent / 100)
    total = subtotal - discount_amount

    now = datetime.now()
    bill_code = f"3IT-{now.strftime('%Y%m%d')}-{random.randint(1000,9999)}"

    bill = {
        "bill_code": bill_code,
        "datetime": now.strftime("%d/%m/%Y %H:%M:%S"),
        "items": items,
        "customer": customer,
        "subtotal": subtotal,
        "discount_code": discount_code if discount_percent else None,
        "discount_percent": discount_percent,
        "discount_amount": discount_amount,
        "total": total,
        "payment_method": payment_method,
    }

    os.makedirs(BILLS_DIR, exist_ok=True)
    with open(os.path.join(BILLS_DIR, f"{bill_code}.json"), "w", encoding="utf-8") as f:
        json.dump(bill, f, ensure_ascii=False, indent=2)

    if data.get("save_customer") and customer.get("name") and customer.get("phone"):
        save_customer(customer)

    return jsonify(bill)


def load_customers():
    if not os.path.exists(CUSTOMERS_FILE):
        return []
    with open(CUSTOMERS_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def save_customer(customer):
    customers = load_customers()
    if not any(c["phone"] == customer["phone"] for c in customers):
        customers.append(customer)
        with open(CUSTOMERS_FILE, "w", encoding="utf-8") as f:
            json.dump(customers, f, ensure_ascii=False, indent=2)


@app.route("/api/customers")
def api_customers():
    return jsonify(load_customers())


if __name__ == "__main__":
    check_required_files()

    print("\n" + "=" * 64)
    print("  3ITECH BAKERY POS — đang khởi động")
    print("=" * 64)
    print(f"  Thư mục app:     {BASE_DIR}")
    print(f"  Menu:            {MENU_FILE}")
    print(f"  Chế độ model:    {'MOCK (demo, chưa cần train)' if USE_MOCK_MODEL else 'THẬT (SAM + CLIP)'}")
    print(f"  → Mở trình duyệt tại: http://127.0.0.1:5000")
    print("=" * 64 + "\n")

    app.run(debug=True, port=5000)