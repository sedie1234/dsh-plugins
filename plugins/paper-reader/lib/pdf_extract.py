"""Extract text (per page) and embedded images from a PDF with pypdf.

Usage: python pdf_extract.py <pdf> <out_dir> [--images] [--max-images N]
Writes <out_dir>/pages.json: {"pages": [{"n": 1, "text": "..."}], "images": [{"page": 3, "file": "figures/p3-1.png", "w": 912, "h": 1344}], "info": {...}}
Prints one JSON line on stdout with counts, or {"error": "..."}.
"""
import io
import json
import os
import sys


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 3:
        print(json.dumps({"error": "usage: pdf_extract.py <pdf> <out_dir> [--images] [--max-images N]"}))
        return 2
    pdf, out = sys.argv[1], sys.argv[2]
    want_images = "--images" in sys.argv
    max_images = 40
    if "--max-images" in sys.argv:
        try:
            max_images = int(sys.argv[sys.argv.index("--max-images") + 1])
        except (ValueError, IndexError):
            pass
    try:
        import pypdf
    except ImportError:
        print(json.dumps({"error": "pypdf is not installed in this Python."}))
        return 3
    try:
        reader = pypdf.PdfReader(pdf)
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception:
                print(json.dumps({"error": "The PDF is encrypted."}))
                return 4
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"error": f"Cannot open the PDF: {e}"}))
        return 4

    pages = []
    for i, page in enumerate(reader.pages, start=1):
        text = ""
        try:
            text = page.extract_text(extraction_mode="layout") or ""
        except Exception:  # noqa: BLE001
            try:
                text = page.extract_text() or ""
            except Exception:  # noqa: BLE001
                text = ""
        # Layout mode pads lines with spaces; keep paragraphs, drop trailing blanks.
        lines = [ln.rstrip() for ln in text.splitlines()]
        pages.append({"n": i, "text": "\n".join(lines).strip("\n")})

    images = []
    if want_images:
        fig_dir = os.path.join(out, "figures")
        os.makedirs(fig_dir, exist_ok=True)
        try:
            from PIL import Image  # noqa: F401
            have_pil = True
        except ImportError:
            have_pil = False
        for i, page in enumerate(reader.pages, start=1):
            if len(images) >= max_images:
                break
            try:
                page_images = list(page.images)
            except Exception:  # noqa: BLE001
                continue
            k = 0
            for img in page_images:
                if len(images) >= max_images:
                    break
                try:
                    pil = img.image if have_pil else None
                    if pil is None:
                        continue
                    w, h = pil.size
                    # Skip icons, rules and tiny glyph images.
                    if w < 120 or h < 80 or w * h < 30000:
                        continue
                    k += 1
                    name = f"p{i}-{k}.png"
                    if pil.mode not in ("RGB", "RGBA", "L"):
                        pil = pil.convert("RGB")
                    pil.save(os.path.join(fig_dir, name), "PNG", optimize=True)
                    images.append({"page": i, "file": f"figures/{name}", "w": w, "h": h})
                except Exception:  # noqa: BLE001
                    continue

    meta = {}
    try:
        info = reader.metadata or {}
        for key in ("/Title", "/Author", "/Subject", "/Keywords"):
            if info.get(key):
                meta[key[1:].lower()] = str(info.get(key))
    except Exception:  # noqa: BLE001
        pass

    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "pages.json"), "w", encoding="utf-8") as f:
        json.dump({"pages": pages, "images": images, "info": meta}, f, ensure_ascii=False)
    chars = sum(len(p["text"]) for p in pages)
    print(json.dumps({"pages": len(pages), "chars": chars, "images": len(images), "info": meta}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
