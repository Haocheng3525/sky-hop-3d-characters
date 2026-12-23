#!/usr/bin/env python3
"""Deterministic glTF 2.0 (.gltf) -> binary GLB (.glb) converter.

Handles embedded `data:` URIs in `buffers` and `images` (and external relative
file URIs), merging all binary payloads into a single BIN chunk and rewriting
`bufferViews` offsets accordingly. Output is byte-for-byte deterministic for a
given input file (no timestamps, no random IDs).

Usage:
    python gltf_to_glb.py INPUT.gltf [INPUT2.gltf ...] --out-dir DIR
    python gltf_to_glb.py INPUT.gltf                      # writes INPUT.glb next to input
"""

import argparse
import base64
import json
import os
import struct
import sys

GLB_MAGIC = 0x46546C67  # 'glTF'
GLB_VERSION = 2
CHUNK_JSON = 0x4E4F534A  # 'JSON'
CHUNK_BIN = 0x004E4942   # 'BIN\0'


def _decode_uri(uri, base_dir):
    """Return (bytes, mime_type) for a glTF data URI or relative file URI."""
    if uri.startswith("data:"):
        head, data = uri.split(",", 1)
        meta = head[len("data:"):]
        mime = meta.split(";", 1)[0] or "application/octet-stream"
        if ";base64" in meta:
            return base64.b64decode(data), mime
        from urllib.parse import unquote_to_bytes
        return unquote_to_bytes(data), mime
    path = os.path.join(base_dir, uri)
    with open(path, "rb") as f:
        return f.read(), None


def _pad4(data, pad_byte):
    rem = len(data) % 4
    return data + bytes([pad_byte]) * ((4 - rem) % 4)


def convert(gltf_path, glb_path):
    with open(gltf_path, "r", encoding="utf-8") as f:
        doc = json.load(f)

    base_dir = os.path.dirname(os.path.abspath(gltf_path))
    bin_blob = bytearray()
    buffer_views = list(doc.get("bufferViews", []))
    buffers = list(doc.get("buffers", []))

    # Map original (buffer_index, byteOffset) -> new buffer 0 offset.
    buffer_base = []
    for buf in buffers:
        buffer_base.append(len(bin_blob))
        payload, _mime = _decode_uri(buf["uri"], base_dir)
        bin_blob.extend(payload)
        # Align each buffer payload to 4 bytes (glTF bufferView alignment requirement).
        rem = len(bin_blob) % 4
        if rem:
            bin_blob.extend(b"\x00" * (4 - rem))

    # Rewrite bufferView offsets using original buffer indices captured before mutation.
    orig_views = list(doc.get("bufferViews", []))
    for bv, orig in zip(buffer_views, orig_views):
        bi = orig.get("buffer", 0)
        bv["buffer"] = 0
        bv["byteOffset"] = buffer_base[bi] + orig.get("byteOffset", 0)

    # Embedded/external images -> BIN chunk bufferViews.
    mime_to_format = {"image/png": 0x0A0B5070, "image/jpeg": 0x0A0B4A50}
    for img in doc.get("images", []):
        if "uri" in img and "bufferView" not in img:
            payload, mime = _decode_uri(img["uri"], base_dir)
            offset = len(bin_blob)
            bin_blob.extend(payload)
            rem = len(bin_blob) % 4
            if rem:
                bin_blob.extend(b"\x00" * (4 - rem))
            bv_index = len(buffer_views)
            buffer_views.append({
                "buffer": 0,
                "byteOffset": offset,
                "byteLength": len(payload),
            })
            img["bufferView"] = bv_index
            if mime and "mimeType" not in img:
                img["mimeType"] = mime
            del img["uri"]

    doc["bufferViews"] = buffer_views
    doc["buffers"] = [{"byteLength": len(bin_blob)}]

    json_bytes = _pad4(json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), 0x20)
    bin_bytes = _pad4(bytes(bin_blob), 0x00)

    total = 12 + 8 + len(json_bytes) + (8 + len(bin_bytes) if bin_bytes else 0)
    out = bytearray()
    out.extend(struct.pack("<III", GLB_MAGIC, GLB_VERSION, total))
    out.extend(struct.pack("<II", len(json_bytes), CHUNK_JSON))
    out.extend(json_bytes)
    if bin_bytes:
        out.extend(struct.pack("<II", len(bin_bytes), CHUNK_BIN))
        out.extend(bin_bytes)

    os.makedirs(os.path.dirname(os.path.abspath(glb_path)), exist_ok=True)
    with open(glb_path, "wb") as f:
        f.write(out)
    return len(out), len(buffers), len(doc.get("images", []))


def main():
    ap = argparse.ArgumentParser(description="Deterministically convert .gltf with embedded URI buffers to .glb")
    ap.add_argument("inputs", nargs="+", help="input .gltf path(s)")
    ap.add_argument("--out-dir", default=None, help="output directory (default: same dir as input)")
    args = ap.parse_args()
    for inp in args.inputs:
        out_dir = args.out_dir or os.path.dirname(os.path.abspath(inp))
        out_path = os.path.join(out_dir, os.path.splitext(os.path.basename(inp))[0] + ".glb")
        size, nb, ni = convert(inp, out_path)
        print(f"[GLB] {inp} -> {out_path} ({size} bytes, {nb} buffer(s), {ni} image(s))")


if __name__ == "__main__":
    main()
