#!/usr/bin/env python3
"""
Somé (染め) Studio Local Server + AI Neural Recolor Proxy
Zero external Python dependencies (uses stdlib urllib, json, base64, subprocess).
Usage: python3 serve.py [port]

Default AI Engine:
  - Antigravity Quota (local `agy` CLI -> Nano Banana `image-generator`, $0 extra billing, no API key needed)

Optional third-party providers (configure in browser AI Settings or env vars):
  FAL_KEY
  OPENAI_API_KEY
  OPENROUTER_API_KEY
"""

import base64
import http.server
import json
import mimetypes
import os
import re
import shutil
import socket
import ssl
import struct
import subprocess
import sys
import urllib.error
import urllib.request
import uuid
import zlib

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8420
ROOT = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(ROOT, ".cache_ai")
os.makedirs(CACHE_DIR, exist_ok=True)

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")


def find_agy_binary():
    found = shutil.which("agy")
    if found:
        return found
    candidate = os.path.expanduser("~/.local/bin/agy")
    if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
        return candidate
    return None


PROVIDERS = {
    "agy": {
        "name": "Antigravity Quota (Nano Banana · $0)",
        "env_var": None,
        "requires_api_key": False,
        "supports_reference_image": True,
        "models": [
            "nano-banana-agy",
        ],
    },
    "fal": {
        "name": "Fal.ai (Flux Kontext)",
        "env_var": "FAL_KEY",
        "requires_api_key": True,
        "supports_reference_image": False,
        "models": [
            "fal-ai/flux-pro/kontext",
            "fal-ai/flux-kontext/dev",
        ],
    },
    "openai": {
        "name": "OpenAI (gpt-image-1)",
        "env_var": "OPENAI_API_KEY",
        "requires_api_key": True,
        "supports_reference_image": True,
        "models": [
            "gpt-image-1",
        ],
    },
    "openrouter": {
        "name": "OpenRouter (Gemini Image)",
        "env_var": "OPENROUTER_API_KEY",
        "requires_api_key": True,
        "supports_reference_image": True,
        "models": [
            "google/gemini-2.5-flash-image-preview",
            "google/gemini-2.5-flash-image",
        ],
    },
}


def strip_data_url(data_url):
    """Return (mime_type, raw_base64_str) from a data URL or raw base64 string."""
    if not data_url:
        return None, None
    if data_url.startswith("data:"):
        header, b64 = data_url.split(",", 1)
        mime = header.split(";")[0].replace("data:", "").strip() or "image/png"
        return mime, b64
    return "image/png", data_url


def hex_to_rgb(hex_str):
    h = (hex_str or "").strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return (128, 128, 128)
    try:
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
    except ValueError:
        return (128, 128, 128)


def render_palette_swatch_png(palette, width=512, height=128):
    """Pure-stdlib PNG generator for a visual color-swatch reference card."""
    colors = [hex_to_rgb(c) for c in (palette or []) if c]
    if not colors:
        colors = [(20, 20, 22), (107, 102, 94), (244, 241, 234)]
    # Sort dark -> light by perceptual luminance so Nano Banana sees shadows -> highlights cleanly
    colors.sort(key=lambda rgb: 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2])
    n = len(colors)

    row_bytes = bytearray([0])  # PNG filter type 0 (None)
    for x in range(width):
        idx = min(n - 1, (x * n) // width)
        r, g, b = colors[idx]
        row_bytes.extend((r, g, b))
    raw = bytes(row_bytes) * height

    def png_chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", crc)

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", zlib.compress(raw, level=6))
        + png_chunk(b"IEND", b"")
    )


