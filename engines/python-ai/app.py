import base64
import io
import os
import subprocess
import tempfile
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "models")
U2NET_DIR = os.path.join(MODELS_DIR, "u2net")
HF_DIR = os.path.join(MODELS_DIR, "hf")
HF_HUB_DIR = os.path.join(HF_DIR, "hub")
WHISPER_DIR = os.path.join(MODELS_DIR, "whisper")
UPSCALER_DIR = os.path.join(MODELS_DIR, "upscaler")
XDG_DIR = os.path.join(MODELS_DIR, "xdg")

for _d in (MODELS_DIR, U2NET_DIR, HF_DIR, HF_HUB_DIR, WHISPER_DIR, UPSCALER_DIR, XDG_DIR):
    os.makedirs(_d, exist_ok=True)

os.environ.setdefault("U2NET_HOME", U2NET_DIR)
os.environ.setdefault("HF_HOME", HF_DIR)
os.environ.setdefault("HF_HUB_CACHE", HF_HUB_DIR)
os.environ.setdefault("WHISPER_MODEL_DIR", WHISPER_DIR)
os.environ.setdefault("XDG_CACHE_HOME", XDG_DIR)
os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")

app = FastAPI(title="Asta Python AI Worker", version="1.1.0")

_rembg_session = None
_whisper_model = None
_esrgan_session = None
_rapidocr_engine = None


def _cap_image_size(img, max_side: int = 1280):
    from PIL import Image
    if max(img.width, img.height) > max_side:
        ratio = max_side / max(img.width, img.height)
        return img.resize(
            (max(1, int(img.width * ratio)), max(1, int(img.height * ratio))),
            Image.Resampling.LANCZOS,
        )
    return img


def _get_rembg_session():
    global _rembg_session
    from rembg import new_session
    if _rembg_session is None:
        _rembg_session = new_session(os.getenv("REMBG_MODEL", "isnet-general-use"))
    return _rembg_session


class RembgRequest(BaseModel):
    imageBase64: str


class PortraitRequest(BaseModel):
    imageBase64: str
    blurRadius: int = 18


class SketchRequest(BaseModel):
    imageBase64: str
    style: str = "sketch"


class UpscaleRequest(BaseModel):
    imageBase64: str
    scale: int = 2


class CompressRequest(BaseModel):
    imageBase64: str
    quality: int = 65


class Img2PdfRequest(BaseModel):
    imageBase64: str


class QrRequest(BaseModel):
    text: str


class OcrRequest(BaseModel):
    imageBase64: str
    lang: str = "ind+eng"


class SttRequest(BaseModel):
    audioBase64: str
    language: str = "id"


class TtsRequest(BaseModel):
    text: str
    voice: str = "id-ID-GadisNeural"



@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "asta-python-ai",
        "modelsDir": MODELS_DIR,
    }


@app.post("/vision/rembg")
def vision_rembg(req: RembgRequest):
    try:
        from PIL import Image
        from rembg import remove
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"rembg/pillow tidak terpasang: {exc}")

    try:
        raw = base64.b64decode(req.imageBase64)
        img = _cap_image_size(Image.open(io.BytesIO(raw)).convert("RGBA"), 1280)
        out_img = remove(img, session=_get_rembg_session())
        buf = io.BytesIO()
        out_img.save(buf, format="PNG")
        return {"imageBase64": base64.b64encode(buf.getvalue()).decode("ascii")}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/vision/portrait")
def vision_portrait(req: PortraitRequest):
    try:
        from PIL import Image, ImageFilter
        from rembg import remove
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"rembg/pillow tidak terpasang: {exc}")

    try:
        raw = base64.b64decode(req.imageBase64)
        orig = _cap_image_size(Image.open(io.BytesIO(raw)).convert("RGBA"), 1280)
        fg = remove(orig, session=_get_rembg_session())
        radius = max(4, min(40, int(req.blurRadius or 18)))
        bg_blurred = orig.filter(ImageFilter.GaussianBlur(radius=radius))
        composed = Image.alpha_composite(bg_blurred, fg).convert("RGB")
        buf = io.BytesIO()
        composed.save(buf, format="JPEG", quality=92)
        return {"imageBase64": base64.b64encode(buf.getvalue()).decode("ascii")}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/vision/sketch")
