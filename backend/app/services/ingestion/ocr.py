from __future__ import annotations

import io
import shutil
import threading
from pathlib import Path
from typing import Optional

from PIL import Image, ImageOps
import pytesseract

Image.MAX_IMAGE_PIXELS = 40_000_000  # Mitigate decompression bomb payloads

from app.core.config import settings
from app.core.logging import logger

_OCR_LOCK = threading.Lock()


def resolve_tesseract_cmd() -> Optional[str]:
    if settings.TESSERACT_CMD and Path(settings.TESSERACT_CMD).exists():
        return settings.TESSERACT_CMD
    which_path = shutil.which("tesseract")
    if which_path:
        return which_path
    candidates = [
        Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
        Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return str(candidate)
    return None


def is_ocr_available() -> bool:
    cmd = resolve_tesseract_cmd()
    if not cmd:
        return False
    with _OCR_LOCK:
        pytesseract.pytesseract.tesseract_cmd = cmd
        try:
            pytesseract.get_tesseract_version()
            return True
        except Exception:
            return False


def ocr_pil_image(image: Image.Image) -> tuple[str, bool]:
    """Thread-safe Tesseract OCR invocation with bounded resize dimensions."""
    cmd = resolve_tesseract_cmd()
    if not cmd:
        logger.warning("Tesseract OCR binary not found; OCR skipped.")
        return "", False

    try:
        gray = ImageOps.grayscale(image)
        if gray.width < 800:
            scale = min(3, max(2, int(1000 / max(gray.width, 1))))
            new_w = min(4096, gray.width * scale)
            new_h = min(4096, gray.height * scale)
            gray = gray.resize((new_w, new_h), Image.Resampling.LANCZOS)
        with _OCR_LOCK:
            pytesseract.pytesseract.tesseract_cmd = cmd
            text = pytesseract.image_to_string(gray, lang=settings.OCR_LANGUAGES)
        return text.strip(), True
    except Exception as exc:
        logger.warning(f"Tesseract OCR failed: {exc}")
        return "", False


def ocr_image_bytes(data: bytes) -> tuple[str, bool, dict]:
    with Image.open(io.BytesIO(data)) as img:
        img.verify()
    with Image.open(io.BytesIO(data)) as img:
        meta = {"width": img.width, "height": img.height, "format": img.format, "mode": img.mode}
        text, ok = ocr_pil_image(img)
        return text, ok, meta
