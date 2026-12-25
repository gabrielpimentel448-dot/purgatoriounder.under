#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

# ==============================================================================
# PURGATÓRIO UNDER — DEPLOY COMPLETO VIA TERMUX (ANDROID)
# Repositório: https://github.com/gabrielpimentel448-dot/purgatoriounder.under
# Domínio VPS: https://www.purgatoriounder.under
# ==============================================================================

REPO_URL="https://github.com/gabrielpimentel448-dot/purgatoriounder.under.git"
WORK_DIR="$HOME/purgatoriounder.under"

echo "[1/4] Instalando pacotes essenciais no Termux..."
pkg update -y && pkg upgrade -y
pkg install -y git openssh unzip curl

echo "[2/4] Configurando Git..."
git config --global user.name "Purgatorio Under"
git config --global user.email "purgatoriounder@gmail.com"
git config --global init.defaultBranch main

echo "[3/4] Preparando e enviando codigo para o GitHub..."
mkdir -p "$WORK_DIR"
cd "$WORK_DIR"

if [ ! -d ".git" ]; then
  git init
  git remote add origin "$REPO_URL"
fi

git add -A
git commit -m "Deploy completo PURGATÓRIO UNDER v2.0 (VPS + Drive Stream + ADM OTP)" || true
git branch -M main
echo ">> Se pedir senha no GitHub, use seu Personal Access Token (PAT) em vez da senha da conta."
git push -u origin main

echo "[4/4] Deploy automatico na VPS via SSH (opcional):"
read -p "Digite o IP da sua VPS (ou pressione ENTER para pular): " VPS_IP
if [ -n "$VPS_IP" ]; then
  read -p "Usuario SSH da VPS (padrao: root): " VPS_USER
  VPS_USER=${VPS_USER:-root}
  ssh "${VPS_USER}@${VPS_IP}" "curl -fsSL https://raw.githubusercontent.com/gabrielpimentel448-dot/purgatoriounder.under/main/scripts/vps-install.sh | bash"
fi

echo "=== CONCLUIDO! https://www.purgatoriounder.under ==="