def vision_sketch(req: SketchRequest):
    try:
        import numpy as np
        from PIL import Image, ImageFilter, ImageOps
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"pillow/numpy tidak terpasang: {exc}")

    try:
        raw = base64.b64decode(req.imageBase64)
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        style = (req.style or "sketch").lower().strip()

        if style == "grayscale":
            out = ImageOps.grayscale(img).convert("RGB")
        elif style == "invert":
            out = ImageOps.invert(img)
        elif style == "cartoon":
            poster = ImageOps.posterize(img, 4)
            edges = ImageOps.invert(img.convert("L").filter(ImageFilter.FIND_EDGES))
            edges_rgb = edges.point(lambda p: 255 if p > 180 else 0).convert("RGB")
            arr_p = np.asarray(poster, dtype=np.int16)
            arr_e = np.asarray(edges_rgb, dtype=np.int16)
            combined = np.clip((arr_p * arr_e) // 255, 0, 255).astype(np.uint8)
            out = Image.fromarray(combined)
        else:
            # Pencil sketch via color-dodge blend
            gray = ImageOps.grayscale(img)
            inv = ImageOps.invert(gray)
            blur = inv.filter(ImageFilter.GaussianBlur(radius=12))
            g_arr = np.asarray(gray, dtype=np.float32)
            b_arr = np.asarray(blur, dtype=np.float32)
            denom = np.maximum(255.0 - b_arr, 1.0)
            sketch_arr = np.clip((g_arr * 255.0) / denom, 0, 255).astype(np.uint8)
            out = Image.fromarray(sketch_arr).convert("RGB")

        buf = io.BytesIO()
        out.save(buf, format="PNG")
        return {"imageBase64": base64.b64encode(buf.getvalue()).decode("ascii")}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


def _get_esrgan_session():
    global _esrgan_session
    if _esrgan_session is None:
        import onnxruntime as ort
        esrgan_file = os.getenv("ESRGAN_MODEL_FILE", "RealESRGAN_x2plus.onnx")
        esrgan_path = os.path.join(os.environ.get("UPSCALER_MODEL_DIR", UPSCALER_DIR), esrgan_file)
        if not os.path.exists(esrgan_path):
            raise FileNotFoundError(f"Model Real-ESRGAN belum tersedia di {esrgan_path}")
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        opts.inter_op_num_threads = 1
        _esrgan_session = ort.InferenceSession(esrgan_path, sess_options=opts, providers=["CPUExecutionProvider"])
    return _esrgan_session


def _upscale_with_esrgan(img):
    import numpy as np
    from PIL import Image

    sess = _get_esrgan_session()
    input_name = sess.get_inputs()[0].name
    # Batasi sisi input max 1024px agar inference CPU cepat & aman RAM
    max_in = 1024
    if max(img.width, img.height) > max_in:
        ratio = max_in / max(img.width, img.height)
        img = img.resize((max(1, int(img.width * ratio)), max(1, int(img.height * ratio))), Image.Resampling.LANCZOS)

    arr = np.asarray(img, dtype=np.float32) / 255.0
    h, w, _ = arr.shape
    scale = 2
    tile = 192
    pad = 8
    out_arr = np.zeros((h * scale, w * scale, 3), dtype=np.float32)

    for y in range(0, h, tile):
        for x in range(0, w, tile):
            y0 = max(0, y - pad)
            x0 = max(0, x - pad)
            y1 = min(h, y + tile + pad)
            x1 = min(w, x + tile + pad)
            patch = arr[y0:y1, x0:x1, :]
            inp = np.transpose(patch, (2, 0, 1))[None, ...]
            pred = sess.run(None, {input_name: inp})[0][0]
            pred = np.clip(np.transpose(pred, (1, 2, 0)), 0.0, 1.0)

            oy0 = (y - y0) * scale
            ox0 = (x - x0) * scale
            ty1 = min(h, y + tile)
            tx1 = min(w, x + tile)
            oh = (ty1 - y) * scale
            ow = (tx1 - x) * scale
            out_arr[y * scale:ty1 * scale, x * scale:tx1 * scale, :] = pred[oy0:oy0 + oh, ox0:ox0 + ow, :]

    return Image.fromarray((out_arr * 255.0).round().astype(np.uint8))


@app.post("/vision/upscale")
def vision_upscale(req: UpscaleRequest):
    try:
        from PIL import Image, ImageEnhance, ImageFilter
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"pillow tidak terpasang: {exc}")

    try:
        raw = base64.b64decode(req.imageBase64)
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        target_scale = 4 if int(req.scale or 2) >= 4 else 2
        actual_scale = target_scale
        try:
            up = _upscale_with_esrgan(img)
            engine = "RealESRGAN_x2plus"
            if target_scale >= 4:
                if max(up.width, up.height) <= 1024:
                    up = _upscale_with_esrgan(up)
                    engine = "RealESRGAN_x2plus (2-pass 4x)"
                else:
                    max_dim = 4096
                    new_w = min(max_dim, up.width * 2)
                    new_h = min(max_dim, up.height * 2)
                    up = up.resize((new_w, new_h), Image.Resampling.LANCZOS)
                    up = up.filter(ImageFilter.UnsharpMask(radius=1.2, percent=115, threshold=2))
                    engine = "RealESRGAN_x2plus + Lanczos"
        except Exception:
            max_dim = 4096
            new_w = min(max_dim, img.width * target_scale)
            new_h = min(max_dim, img.height * target_scale)
            up = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
            up = up.filter(ImageFilter.UnsharpMask(radius=1.6, percent=135, threshold=2))
            up = ImageEnhance.Sharpness(up).enhance(1.15)
            up = ImageEnhance.Contrast(up).enhance(1.06)
            engine = "Pillow-Lanczos"
        buf = io.BytesIO()
        up.save(buf, format="PNG")
        return {
            "imageBase64": base64.b64encode(buf.getvalue()).decode("ascii"),
            "engine": engine,
            "scale": actual_scale,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/vision/compress")
def vision_compress(req: CompressRequest):
    try:
        from PIL import Image
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"pillow tidak terpasang: {exc}")

    try:
        raw = base64.b64decode(req.imageBase64)
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        q = max(15, min(90, int(req.quality or 65)))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=q, optimize=True)
        return {"imageBase64": base64.b64encode(buf.getvalue()).decode("ascii")}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/vision/img2pdf")
