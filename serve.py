from __future__ import annotations

import json
import os
import re
import threading
import time
import webbrowser
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
TEMPLATES = ROOT / "templates"
PORT = int(os.environ.get("FINANCE_AGENT_PORT", "8765"))
ID_RE = re.compile(r"^s[1-5]$", re.I)


def scan_templates():
    entries = []
    if not TEMPLATES.exists():
        TEMPLATES.mkdir(parents=True)
    for folder in sorted(TEMPLATES.iterdir(), key=lambda path: path.name.lower()):
        if not folder.is_dir() or not ID_RE.fullmatch(folder.name):
            continue
        manifest_path = folder / "manifest.json"
        result_path = folder / "result.js"
        if not manifest_path.is_file() or not result_path.is_file():
            continue
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            assets = {
                name: f"/templates/{folder.name}/{name}"
                for name in ("pricing.js", "pricing.css")
                if (folder / name).is_file()
            }
            updated = max([result_path.stat().st_mtime_ns] + [(folder / name).stat().st_mtime_ns for name in assets])
            entries.append({
                "id": folder.name.lower(),
                "title": str(manifest.get("title") or folder.name.upper()),
                "description": str(manifest.get("description") or ""),
                "dependsOn": manifest.get("dependsOn") or [],
                "feedsTo": manifest.get("feedsTo") or [],
                "result": f"/templates/{folder.name}/result.js",
                "assets": assets,
                "updated": str(updated),
            })
        except (OSError, json.JSONDecodeError):
            continue
    return entries


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if urlparse(self.path).path == "/api/templates":
            payload = json.dumps({"builtAt": datetime.now().astimezone().isoformat(), "templates": scan_templates()}, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        if urlparse(self.path).path in ("/", "/debug"):
            self.path = "/index.html" if self.path == "/" else "/debug/index.html"
        super().do_GET()

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, format, *args):
        print("[%s] %s" % (time.strftime("%H:%M:%S"), format % args))


def main():
    port = PORT
    while True:
        try:
            server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            port += 1
            if port > PORT + 20:
                raise RuntimeError("8765–8785 端口均不可用；请设置 FINANCE_AGENT_PORT。")
    url = f"http://127.0.0.1:{port}/"
    print(f"金融案例分析工作台已启动：{url}")
    print("模板目录：", TEMPLATES)
    print("按 Ctrl+C 关闭服务。")
    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n工作台已关闭。")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