def build_color_grade_prompt(palette, look_name, user_prompt, has_reference, has_swatch_card=False, intensity=0.85):
    palette_str = ", ".join(palette) if palette else "cinematic film tones"
    strength_desc = (
        "bold, full semantic palette transfer (commit decisively to the target palette across objects, surfaces, and lighting)"
        if intensity >= 0.75
        else "balanced semantic palette transfer"
        if intensity >= 0.45
        else "subtle, restrained atmospheric palette shift"
    )
    parts = [
        "Act as a Huedini-grade semantic AI color-palette transfer engine.",
        "Task: Semantically recolor and relight the target image so it belongs 100% to the target color palette, while keeping the underlying photograph completely pixel-aligned.",
        "STRICT STRUCTURE & ALIGNMENT LOCK (NON-NEGOTIABLE):",
        "- Preserve the EXACT same aspect ratio, framing, camera angle, crop, object boundaries, faces, expressions, poses, hair, clothing shapes, and text as the target image.",
        "- Do NOT add, remove, move, resize, or reshape ANY object, person, or background element.",
        "- Every edge and silhouette must align 1-to-1 with the target image so a before/after wipe aligns cleanly.",
        "SEMANTIC PALETTE TRANSFER RULES:",
        "- Do NOT merely slap a flat monochrome tint or uniform wash over the whole photo.",
        "- Intelligently map distinct semantic regions (deep shadows, backgrounds, skies, walls, architecture, garments, foliage, props, light sources, specular highlights) onto distinct colors from the target palette so the scene has rich multi-tone color separation and believable bounce light.",
        f"- TARGET PALETTE ({look_name or 'Custom Palette'}): {palette_str} (ordered from deepest shadows to brightest highlights).",
        f"- TRANSFER STRENGTH: Apply a {strength_desc}.",
    ]
    if has_reference:
        parts.append(
            "- COLOR REFERENCE IMAGE: Study the reference image strictly for its exact color palette, tonal curve, shadow/midtone/highlight hues, contrast, and lighting atmosphere. Transfer that complete color world onto the target image without copying any objects or layout from the reference."
        )
    if has_swatch_card:
        parts.append(
            "- PALETTE SWATCH CARD: A visual swatch strip image of the exact target palette (ordered dark shadow -> midtone -> accent -> highlight) is attached. Match these exact observed colors faithfully across the recolored scene."
        )
    parts.append(
        "- MATERIAL & SKIN FIDELITY: Maintain crisp tonal depth, natural specular highlights, clean blacks, and realistic material reflections. Keep human skin tones flattering and believable in the new lighting unless the palette or user prompt explicitly calls for stylized neon/monochrome skin."
    )
    if user_prompt and user_prompt.strip():
        parts.append(f"- USER CREATIVE DIRECTION (HIGHEST PRIORITY): {user_prompt.strip()}")
    return "\n".join(parts)


def call_agy_nano_banana(source_data_url, ref_data_url, prompt, palette=None):
    agy_bin = find_agy_binary()
    if not agy_bin:
        raise RuntimeError("`agy` CLI was not found on PATH (~/.local/bin/agy).")

    job_id = uuid.uuid4().hex[:10]
    src_mime, src_b64 = strip_data_url(source_data_url)
    src_ext = "png" if "png" in (src_mime or "") else "jpg"
    src_path = os.path.join(CACHE_DIR, f"{job_id}_src.{src_ext}")

    ref_path = None
    swatch_path = None
    with open(src_path, "wb") as f:
        f.write(base64.b64decode(src_b64))

    if ref_data_url:
        ref_mime, ref_b64 = strip_data_url(ref_data_url)
        ref_ext = "png" if "png" in (ref_mime or "") else "jpg"
        ref_path = os.path.join(CACHE_DIR, f"{job_id}_ref.{ref_ext}")
        with open(ref_path, "wb") as f:
            f.write(base64.b64decode(ref_b64))

    # Always synthesize a visual palette swatch card when no photo reference is provided
    # so Nano Banana visually sees the exact palette colors rather than guessing hex codes.
    if not ref_path and palette:
        swatch_path = os.path.join(CACHE_DIR, f"{job_id}_swatch.png")
        with open(swatch_path, "wb") as f:
            f.write(render_palette_swatch_png(palette))

    try:
        ref_clauses = []
        if ref_path:
            ref_clauses.append(
                f"Pass the reference photo at {ref_path} strictly as the color-palette and lighting mood reference."
            )
        if swatch_path:
            ref_clauses.append(
                f"Pass the visual palette swatch strip at {swatch_path} as the exact target color palette reference (do NOT draw the swatch strip into the output image; only use its colors to recolor the target image)."
            )
        ref_clause = (" " + " ".join(ref_clauses)) if ref_clauses else ""
        agy_instruction = (
            f"Invoke the image-generator subagent (Nano Banana) to edit the target image at {src_path}, preserving its exact aspect ratio and pixel-aligned composition.{ref_clause}\n\n"
            f"Pass these exact editing instructions to image-generator:\n{prompt}\n\n"
            f"Once image-generator returns the saved output image path, reply ONLY with that single absolute file path and nothing else."
        )

        env = os.environ.copy()
        env["PATH"] = f"{os.path.expanduser('~/.local/bin')}:{env.get('PATH', '')}"

        proc = subprocess.run(
            [
                agy_bin,
                "--dangerously-skip-permissions",
                "--disable-slash-commands",
                "--effort",
                "low",
                f"-p={agy_instruction}",
            ],
            capture_output=True,
            text=True,
            timeout=180,
            env=env,
        )

        combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
        if proc.returncode != 0:
            raise RuntimeError(f"agy exited with code {proc.returncode}: {combined[-400:]}")

        # Find all existing image file paths mentioned in output, excluding our own input files
        candidates = re.findall(r"(/[A-Za-z0-9._/\-]+\.(?:png|jpe?g|webp))", combined, flags=re.IGNORECASE)
        excluded = {os.path.abspath(src_path)}
        if ref_path:
            excluded.add(os.path.abspath(ref_path))
        if swatch_path:
            excluded.add(os.path.abspath(swatch_path))

        out_path = None
        for cand in reversed(candidates):
            abs_c = os.path.abspath(cand)
            if abs_c not in excluded and os.path.isfile(abs_c):
                out_path = abs_c
                break

        if not out_path:
            raise RuntimeError(f"Antigravity image-generator did not return a readable image file. Output: {combined[-400:]}")

        ext = os.path.splitext(out_path)[1].lower()
        mime = "image/jpeg" if ext in (".jpg", ".jpeg") else "image/webp" if ext == ".webp" else "image/png"
        with open(out_path, "rb") as f:
            raw = f.read()
        return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"
    finally:
        for p in (src_path, ref_path, swatch_path):
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass


