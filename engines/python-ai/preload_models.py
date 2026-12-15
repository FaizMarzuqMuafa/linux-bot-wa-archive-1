import json
import os
import shutil
import sys
import time
from datetime import datetime, timezone

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "models")
U2NET_DIR = os.path.join(MODELS_DIR, "u2net")
HF_DIR = os.path.join(MODELS_DIR, "hf")
HF_HUB_DIR = os.path.join(HF_DIR, "hub")
WHISPER_DIR = os.path.join(MODELS_DIR, "whisper")
UPSCALER_DIR = os.path.join(MODELS_DIR, "upscaler")
XDG_DIR = os.path.join(MODELS_DIR, "xdg")
MARKER_PATH = os.path.join(MODELS_DIR, ".preloaded.json")

DEFAULT_REMBG_MODEL = "isnet-general-use"
DEFAULT_WHISPER_MODEL = "deepdml/faster-whisper-large-v3-turbo-ct2"
DEFAULT_ESRGAN_REPO = "fernandotonon/QtMeshEditor-realesrgan-onnx"
DEFAULT_ESRGAN_FILE = "RealESRGAN_x2plus.onnx"

for d in (MODELS_DIR, U2NET_DIR, HF_DIR, HF_HUB_DIR, WHISPER_DIR, UPSCALER_DIR, XDG_DIR):
    os.makedirs(d, exist_ok=True)

os.environ["U2NET_HOME"] = U2NET_DIR
os.environ["HF_HOME"] = HF_DIR
os.environ["HF_HUB_CACHE"] = HF_HUB_DIR
os.environ["WHISPER_MODEL_DIR"] = WHISPER_DIR
os.environ["UPSCALER_MODEL_DIR"] = UPSCALER_DIR
os.environ["XDG_CACHE_HOME"] = XDG_DIR


def preload():
    results = {}

    # 1. Preload rembg (default: birefnet-portrait) ke engines/python-ai/models/u2net
    rembg_model = os.getenv("REMBG_MODEL", DEFAULT_REMBG_MODEL)
    try:
        from rembg import new_session
        print(f"[HybridPreload] Mengunduh & memverifikasi model rembg ({rembg_model}) -> {U2NET_DIR}")
        new_session(rembg_model)
        # Bersihkan model birefnet lama yang terlalu berat jika sudah beralih
        if not rembg_model.startswith("birefnet"):
            for root_dir, _, files in os.walk(U2NET_DIR):
                for fn in files:
                    if fn.startswith("birefnet") and fn.endswith(".onnx"):
                        try:
                            os.remove(os.path.join(root_dir, fn))
                        except OSError:
                            pass
        results["rembg"] = {"model": rembg_model, "status": "ready", "path": U2NET_DIR}
    except Exception as exc:
        print(f"[HybridPreload] Peringatan rembg: {exc}", file=sys.stderr)
        results["rembg"] = {"model": rembg_model, "status": "failed", "error": str(exc)}

    # 2. Preload faster-whisper (default: deepdml/faster-whisper-large-v3-turbo-ct2) dengan retry 429
    whisper_model = os.getenv("WHISPER_MODEL", DEFAULT_WHISPER_MODEL)
    last_exc = None
    for attempt in range(1, 5):
        try:
            from faster_whisper import WhisperModel
            print(f"[HybridPreload] Mengunduh & memverifikasi model Whisper ({whisper_model}) -> {WHISPER_DIR}")
            WhisperModel(whisper_model, device="cpu", compute_type="int8", download_root=WHISPER_DIR)
            if "turbo" in whisper_model:
                for old_w in ("models--Systran--faster-whisper-tiny", "models--Systran--faster-whisper-small"):
                    old_w_dir = os.path.join(WHISPER_DIR, old_w)
                    if os.path.isdir(old_w_dir):
                        shutil.rmtree(old_w_dir, ignore_errors=True)
            results["whisper"] = {"model": whisper_model, "status": "ready", "path": WHISPER_DIR}
            last_exc = None
            break
        except Exception as exc:
            last_exc = exc
            if attempt < 4:
                wait_sec = min(45, 5 * (2 ** (attempt - 1)))
                print(f"[HybridPreload] Retry Whisper dalam {wait_sec}s ({attempt}/4): {exc}")
                time.sleep(wait_sec)
    if last_exc is not None:
        print(f"[HybridPreload] Peringatan faster-whisper: {last_exc}", file=sys.stderr)
        results["whisper"] = {"model": whisper_model, "status": "failed", "error": str(last_exc)}

    # 3. Preload Real-ESRGAN x2plus ONNX (~67 MB) ke engines/python-ai/models/upscaler
    esrgan_repo = os.getenv("ESRGAN_MODEL_REPO", DEFAULT_ESRGAN_REPO)
    esrgan_file = os.getenv("ESRGAN_MODEL_FILE", DEFAULT_ESRGAN_FILE)
    esrgan_path = os.path.join(UPSCALER_DIR, esrgan_file)
    try:
        if os.path.exists(esrgan_path) and os.path.getsize(esrgan_path) > 10 * 1024 * 1024:
            print(f"[HybridPreload] Model Real-ESRGAN sudah tersedia permanen -> {esrgan_path}")
        else:
            from huggingface_hub import hf_hub_download
            print(f"[HybridPreload] Mengunduh model Real-ESRGAN ({esrgan_repo}/{esrgan_file}) -> {esrgan_path}")
            downloaded = hf_hub_download(
                repo_id=esrgan_repo,
                filename=esrgan_file,
                local_dir=UPSCALER_DIR,
                token=os.getenv("HF_TOKEN") or os.getenv("HUGGING_FACE_HUB_TOKEN") or None,
            )
            if downloaded and os.path.exists(downloaded) and downloaded != esrgan_path:
                os.replace(downloaded, esrgan_path)
        results["upscaler"] = {
            "model": esrgan_file,
            "status": "ready",
            "path": esrgan_path,
            "sizeBytes": os.path.getsize(esrgan_path),
        }
    except Exception as exc:
        print(f"[HybridPreload] Peringatan Real-ESRGAN: {exc}", file=sys.stderr)
        results["upscaler"] = {"model": esrgan_file, "status": "failed", "error": str(exc)}

    # 4. Preload & verifikasi RapidOCR ONNX (~15 MB)
    try:
        from rapidocr import RapidOCR
        print("[HybridPreload] Memverifikasi model RapidOCR ONNX...")
        RapidOCR()
        results["ocr"] = {"model": "rapidocr", "status": "ready"}
    except Exception as exc:
        print(f"[HybridPreload] Peringatan RapidOCR: {exc}", file=sys.stderr)
        results["ocr"] = {"model": "rapidocr", "status": "failed", "error": str(exc)}

    payload = {
        "preparedAt": datetime.now(timezone.utc).isoformat(),
        "modelsDir": MODELS_DIR,
        "models": results,
    }
    with open(MARKER_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    print(f"[HybridPreload] Selesai. Status tersimpan permanen di {MARKER_PATH}")


if __name__ == "__main__":
    preload()
