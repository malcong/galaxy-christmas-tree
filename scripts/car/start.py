#!/usr/bin/env python3
"""只为本机和私有网络提供打包的静态网页。可选的手势通道只接受本机浏览器写入。"""
import ipaddress
import json
import re
import secrets
import socket
import subprocess
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

SITE = Path(__file__).resolve().parent / 'site'
LOCAL = '127.0.0.1'
CODE = str(100000 + secrets.randbelow(900000))
NETWORKS = [ipaddress.ip_network(cidr) for cidr in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')]
CHANNEL = threading.Condition()
LATEST = b''
SERIAL = 0


def private(address):
    return any(ipaddress.ip_address(address) in net for net in NETWORKS)


def addresses():
    # 从操作系统读取网卡地址，无需连接外部站点。
    result = set()
    try:
        result.update(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    if sys.platform == 'win32':
        commands = [['ipconfig']]
    else:
        commands = [['ip', '-o', '-4', 'address', 'show'], ['ifconfig']]
    for command in commands:
        try:
            output = subprocess.check_output(command, stderr=subprocess.DEVNULL, timeout=3).decode(errors='ignore')
            for line in output.splitlines():
                if 'inet ' in line or 'IPv4' in line:
                    match = re.search(r'\b(?:\d{1,3}\.){3}\d{1,3}\b', line)
                    if match:
                        result.add(match.group())
        except (OSError, subprocess.SubprocessError):
            pass
    return sorted(a for a in result if private(a))


class CarServer(ThreadingHTTPServer):
    def verify_request(self, request, client_address):
        return client_address[0] == LOCAL or private(client_address[0])


class Handler(SimpleHTTPRequestHandler):
    extensions_map = dict(SimpleHTTPRequestHandler.extensions_map, **{
        '.js': 'text/javascript', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
        '.css': 'text/css', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml',
    })

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def log_message(self, *args):
        pass  # 不记录连接码和手势

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()

    def is_controller(self):
        return self.client_address[0] == LOCAL and self.headers.get('Host') == self.server.controller

    def do_GET(self):
        route = urlsplit(self.path).path
        if route == '/pair':
            if not self.is_controller():
                return self.send_error(403)
            body = json.dumps({'addresses': self.server.addresses, 'code': CODE}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(body)
        elif route.startswith('/events/'):
            if route != '/events/' + CODE or self.headers.get('Sec-Fetch-Site', 'same-origin') != 'same-origin':
                return self.send_error(403)
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            seen = SERIAL
            try:
                self.wfile.write(b': ready\n\n')
                while True:
                    with CHANNEL:
                        changed = CHANNEL.wait_for(lambda: SERIAL != seen, timeout=3)
                        seen, sample = SERIAL, LATEST
                    self.wfile.write(b'data: ' + sample + b'\n\n' if changed else b': keepalive\n\n')
                    self.wfile.flush()
            except (ConnectionError, OSError):
                pass
        else:
            super().do_GET()

    def do_POST(self):
        global SERIAL, LATEST
        if (not self.is_controller() or self.path != '/sample' or
                self.headers.get('Origin') != 'http://' + self.server.controller or
                self.headers.get('Content-Type') != 'application/json'):
            return self.send_error(403)
        try:
            length = int(self.headers['Content-Length'])
            if not 0 < length <= 1024:
                raise ValueError()
            sample = json.loads(self.rfile.read(length))
            if not isinstance(sample, dict):
                raise ValueError()
            payload = json.dumps(sample, allow_nan=False, separators=(',', ':')).encode()
        except (ValueError, TypeError):
            return self.send_error(400)
        with CHANNEL:
            SERIAL += 1
            LATEST = payload
            CHANNEL.notify_all()
        self.send_response(204)
        self.end_headers()


if __name__ == '__main__':
    if not (SITE / 'index.html').is_file():
        sys.exit('请先完整解压车机包，并保留同目录的 site 文件夹。')
    local_only = '--local' in sys.argv
    host = LOCAL if local_only else '0.0.0.0'
    try:
        server = CarServer((host, 8765), Handler)
    except OSError:
        server = CarServer((host, 0), Handler)
    port = server.server_port
    server.controller = f'{LOCAL}:{port}'
    server.addresses = [] if local_only else [f'http://{ip}:{port}' for ip in addresses()]
    url = 'http://' + server.controller
    print('星河圣诞树 · 本机预览', url, flush=True)
    for address in server.addresses:
        print('车机地址', address, flush=True)
    print('电脑手势控制', url + '/?control', '   配对码', CODE, flush=True)
    print('请在驻车时使用。保持此窗口开启，按 Ctrl+C 结束。', flush=True)
    if '--no-browser' not in sys.argv:
        threading.Timer(0.6, webbrowser.open, [url + '/?control']).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