def http_json_request(url, payload, headers, timeout=120):
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Upstream API error ({e.code}): {err_body[:500]}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"Network error contacting provider: {e.reason}")


def fetch_url_as_data_url(url, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": "SomeStudio/2.0"})
    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        ctype = resp.headers.get("Content-Type", "image/png").split(";")[0].strip()
        raw = resp.read()
        return f"data:{ctype};base64,{base64.b64encode(raw).decode('ascii')}"


def call_fal_kontext(api_key, model, source_data_url, prompt):
    url = f"https://fal.run/{model}"
    payload = {
        "prompt": prompt,
        "image_url": source_data_url,
        "output_format": "png",
        "guidance_scale": 3.5,
    }
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Key {api_key}",
    }
    res = http_json_request(url, payload, headers)
    images = res.get("images") or []
    if images and images[0].get("url"):
        img_url = images[0]["url"]
        if img_url.startswith("data:"):
            return img_url
        return fetch_url_as_data_url(img_url)
    raise RuntimeError(f"Fal.ai returned no image: {json.dumps(res)[:300]}")


def call_openai_edit(api_key, model, source_data_url, ref_data_url, prompt):
    src_mime, src_b64 = strip_data_url(source_data_url)
    src_bytes = base64.b64decode(src_b64)
    ext = "png" if "png" in src_mime else "jpg"

    boundary = f"----SomeBoundary{uuid.uuid4().hex}"
    body = bytearray()

    def add_field(name, value):
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8"))
        body.extend(str(value).encode("utf-8"))
        body.extend(b"\r\n")

    def add_file(field_name, filename, content_type, data_bytes):
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(
            f'Content-Disposition: form-data; name="{field_name}"; filename="{filename}"\r\n'.encode("utf-8")
        )
        body.extend(f"Content-Type: {content_type}\r\n\r\n".encode("utf-8"))
        body.extend(data_bytes)
        body.extend(b"\r\n")

    add_field("model", model)
    add_field("prompt", prompt)
    add_file("image[]", f"target.{ext}", src_mime, src_bytes)

    if ref_data_url:
        ref_mime, ref_b64 = strip_data_url(ref_data_url)
        ref_bytes = base64.b64decode(ref_b64)
        ref_ext = "png" if "png" in ref_mime else "jpg"
        add_file("image[]", f"reference.{ref_ext}", ref_mime, ref_bytes)

    body.extend(f"--{boundary}--\r\n".encode("utf-8"))

    req = urllib.request.Request(
        "https://api.openai.com/v1/images/edits",
        data=bytes(body),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
        method="POST",
    )
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=120, context=ctx) as resp:
            res = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"OpenAI API error ({e.code}): {err_body[:500]}")

    data_list = res.get("data") or []
    if data_list:
        if data_list[0].get("b64_json"):
            return f"data:image/png;base64,{data_list[0]['b64_json']}"
        if data_list[0].get("url"):
            return fetch_url_as_data_url(data_list[0]["url"])
    raise RuntimeError(f"OpenAI returned no image: {json.dumps(res)[:300]}")


