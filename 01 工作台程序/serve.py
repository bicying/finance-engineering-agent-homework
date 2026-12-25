from __future__ import annotations

import json
import os
import re
import threading
import time
import webbrowser
from datetime import datetime
from uuid import uuid4
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlparse

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "02 S1-S5模块"
WORKBENCH = ROOT / "12-25终版.html"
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
                name: f"/{quote(TEMPLATES.name)}/{folder.name}/{name}"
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
                "result": f"/{quote(TEMPLATES.name)}/{folder.name}/result.js",
                "assets": assets,
                "updated": str(updated),
            })
        except (OSError, json.JSONDecodeError):
            continue
    return entries


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        if self.path != "/api/s1-version":
            return self.send_error(404)
        if self.headers.get("Origin") != f"http://127.0.0.1:{self.server.server_port}" or self.headers.get_content_type() != "application/json":
            return self.send_error(403)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 16 * 1024 * 1024:
                return self.send_error(413)
            snapshot = json.loads(self.rfile.read(length))
            if not isinstance(snapshot, dict) or not isinstance(snapshot.get("parameters"), dict):
                return self.send_error(400)
            payload = json.dumps(snapshot, ensure_ascii=False, allow_nan=False).replace("<", r"\u003c")
        except ValueError:
            return self.send_error(400)
        try:
            source = WORKBENCH.read_text(encoding="utf-8")
            marker = "<!--S1_VERSION-->"
            if marker not in source:
                return self.send_error(500)
            data = f'<base href="../"><script id="version-data" type="application/json">{payload}</script>'
            folder = ROOT / "S1参数-历史版本"
            folder.mkdir(exist_ok=True)
            name = f"S1-{datetime.now():%Y%m%d-%H%M%S-%f}-{uuid4().hex[:8]}.html"
            with (folder / name).open("x", encoding="utf-8") as stream:
                stream.write(source.replace(marker, data, 1))
        except OSError:
            return self.send_error(500)
        result = json.dumps({"name": name}).encode()
        self.send_response(201)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(result)))
        self.end_headers()
        self.wfile.write(result)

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
        path = unquote(urlparse(self.path).path)
        if path in ("/", "/index.html", "/网页.html", "/12-24终版.html"):
            self.path = "/" + quote(WORKBENCH.name)
        elif path in ("/debug", "/debug/", "/debug/index.html"):
            self.send_response(302)
            self.send_header("Location", quote("/05 开发与教学资料/模板调试器/index.html"))
            self.end_headers()
            return
        elif path == "/debug/debug.js":
            self.path = quote("/05 开发与教学资料/模板调试器/debug.js")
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
