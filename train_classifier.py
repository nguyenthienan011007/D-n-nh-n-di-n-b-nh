

import os
import json
import time
import copy

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader, random_split
from torchvision import datasets, models, transforms


DATASET_DIR   = "dataset"
WEIGHTS_DIR   = "models/weights"
IMG_SIZE      = 224
BATCH_SIZE    = 16
NUM_EPOCHS    = 15
LEARNING_RATE = 1e-4
VAL_SPLIT     = 0.2
DEVICE        = "cuda" if torch.cuda.is_available() else "cpu"



def build_dataloaders():
    train_transform = transforms.Compose([
        transforms.RandomResizedCrop(IMG_SIZE, scale=(0.8, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomRotation(20),
        transforms.ColorJitter(brightness=0.3, contrast=0.3, saturation=0.3),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    val_transform = transforms.Compose([
        transforms.Resize((IMG_SIZE, IMG_SIZE)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    full_dataset = datasets.ImageFolder(DATASET_DIR)
    classes = full_dataset.classes  

    n_val = int(len(full_dataset) * VAL_SPLIT)
    n_train = len(full_dataset) - n_val
    train_set, val_set = random_split(full_dataset, [n_train, n_val])

    
    train_set.dataset = datasets.ImageFolder(DATASET_DIR, transform=train_transform)
    val_set.dataset = datasets.ImageFolder(DATASET_DIR, transform=val_transform)

    train_loader = DataLoader(train_set, batch_size=BATCH_SIZE, shuffle=True, num_workers=2)
    val_loader = DataLoader(val_set, batch_size=BATCH_SIZE, shuffle=False, num_workers=2)

    return train_loader, val_loader, classes


def build_model(num_classes):
    """MobileNetV2 pretrained trên ImageNet, fine-tune classifier head."""
    model = models.mobilenet_v2(weights=models.MobileNet_V2_Weights.IMAGENET1K_V1)

    

    model.classifier[1] = nn.Linear(model.last_channel, num_classes)
    return model


def train_one_epoch(model, loader, criterion, optimizer):
    model.train()
    running_loss, running_correct, total = 0.0, 0, 0

    for inputs, labels in loader:
        inputs, labels = inputs.to(DEVICE), labels.to(DEVICE)
        optimizer.zero_grad()
        outputs = model(inputs)
        loss = criterion(outputs, labels)
        loss.backward()
        optimizer.step()

        running_loss += loss.item() * inputs.size(0)
        running_correct += (outputs.argmax(1) == labels).sum().item()
        total += inputs.size(0)

    return running_loss / total, running_correct / total


def validate(model, loader, criterion):
    model.eval()
    running_loss, running_correct, total = 0.0, 0, 0

    with torch.no_grad():
        for inputs, labels in loader:
            inputs, labels = inputs.to(DEVICE), labels.to(DEVICE)
            outputs = model(inputs)
            loss = criterion(outputs, labels)

            running_loss += loss.item() * inputs.size(0)
            running_correct += (outputs.argmax(1) == labels).sum().item()
            total += inputs.size(0)

    return running_loss / total, running_correct / total


def main():
    print("=" * 60)
    print("  TRAINING CNN CLASSIFIER (Transfer Learning - MobileNetV2)")
    print("=" * 60)
    print(f"  Device: {DEVICE}")

    if not os.path.exists(DATASET_DIR) or not os.listdir(DATASET_DIR):
        print(f"\n  ✗ Thư mục '{DATASET_DIR}' chưa có dữ liệu!")
        print("  → Hãy thêm ảnh vào dataset/<tên_loại_bánh>/*.jpg trước khi train")
        return

    train_loader, val_loader, classes = build_dataloaders()
    print(f"  Số lớp: {len(classes)} → {classes}")
    print(f"  Train: {len(train_loader.dataset)} ảnh | Val: {len(val_loader.dataset)} ảnh")

    if len(train_loader.dataset) < 20:
        print("\n  ⚠  Quá ít ảnh để train hiệu quả! Khuyến nghị tối thiểu 50-100 ảnh/lớp.")

    model = build_model(num_classes=len(classes)).to(DEVICE)
    criterion = nn.CrossEntropyLoss()
    optimizer = optim.Adam(model.parameters(), lr=LEARNING_RATE)
    scheduler = optim.lr_scheduler.ReduceLROnPlateau(optimizer, mode="min", factor=0.5, patience=2)

    best_val_acc = 0.0
    best_model_state = None
    history = {"train_loss": [], "train_acc": [], "val_loss": [], "val_acc": []}

    os.makedirs(WEIGHTS_DIR, exist_ok=True)

    print("\n  Bắt đầu training...\n")
    start = time.time()

    for epoch in range(1, NUM_EPOCHS + 1):
        train_loss, train_acc = train_one_epoch(model, train_loader, criterion, optimizer)
        val_loss, val_acc = validate(model, val_loader, criterion)
        scheduler.step(val_loss)

        history["train_loss"].append(train_loss)
        history["train_acc"].append(train_acc)
        history["val_loss"].append(val_loss)
        history["val_acc"].append(val_acc)

        marker = ""
        if val_acc > best_val_acc:
            best_val_acc = val_acc
            best_model_state = copy.deepcopy(model.state_dict())
            marker = "  ★ best"

        print(f"  Epoch {epoch:2d}/{NUM_EPOCHS} │ "
              f"train_loss={train_loss:.4f} train_acc={train_acc:.3f} │ "
              f"val_loss={val_loss:.4f} val_acc={val_acc:.3f}{marker}")

    elapsed = time.time() - start
    print(f"\n  Hoàn thành training trong {elapsed/60:.1f} phút")
    print(f"  Best validation accuracy: {best_val_acc:.3f}")

    
    torch.save(best_model_state, os.path.join(WEIGHTS_DIR, "cnn_classifier.pth"))
    with open(os.path.join(WEIGHTS_DIR, "classes.json"), "w", encoding="utf-8") as f:
        json.dump(classes, f, ensure_ascii=False, indent=2)

    print(f"\n  ✓ Model: {WEIGHTS_DIR}/cnn_classifier.pth")
    print(f"  ✓ Classes: {WEIGHTS_DIR}/classes.json")

    
    try:
        import matplotlib.pyplot as plt
        fig, axes = plt.subplots(1, 2, figsize=(11, 4))
        axes[0].plot(history["train_loss"], label="train")
        axes[0].plot(history["val_loss"], label="val")
        axes[0].set_title("Loss"); axes[0].legend(); axes[0].set_xlabel("epoch")

        axes[1].plot(history["train_acc"], label="train")
        axes[1].plot(history["val_acc"], label="val")
        axes[1].set_title("Accuracy"); axes[1].legend(); axes[1].set_xlabel("epoch")

        plt.tight_layout()
        plt.savefig("training_report.png", dpi=120)
        print(f"  ✓ Biểu đồ: training_report.png")
    except ImportError:
        print("  (Cài matplotlib để xem biểu đồ training: pip install matplotlib)")

    print("\n" + "=" * 60)
    print("  → Đổi USE_MOCK_MODEL = False trong app.py để dùng model thật")
    print("=" * 60)


if __name__ == "__main__":
    main()
