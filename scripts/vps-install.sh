#!/usr/bin/env bash
set -euo pipefail

DOMAIN="www.purgatoriounder.under"
ROOT_DOMAIN="purgatoriounder.under"
EMAIL="purgatoriounder@gmail.com"
REPO_URL="https://github.com/gabrielpimentel448-dot/purgatoriounder.under.git"
APP_DIR="/opt/purgatoriounder"

echo "=== [1/5] Atualizando VPS e instalando Docker, UFW, Fail2Ban e Certbot ==="
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg git ufw fail2ban certbot

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "=== [2/5] Configurando Firewall UFW (SSH, HTTP, HTTPS) ==="
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo systemctl enable --now fail2ban

echo "=== [3/5] Clonando ou atualizando repositorio ==="
if [ -d "$APP_DIR/.git" ]; then
  cd "$APP_DIR" && git pull origin main
else
  sudo mkdir -p "$APP_DIR" && sudo chown -R "$USER:$USER" "$APP_DIR"
  git clone "$REPO_URL" "$APP_DIR"
  cd "$APP_DIR"
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "ATENCAO: Edite $APP_DIR/.env com sua Senha de App do Gmail (SMTP) e credenciais do Google Drive!"
fi

echo "=== [4/5] Gerando Certificado SSL HTTPS para $DOMAIN ==="
sudo mkdir -p /var/www/certbot
sudo certbot certonly --standalone -d "$DOMAIN" -d "$ROOT_DOMAIN" --email "$EMAIL" --agree-tos --non-interactive || true

echo "=== [5/5] Subindo Containers Docker (PostgreSQL + Node.js + Nginx) ==="
docker compose up -d --build

echo "=== Configurando Backup Diario Automatico (03:00) ==="
chmod +x scripts/backup.sh
(crontab -l 2>/dev/null | grep -v "purgatoriounder/scripts/backup.sh"; echo "0 3 * * * $APP_DIR/scripts/backup.sh") | crontab -

echo "PRONTO! Site ativo em https://www.purgatoriounder.under"
