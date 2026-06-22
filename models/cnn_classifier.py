

import os
import json
import torch
import torch.nn as nn
from torchvision import models, transforms

WEIGHTS_PATH = os.path.join(os.path.dirname(__file__), "weights", "cnn_classifier.pth")
CLASSES_PATH = os.path.join(os.path.dirname(__file__), "weights", "classes.json")
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

IMG_SIZE = 224

PREPROCESS = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
])


class CNNClassifier:
    def __init__(self, weights_path=WEIGHTS_PATH, classes_path=CLASSES_PATH, device=DEVICE):
        if not os.path.exists(weights_path) or not os.path.exists(classes_path):
            raise FileNotFoundError(
                f"Chưa có model đã train tại '{weights_path}'.\n"
                f"Hãy chạy: python train_classifier.py  (sau khi đã có ảnh trong dataset/)"
            )

        with open(classes_path, "r", encoding="utf-8") as f:
            self.classes = json.load(f)   

        self.device = device
        self.model = self._build_model(num_classes=len(self.classes))
        self.model.load_state_dict(torch.load(weights_path, map_location=device))
        self.model.to(device)
        self.model.eval()

    def _build_model(self, num_classes):
        """MobileNetV2 với Transfer Learning — thay classifier head cuối."""
        model = models.mobilenet_v2(weights=None)  
        model.classifier[1] = nn.Linear(model.last_channel, num_classes)
        return model

    @torch.no_grad()
    def classify(self, pil_image):
        
        tensor = PREPROCESS(pil_image.convert("RGB")).unsqueeze(0).to(self.device)
        logits = self.model(tensor)
        probs = torch.softmax(logits, dim=1)
        confidence, idx = torch.max(probs, dim=1)
        class_id = self.classes[idx.item()]
        return class_id, confidence.item()
