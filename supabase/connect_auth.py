#!/usr/bin/env python3
# v21.17: turns on Supabase's sign-in for apps (its OAuth 2.1 server) so Claude can connect to Dialed In: on, with apps
# allowed to register themselves (Claude does), and the consent page at the website's /oauth/consent/. Run by the
# supabase-connect workflow. The auth settings hold secrets (email server, providers): this prints only the Site URL and
# the OAuth server's own on/off switches and path, never the rest. The consent page lives at Site URL + path: a Site URL
# still on Supabase's default (localhost:3000) is set to the website; one set to anything else stops it, changing nothing.
# It also stops if Supabase names the settings differently than expected.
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
        why = e.read().decode('utf8', 'replace')[:300] if method == 'PATCH' else ''   # (a PATCH answer only explains the settings sent, none of them secret)
        print(f'Supabase said {e.code} to {method} config/auth', why)
        if method == 'PATCH' and e.code == 400: return None
        sys.exit(1)

def shown(cfg):
    return {k: cfg.get(k) for k in sorted(cfg) if k.startswith('oauth_server') and (isinstance(cfg.get(k), (bool, int)) or k.endswith('path'))}

cfg = api('GET')
site = str(cfg.get('site_url') or '')
print('Site URL:', site or '(none)')
print('OAuth server settings now:', json.dumps(shown(cfg)))
tpl = str(cfg.get('mailer_templates_magic_link_content') or '')
print('Sign-in email shows the code:', 'yes' if '.Token' in tpl else ('default template' if not tpl else 'no'), '| has a link:', 'yes' if 'ConfirmationURL' in tpl or 'SiteURL' in tpl else ('default template' if not tpl else 'no'))
want = dict(WANT)
if site.rstrip('/') != SITE:
    # Supabase's untouched default (nothing has used it: the app signs in with a 6-digit code): set it to the website.
    # Anything else was set on purpose, so it's left alone.
    if site.rstrip('/') in ('', 'http://localhost:3000'):
        want['site_url'] = SITE
        print(f'Site URL is Supabase\'s default; setting it to {SITE} (the consent page lives at Site URL + path).')
    else:
        print(f'The consent page is at {SITE}{PATH}, but Supabase puts it at Site URL + path, and the Site URL was set to something else. Nothing changed.')
        sys.exit(2)
missing = [k for k in WANT if k not in cfg]
if missing:
    print('These settings aren\'t in Supabase\'s answer, so nothing changed:', ', '.join(missing))
    print('Settings it does have with "oauth" in the name:', ', '.join(k for k in sorted(cfg) if 'oauth' in k.lower()) or '(none)')
    sys.exit(3)
if all(cfg.get(k) == v for k, v in want.items()):
    print('Already on, nothing to change.'); sys.exit(0)
if api('PATCH', want) is None:
    want['oauth_server_authorization_path'] = PATH.rstrip('/')   # if it won't take a trailing slash (GitHub Pages adds it back)
    print('Trying the path without the trailing slash.')
    if api('PATCH', want) is None: sys.exit(1)
after = api('GET')
print('Site URL after:', after.get('site_url'))
print('OAuth server settings after:', json.dumps(shown(after)))
ok = all(str(after.get(k)).rstrip('/') == str(v).rstrip('/') if k == 'site_url' else after.get(k) == v for k, v in want.items())
print('PASS: sign-in for apps is on' if ok else 'FAIL: the settings did not take')
sys.exit(0 if ok else 1)
