# Deploying ZOMB to theblackgoatsociety.com

The game is static and lives under the Black Goat landing site at
`https://theblackgoatsociety.com/zomb/`; the shared leaderboard is `server.js`
run by systemd as `www-data` on `127.0.0.1:8010`, proxied by nginx at `/zomb/api/`.
Scores persist in `/var/lib/zomb/scores.json`.

Box: Hetzner `root@89.167.67.129` (same box as BGID).

## First install
```bash
apt install -y nodejs git                              # Ubuntu 26.04 -> Node 22
mkdir -p /var/lib/zomb && chown www-data:www-data /var/lib/zomb
cd /var/www/blackgoat
sudo -u www-data git clone https://github.com/gideon-s/zomb.git zomb   # tree owned by www-data
cp zomb/deploy/zomb-api.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now zomb-api
# nginx: paste deploy/nginx-zomb.conf into the server block in /etc/nginx/sites-enabled/bgid
nginx -t && systemctl reload nginx
# landing page entry ([ ZOMB ] under [ BGID ]) lives in the BGID repo: deploy/blackgoat/index.html
#   scp it to /var/www/blackgoat/index.html (owner www-data)
curl -s https://theblackgoatsociety.com/zomb/api/scores
```

## Updating (same shape as BGID)
The box is a git clone of `origin/main`, owned by `www-data`. Run git as that user
(running as root trips git's "dubious ownership" guard):
```bash
cd /var/www/blackgoat/zomb
sudo -u www-data git pull --ff-only
systemctl restart zomb-api          # only needed if server.js changed; static files are live at once
```
Scores live outside the tree in `/var/lib/zomb/scores.json`, so pulls never touch them.
