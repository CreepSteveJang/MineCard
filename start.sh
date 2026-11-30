command -v node || true; command -v python3; tail -5 js/app.js; grep -n "CHUNK_4" js/app.js || true
python3 -m py_compile tools/build_cards.py && echo PY_OK
python3 tools/build_cards.py

python3 - <<'EOF'
import json
s=open('data/cards.js').read()
data=json.loads(s[s.index('{'):s.rindex('}')+1])
for c in data['cards']:
    if 'banner_pattern' in c['id']:
        print(c['id'], '|', c['name'])
print('total', data['total'])
EOF
python3 -m http.server 8765 --bind 127.0.0.1