def vision_img2pdf(req: Img2PdfRequest):
    try:
        from PIL import Image
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"pillow tidak terpasang: {exc}")

    try:
        raw = base64.b64decode(req.imageBase64)
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format="PDF", resolution=100.0)
        return {"pdfBase64": base64.b64encode(buf.getvalue()).decode("ascii")}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/vision/qr")
def vision_qr(req: QrRequest):
    try:
        import qrcode
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"qrcode tidak terpasang: {exc}")

    try:
        qr = qrcode.QRCode(border=2, box_size=10)
        qr.add_data(req.text)
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white").convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return {"imageBase64": base64.b64encode(buf.getvalue()).decode("ascii")}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/vision/rgba")
def vision_rgba(req: RembgRequest):
    try:
        from PIL import Image
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"pillow tidak terpasang: {exc}")

    try:
        raw = base64.b64decode(req.imageBase64)
        img = Image.open(io.BytesIO(raw)).convert("RGBA")
        return {
            "width": img.width,
            "height": img.height,
            "rgbaBase64": base64.b64encode(img.tobytes()).decode("ascii"),
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


def _get_rapidocr():
    global _rapidocr_engine
    if _rapidocr_engine is None:
        from rapidocr import RapidOCR
        _rapidocr_engine = RapidOCR()
    return _rapidocr_engine


@app.post("/vision/ocr")
def vision_ocr(req: OcrRequest):
    try:
        from PIL import Image
        import numpy as np
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"pillow/numpy tidak terpasang: {exc}")

    try:
        raw = base64.b64decode(req.imageBase64)
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        text = ""
        try:
            ocr_engine = _get_rapidocr()
            res = ocr_engine(np.asarray(img))
            txts = getattr(res, "txts", None)
            if txts:
                text = "\n".join(str(t).strip() for t in txts if str(t).strip())
            elif isinstance(res, tuple) and len(res) >= 1 and res[0]:
                text = "\n".join(str(item[1]).strip() for item in res[0] if len(item) >= 2 and str(item[1]).strip())
        except Exception:
            text = ""

        if not text:
            import pytesseract
            text = pytesseract.image_to_string(img, lang=req.lang or "eng")
        return {"text": text.strip()}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


