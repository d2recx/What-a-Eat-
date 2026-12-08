#!/usr/bin/env python3
"""Резервный локальный сервер для «Что поесть?» без зависимостей.

Нужен на случай, если на компьютере нет Node.js. Поведение такое же:
порт 8080, прослушивание всех интерфейсов, печать адресов для ПК и
телефона, автоматическое открытие браузера на ПК.

Запуск:
    python scripts/serve.py
    python scripts/serve.py --port 8080 --no-open
"""

from __future__ import annotations

import argparse
import errno
import socket
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PORT = 8080
HOST = "0.0.0.0"

# На некоторых системах Python не знает эти расширения, и браузер
# получает application/octet-stream вместо нужного типа.
MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
}


class AppRequestHandler(SimpleHTTPRequestHandler):
    """Отдаёт файлы проекта с корректными заголовками и без агрессивного кэша."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        **MIME_TYPES,
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")

        path = self.path.split("?", 1)[0]
        if path.endswith("/sw.js"):
            self.send_header("Service-Worker-Allowed", "/")

        super().end_headers()

    def log_message(self, fmt, *args):
        # Не засоряем консоль каждой картинкой. Ошибки всё равно видны
        # в браузере и в выводе исключений сервера.
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)


def local_ipv4_addresses() -> list[str]:
    """Возвращает локальные IPv4-адреса, начиная с основного маршрута."""

    addresses: list[str] = []

    def add(address: str) -> None:
        if (
            address
            and address not in addresses
            and not address.startswith("127.")
            and not address.startswith("169.254.")
        ):
            addresses.append(address)

    # UDP-connect ничего не отправляет, но позволяет узнать адрес
    # сетевого интерфейса, через который компьютер выходит в сеть.
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("8.8.8.8", 80))
            add(probe.getsockname()[0])
    except OSError:
        pass

    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            add(info[4][0])
    except OSError:
        pass

    return addresses


def is_private_lan(address: str) -> bool:
    if address.startswith("192.168.") or address.startswith("10."):
        return True

    parts = address.split(".")
    if len(parts) == 4 and parts[0] == "172":
        try:
            second = int(parts[1])
        except ValueError:
            return False
        return 16 <= second <= 31

    return False


def print_banner(port: int) -> None:
    addresses = local_ipv4_addresses()
    addresses.sort(key=lambda address: not is_private_lan(address))

    print()
    print("  🍳  Что поесть? — локальный сервер запущен")
    print("  ─────────────────────────────────────────────")
    print(f"  ПК:      http://localhost:{port}")
    print()

    if addresses:
        for index, address in enumerate(addresses):
            suffix = " ← откройте на телефоне" if index == 0 else ""
            print(f"  Телефон: http://{address}:{port}{suffix}")
    else:
        print("  Телефон: не удалось определить локальный IP.")
        print("           Проверьте подключение к Wi-Fi/сети.")

    print()
    print("  Оба устройства должны быть в одной Wi-Fi-сети.")
    print("  Windows может спросить доступ к сети — разрешите Python.")
    print()
    print("  На ПК localhost = полноценный PWA и офлайн-режим.")
    print("  На телефоне по http://<IP> браузер не даст установить PWA:")
    print("  добавьте ярлык вручную или используйте HTTPS-туннель.")
    print("  Подробности — кнопка «Как открыть на телефоне» в приложении.")
    print()
    print("  Остановить сервер: Ctrl+C")
    print()


def main() -> int:
    # Чтобы кириллица и эмодзи не ломали запуск в старой консоли Windows.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, OSError):
            pass

    parser = argparse.ArgumentParser(
        description="Локальный сервер «Что поесть?» (порт 8080).",
    )
    parser.add_argument(
        "--port",
        "-p",
        type=int,
        default=DEFAULT_PORT,
        help=f"порт (по умолчанию {DEFAULT_PORT})",
    )
    parser.add_argument(
        "--no-open",
        action="store_true",
        help="не открывать браузер автоматически",
    )
    args = parser.parse_args()

    if not 0 < args.port < 65536:
        parser.error("Порт должен быть числом от 1 до 65535.")

    try:
        server = ThreadingHTTPServer((HOST, args.port), AppRequestHandler)
    except OSError as error:
        if error.errno in (errno.EADDRINUSE, 10048):
            print()
            print(f"Порт {args.port} уже занят. Закройте другой сервер или запустите:")
            print(f"  python scripts/serve.py --port {args.port + 1}")
        else:
            print(f"Не удалось запустить сервер: {error}")
        return 1

    print_banner(args.port)

    if not args.no_open:
        url = f"http://localhost:{args.port}"
        timer = threading.Timer(0.4, lambda: webbrowser.open(url))
        timer.daemon = True
        timer.start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nСервер остановлен. До встречи!")
    finally:
        server.server_close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
