#!/usr/bin/env python3
# v21.17: turns on Supabase's sign-in for apps (its OAuth 2.1 server) so Claude can connect to Dialed In: on, with apps
# allowed to register themselves (Claude does), and the consent page at the website's /oauth/consent/. Run by the
# supabase-connect workflow. The auth settings hold secrets (email server, providers): this prints only the Site URL and
# the OAuth server's own on/off switches and path, never the rest. Changes nothing if the Site URL isn't the website
# (the consent page lives at Site URL + path) or if Supabase names the settings differently than expected.
import json, os, sys, urllib.request, urllib.error

REF = os.environ['PROJECT_REF']; TOKEN = os.environ['SUPABASE_ACCESS_TOKEN']
SITE = 'https://maceopmh-droid.github.io/Dialed-In-'
PATH = '/oauth/consent/'
WANT = {'oauth_server_enabled': True, 'oauth_server_allow_dynamic_registration': True, 'oauth_server_authorization_path': PATH}

def api(method, body=None):
    req = urllib.request.Request(f'https://api.supabase.com/v1/projects/{REF}/config/auth', method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'User-Agent': 'dialed-in-connect'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r: return json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        print(f'Supabase said {e.code} to {method} config/auth'); sys.exit(1)

def shown(cfg):
    return {k: cfg.get(k) for k in sorted(cfg) if k.startswith('oauth_server') and (isinstance(cfg.get(k), (bool, int)) or k.endswith('path'))}

cfg = api('GET')
site = str(cfg.get('site_url') or '')
print('Site URL:', site or '(none)')
print('OAuth server settings now:', json.dumps(shown(cfg)))
if site.rstrip('/') != SITE:
    print(f'The consent page is at {SITE}{PATH}, but Supabase puts it at Site URL + path, and the Site URL is something else. Nothing changed.')
    sys.exit(2)
missing = [k for k in WANT if k not in cfg]
if missing:
    print('These settings aren\'t in Supabase\'s answer, so nothing changed:', ', '.join(missing))
    print('Settings it does have with "oauth" in the name:', ', '.join(k for k in sorted(cfg) if 'oauth' in k.lower()) or '(none)')
    sys.exit(3)
if all(cfg.get(k) == v for k, v in WANT.items()):
    print('Already on, nothing to change.'); sys.exit(0)
api('PATCH', WANT)
after = api('GET')
print('OAuth server settings after:', json.dumps(shown(after)))
ok = all(after.get(k) == v for k, v in WANT.items())
print('PASS: sign-in for apps is on' if ok else 'FAIL: the settings did not take')
sys.exit(0 if ok else 1)