def _decode_audio_ffmpeg(input_path: str):
    import numpy as np

    ffmpeg_bin = os.getenv("FFMPEG_BIN", "ffmpeg") or "ffmpeg"
    proc = subprocess.run(
        [
            ffmpeg_bin,
            "-nostdin",
            "-threads", "0",
            "-i", input_path,
            "-f", "f32le",
            "-acodec", "pcm_f32le",
            "-ac", "1",
            "-ar", "16000",
            "pipe:1",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout:
        err_msg = proc.stderr.decode("utf-8", errors="ignore").strip()
        raise RuntimeError(f"ffmpeg gagal mendekode audio: {err_msg or f'exit {proc.returncode}'}")
    return np.frombuffer(proc.stdout, dtype=np.float32).copy()


@app.post("/audio/stt")
def audio_stt(req: SttRequest):
    global _whisper_model
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"faster-whisper tidak terpasang: {exc}")

    tmp_path = None
    try:
        raw = base64.b64decode(req.audioBase64)
        with tempfile.NamedTemporaryFile(suffix=".ogg", delete=False) as tf:
            tf.write(raw)
            tmp_path = tf.name

        if _whisper_model is None:
            model_size = os.getenv("WHISPER_MODEL", "deepdml/faster-whisper-large-v3-turbo-ct2")
            _whisper_model = WhisperModel(
                model_size,
                device="cpu",
                compute_type="int8",
                download_root=os.environ.get("WHISPER_MODEL_DIR", WHISPER_DIR),
            )

        audio_input = _decode_audio_ffmpeg(tmp_path)
        if audio_input.size == 0:
            raise RuntimeError("Audio kosong atau tidak berisi suara yang dapat didekode.")

        segments, _ = _whisper_model.transcribe(
            audio_input,
            language=req.language or "id",
            beam_size=5,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 500},
            condition_on_previous_text=False,
            initial_prompt="Transkrip percakapan bahasa Indonesia yang jelas dengan tanda baca rapi.",
        )
        text = " ".join(seg.text.strip() for seg in segments if seg.text).strip()
        return {"text": text}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


@app.post("/audio/tts")
async def audio_tts(req: TtsRequest):
    try:
        import edge_tts
    except ImportError as exc:
        raise HTTPException(status_code=503, detail=f"edge-tts tidak terpasang: {exc}")

    try:
        voice = req.voice or "id-ID-GadisNeural"
        communicate = edge_tts.Communicate(req.text, voice)
        buf = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio":
                buf.write(chunk["data"])
        audio_bytes = buf.getvalue()
        if not audio_bytes:
            raise RuntimeError("Audio TTS kosong.")
        return {"mp3Base64": base64.b64encode(audio_bytes).decode("ascii")}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
