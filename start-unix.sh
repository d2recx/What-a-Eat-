#!/usr/bin/env sh
# Запуск «Что поесть?» на macOS/Linux: Node.js, если есть, иначе Python 3.
set -u

cd "$(dirname "$0")"

if command -v node >/dev/null 2>&1; then
  exec node scripts/serve.mjs "$@"
fi

if command -v python3 >/dev/null 2>&1; then
  exec python3 scripts/serve.py "$@"
fi

if command -v python >/dev/null 2>&1; then
  exec python scripts/serve.py "$@"
fi

echo ""
echo "Не найден ни Node.js, ни Python 3."
echo "Установите Node.js: https://nodejs.org или Python: https://python.org"
echo ""
exit 1
