#!/usr/bin/env bash
set -e

REPO_RAW="https://raw.githubusercontent.com/quocbaoaa-oss/quan-ly-chi-tieu/main/telegram-bot"
echo "=== Cap nhat Bot Vi Doi v2.0 tai: $(pwd) ==="

TS="$(date +%Y%m%d_%H%M%S)"
if [ -f bot.js ]; then
  cp bot.js "bot.js.bak.$TS"
  echo "Da sao luu bot.js -> bot.js.bak.$TS"
fi
if [ -f data/database.json ]; then
  mkdir -p backups
  cp data/database.json "backups/database_$TS.json"
  echo "Da sao luu data/database.json -> backups/database_$TS.json"
fi

for f in bot.js package.json Dockerfile docker-compose.yml; do
  echo "Dang tai $f ..."
  curl -fsSL "$REPO_RAW/$f" -o "$f.tmp"
  mv "$f.tmp" "$f"
done

if command -v docker >/dev/null 2>&1 && [ -f docker-compose.yml ] && docker compose ps >/dev/null 2>&1; then
  echo "Dang khoi dong lai bang Docker Compose..."
  docker compose up -d --build
  docker compose logs --tail=20
elif command -v pm2 >/dev/null 2>&1; then
  echo "Dang khoi dong lai bang PM2..."
  if pm2 describe vidoi-bot >/dev/null 2>&1; then
    pm2 restart vidoi-bot
  else
    pm2 start bot.js --name vidoi-bot
  fi
  pm2 save
else
  echo "Da cap nhat xong! Chay lai bot bang: node bot.js"
fi

echo "=== Hoan tat cap nhat Bot Vi Doi v2.0! ==="
