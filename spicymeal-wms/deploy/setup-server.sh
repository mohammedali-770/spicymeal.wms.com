#!/usr/bin/env bash
# SpicyMeal ERP — one-time setup of an online server (Ubuntu 22.04 or 24.04).
# Run on the server as root (full steps in GO-LIVE.md):
#   sudo bash /opt/spicymeal/spicymeal-wms/deploy/setup-server.sh wms.spicymeal.com.sa
# Safe to run again, e.g. to repair the setup.
set -euo pipefail

DOMAIN="${1:-}"
REPO="${REPO:-AhmedAldawood2025/spicymeal.wms.com}"
BRANCH="${BRANCH:-development}"
APP_USER=spicymeal
APP_DIR=/opt/spicymeal
DATA_DIR=/var/lib/spicymeal
PORT=3000

if [ -z "$DOMAIN" ]; then echo "Give the web address, e.g.:  sudo bash $0 wms.spicymeal.com.sa"; exit 1; fi
if [ "$(id -u)" != 0 ]; then echo "Run as root:  sudo bash $0 $DOMAIN"; exit 1; fi
. /etc/os-release
if [ "${ID:-}" != ubuntu ]; then echo "Warning: written for Ubuntu; continuing anyway."; fi
export DEBIAN_FRONTEND=noninteractive

echo "== 1/7 System packages"
apt-get update -y
apt-get install -y curl git openssh-client ufw ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

echo "== 2/7 Node.js 22"
if ! command -v node >/dev/null || ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v
NODE_BIN=$(command -v node)

echo "== 3/7 Caddy (web front door with automatic HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "== 4/7 App user and code"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "/home/$APP_USER" --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$DATA_DIR"
chown "$APP_USER:$APP_USER" "$DATA_DIR"
chmod 700 "$DATA_DIR"
# The code belongs to root (the app can read it but not change it). The repository is private:
# the server reads it with its own read-only deploy key (see GO-LIVE.md).
KEY=/root/.ssh/spicymeal_deploy
SSH_CMD="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
if [ ! -d "$APP_DIR/.git" ]; then
  if [ ! -f "$KEY" ]; then mkdir -p -m 700 /root/.ssh; ssh-keygen -q -t ed25519 -N '' -C spicymeal-server -f "$KEY"; fi
  if ! GIT_SSH_COMMAND="$SSH_CMD" git ls-remote "git@github.com:$REPO.git" >/dev/null 2>&1; then
    echo
    echo "This server needs read access to the private GitHub repository, once:"
    echo "  1. On GitHub open the repository > Settings > Deploy keys > Add deploy key"
    echo "  2. Title: SpicyMeal server. Paste the key below. Leave 'Allow write access' OFF."
    echo
    cat "$KEY.pub"
    echo
    echo "  3. Run this setup again."
    exit 2
  fi
  GIT_SSH_COMMAND="$SSH_CMD" git clone --branch "$BRANCH" "git@github.com:$REPO.git" "$APP_DIR"
fi
git -C "$APP_DIR" config core.sshCommand "$SSH_CMD"
chown -R root:root "$APP_DIR"
chmod -R u+rwX,go+rX,go-w "$APP_DIR"

echo "== 5/7 Background service (starts on boot, restarts if it stops)"
cat > /etc/systemd/system/spicymeal.service <<EOF
[Unit]
Description=SpicyMeal ERP
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR/spicymeal-wms
Environment=PORT=$PORT HOST=127.0.0.1 DB_FILE=$DATA_DIR/wms.db BACKUP_DIR=$DATA_DIR/backups COOKIE_SECURE=1 TRUST_PROXY=1
# secrets (LazyWait key, customer-number keys) live here, readable by root only; the file is optional
EnvironmentFile=-/etc/spicymeal/secrets.env
ExecStart=$NODE_BIN --disable-warning=ExperimentalWarning src/server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA_DIR

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable spicymeal >/dev/null
systemctl restart spicymeal

echo "== 6/7 HTTPS address: https://$DOMAIN"
[ -f /etc/caddy/Caddyfile ] && [ ! -f /etc/caddy/Caddyfile.original ] && cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.original
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:$PORT
}
EOF
systemctl enable caddy >/dev/null
systemctl reload caddy || systemctl restart caddy

echo "== 7/7 Firewall: only SSH, HTTP and HTTPS are open"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

# Wait for the first start (it writes the temporary passwords).
for _ in $(seq 1 20); do [ -f "$DATA_DIR/wms.db" ] && break; sleep 1; done
sleep 2
echo
if systemctl is-active --quiet spicymeal; then echo "SpicyMeal ERP is running."; else echo "The service did not start. Details:  journalctl -u spicymeal -n 50"; exit 1; fi

MY_IP=$(curl -fsS -4 https://api.ipify.org 2>/dev/null || true)
DNS_IP=$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}' || true)
if [ -n "$MY_IP" ] && [ "$DNS_IP" = "$MY_IP" ]; then
  echo "Address OK: $DOMAIN points to this server. Open https://$DOMAIN"
else
  echo "Waiting for the address: ask whoever manages spicymeal.com.sa to add this record:"
  echo "    Type A    Name: ${DOMAIN%%.spicymeal.com.sa}    Value: ${MY_IP:-<the IP address of this server>}"
  echo "  (now it points to: ${DNS_IP:-nothing}). HTTPS switches on by itself once it does."
fi
echo
if [ -f "$DATA_DIR/new-passwords.txt" ]; then
  echo "Temporary passwords (also in $DATA_DIR/new-passwords.txt):"
  cat "$DATA_DIR/new-passwords.txt"
fi
echo "Backups: $DATA_DIR/backups (one per day, newest 30 kept)."
