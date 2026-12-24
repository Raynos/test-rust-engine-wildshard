# What `put-up.sh` does on the machine, once everything is in /opt/people-new. The server is away for a few
# seconds, and pages come back by themselves.
set -euo pipefail
cd /opt/people-new
install -D -m 644 Caddyfile /etc/caddy/Caddyfile
install -D -m 644 caddy.env /etc/caddy/people.env
install -D -m 644 people.env /etc/people.env
install -D -m 644 people.service /etc/systemd/system/people.service
mkdir -p /etc/systemd/system/caddy.service.d
printf '[Service]\nEnvironmentFile=/etc/caddy/people.env\n' > /etc/systemd/system/caddy.service.d/people.conf
systemctl stop people 2>/dev/null || true
rsync -a --delete /opt/people-new/ /opt/people/
systemctl daemon-reload
systemctl enable people
systemctl restart people caddy
sleep 2
systemctl is-active people caddy
curl -fsS http://127.0.0.1:8200/live/stats
echo
