#!/usr/bin/env bash
# Script tự động cập nhật Bot Ví Đôi v2.0 trên máy chủ VPS (giữ nguyên .env và data/)
set -euo pipefail

REPO_RAW="https://raw.githubusercontent.com/quocbaoaa-oss/quan-ly-chi-tieu/main/telegram-bot"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=== Cập nhật Bot Ví Đôi v2.0 tại: $SCRIPT_DIR ==="

# 1. Sao lưu bot.js và database.json cũ
TS="$(date +%Y%m%d_%H%M%S)"
if [ -f bot.js ]; then
  cp bot.js "bot.js.bak.$TS"
  echo "Đã sao lưu bot.js -> bot.js.bak.$TS"
fi
if [ -f data/database.json ]; then
  mkdir -p backups
  cp data/database.json "backups/database_$TS.json"
  echo "Đã sao lưu data/database.json -> backups/database_$TS.json"
fi

# 2. Tải phiên bản mới nhất từ GitHub
for f in bot.js package.json Dockerfile docker-compose.yml; do
  echo "Đang tải $f ..."
  curl -fsSL "$REPO_RAW/$f" -o "$f.tmp"
  mv "$f.tmp" "$f"
done

# 3. Khởi động lại bot (tự nhận diện Docker hoặc PM2)
if command -v docker >/dev/null 2>&1 && [ -f docker-compose.yml ] && docker compose ps >/dev/null 2>&1; then
  echo "Đang khởi động lại bằng Docker Compose..."
  docker compose up -d --build
  docker compose logs --tail=20
elif command -v pm2 >/dev/null 2>&1; then
  echo "Đang khởi động lại bằng PM2..."
  if pm2 describe vidoi-bot >/dev/null 2>&1; then
    pm2 restart vidoi-bot
  else
    pm2 start bot.js --name vidoi-bot
  fi
  pm2 save
else
  echo "Đã cập nhật xong file! Hãy khởi động lại bot bằng: node bot.js"
fi

echo "=== Hoàn tất cập nhật Bot Ví Đôi v2.0! ==="