def call_openrouter(api_key, model, source_data_url, ref_data_url, prompt):
    content = [
        {"type": "text", "text": prompt},
        {"type": "image_url", "image_url": {"url": source_data_url}},
    ]
    if ref_data_url:
        content.append({"type": "image_url", "image_url": {"url": ref_data_url}})

    payload = {
        "model": model,
        "modalities": ["image", "text"],
        "messages": [{"role": "user", "content": content}],
    }
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
        "HTTP-Referer": "http://127.0.0.1:8420",
        "X-Title": "Some Studio",
    }
    res = http_json_request("https://openrouter.ai/api/v1/chat/completions", payload, headers)
    choices = res.get("choices") or []
    if choices:
        msg = choices[0].get("message") or {}
        for img_entry in msg.get("images") or []:
            img_url = (img_entry.get("image_url") or {}).get("url") or img_entry.get("url")
            if img_url:
                return img_url if img_url.startswith("data:") else fetch_url_as_data_url(img_url)
        msg_content = msg.get("content")
        if isinstance(msg_content, list):
            for part in msg_content:
                if part.get("type") == "image_url":
                    u = (part.get("image_url") or {}).get("url")
                    if u:
                        return u if u.startswith("data:") else fetch_url_as_data_url(u)
    raise RuntimeError(f"OpenRouter returned no image: {json.dumps(res)[:300]}")


class SomeHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def _send_json(self, status, obj):
        raw = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/providers":
            agy_ready = bool(find_agy_binary())
            info = {}
            for key, spec in PROVIDERS.items():
                has_env = agy_ready if key == "agy" else bool(spec["env_var"] and os.environ.get(spec["env_var"]))
                info[key] = {
                    "name": spec["name"],
                    "models": spec["models"],
                    "requiresApiKey": spec["requires_api_key"],
                    "supportsReferenceImage": spec["supports_reference_image"],
                    "hasEnvKey": has_env,
                    "envVar": spec["env_var"],
                }
            self._send_json(200, {"providers": info})
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/api/neural-recolor":
            self._send_json(404, {"error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 30 * 1024 * 1024:
                self._send_json(400, {"error": "Invalid payload size"})
                return
            body = json.loads(self.rfile.read(length).decode("utf-8"))

            provider = body.get("provider", "agy")
            if provider not in PROVIDERS:
                self._send_json(400, {"error": f"Unknown provider: {provider}"})
                return

            spec = PROVIDERS[provider]
            model = body.get("model") or spec["models"][0]
            source_image = body.get("sourceImage")
            ref_image = body.get("referenceImage")
            palette = body.get("palette") or []
            look_name = body.get("lookName") or "Custom Palette"
            user_prompt = body.get("userPrompt") or ""
            intensity = float(body.get("intensity", 0.85))

            if not source_image:
                self._send_json(400, {"error": "Missing sourceImage"})
                return

            has_ref = bool(ref_image and spec["supports_reference_image"])
            has_swatch = bool(provider == "agy" and not has_ref and palette)
            prompt = build_color_grade_prompt(
                palette=palette,
                look_name=look_name,
                user_prompt=user_prompt,
                has_reference=has_ref,
                has_swatch_card=has_swatch,
                intensity=intensity,
            )

            if provider == "agy":
                result_url = call_agy_nano_banana(source_image, ref_image, prompt, palette=palette)
            else:
                api_key = (body.get("apiKey") or "").strip() or (
                    os.environ.get(spec["env_var"], "").strip() if spec["env_var"] else ""
                )
                if not api_key:
                    self._send_json(
                        400,
                        {"error": f"Missing API key for {spec['name']}. Enter your key in AI Settings or switch to Antigravity Quota (Nano Banana)."},
                    )
                    return
                if provider == "fal":
                    result_url = call_fal_kontext(api_key, model, source_image, prompt)
                elif provider == "openai":
                    result_url = call_openai_edit(api_key, model, source_image, ref_image, prompt)
                elif provider == "openrouter":
                    result_url = call_openrouter(api_key, model, source_image, ref_image, prompt)
                else:
                    raise RuntimeError("Unsupported provider")

            self._send_json(200, {"image": result_url, "provider": provider, "model": model})
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return None


if __name__ == "__main__":
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    with http.server.ThreadingHTTPServer(("0.0.0.0", PORT), SomeHandler) as httpd:
        lan_ip = get_lan_ip()
        print("Somé (染め) Studio running at:")
        print(f"  Local:   http://127.0.0.1:{PORT}")
        if lan_ip:
            print(f"  Network: http://{lan_ip}:{PORT}")
        print("Press Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")
