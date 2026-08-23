# Deploying ZOMB to theblackgoatsociety.com

The game is static and lives under the Black Goat landing site at
`https://theblackgoatsociety.com/zomb/`; the shared leaderboard is `server.js`
run by systemd as `www-data` on `127.0.0.1:8010`, proxied by nginx at `/zomb/api/`.
Scores persist in `/var/lib/zomb/scores.json`.

Box: Hetzner `root@89.167.67.129` (same box as BGID).

## First install
```bash
apt install -y nodejs                                   # Ubuntu 26.04 -> Node 22
mkdir -p /var/www/blackgoat/zomb /var/lib/zomb
chown www-data:www-data /var/lib/zomb
# from your machine (tar over ssh; rsync works too if you have it):
tar czf - index.html style.css src server.js package.json README.md deploy \
  | ssh root@89.167.67.129 'tar xzf - -C /var/www/blackgoat/zomb && chown -R www-data:www-data /var/www/blackgoat/zomb'
cp /var/www/blackgoat/zomb/deploy/zomb-api.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now zomb-api
# nginx: paste deploy/nginx-zomb.conf into the server block in /etc/nginx/sites-enabled/bgid
nginx -t && systemctl reload nginx
# landing page entry ([ ZOMB ] under [ BGID ]) lives in the BGID repo: deploy/blackgoat/index.html
#   scp it to /var/www/blackgoat/index.html (owner www-data)
curl -s https://theblackgoatsociety.com/zomb/api/scores
```

## Updating
```bash
tar czf - index.html style.css src server.js package.json README.md deploy \
  | ssh root@89.167.67.129 'tar xzf - -C /var/www/blackgoat/zomb && chown -R www-data:www-data /var/www/blackgoat/zomb && systemctl restart zomb-api'
```
Static changes are live immediately; only `server.js` changes need the restart.
