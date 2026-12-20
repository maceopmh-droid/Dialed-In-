#!/usr/bin/env python3
# v21.17: checks from outside what Claude will meet when it connects: the connector's sign-in challenge, where to sign
# in, the sign-in server's description, and that the sign-in server sends people to the website's consent page. That
# last one needs an app registered, as Claude registers itself, so a check app called "Dialed In setup check" is
# registered (its only return address is the website itself) and asked to sign in: the answer must point to
# <website>/oauth/consent/. Prints only status codes, yes/no and that address without its query (public logs).
import hashlib, base64, json, os, secrets, sys, urllib.request, urllib.error, urllib.parse

REF = os.environ['PROJECT_REF']
A = f'https://{REF}.supabase.co'; F = f'{A}/functions/v1/mcp'; SITE = 'https://maceopmh-droid.github.io/Dialed-In-'
fails = 0
def check(ok, msg):
    global fails
    print(('PASS ' if ok else 'FAIL ') + msg); fails += 0 if ok else 1

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None
opener = urllib.request.build_opener(NoRedirect)
def req(url, method='GET', body=None, headers=None):
    r = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None, headers={'Content-Type': 'application/json', 'User-Agent': 'dialed-in-connect', **(headers or {})})
    try:
        with opener.open(r, timeout=30) as res: return res.status, dict(res.headers), res.read().decode('utf8', 'replace')
    except urllib.error.HTTPError as e: return e.code, dict(e.headers), e.read().decode('utf8', 'replace')

st, h, _ = req(F, 'POST', {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {}})
www = next((v for k, v in h.items() if k.lower() == 'www-authenticate'), '')
check(st == 401 and f'resource_metadata="{F}/.well-known/oauth-protected-resource"' in www, f'no sign-in: {st}, pointing to where to sign in')
st, _, b = req(F + '/.well-known/oauth-protected-resource')
m = json.loads(b) if st == 200 else {}
check(m.get('resource') == F and m.get('authorization_servers') == [f'{A}/auth/v1'], f'where to sign in: {st}, the connector and its sign-in server')
st, _, b = req(f'{A}/.well-known/oauth-authorization-server/auth/v1')
d = json.loads(b) if st == 200 else {}
print(f'sign-in server description: {st}')
for k in ('authorization_endpoint', 'token_endpoint', 'registration_endpoint'): check(bool(d.get(k)), f'it lists {k}')
check('S256' in (d.get('code_challenge_methods_supported') or []), 'PKCE (S256)')

if d.get('registration_endpoint') and d.get('authorization_endpoint'):
    back = SITE + '/'
    st, _, b = req(d['registration_endpoint'], 'POST', {'client_name': 'Dialed In setup check', 'redirect_uris': [back], 'token_endpoint_auth_method': 'none',
                                                        'grant_types': ['authorization_code', 'refresh_token'], 'response_types': ['code']})
    c = json.loads(b) if st in (200, 201) else {}
    check(bool(c.get('client_id')), f'an app can register itself, like Claude does: {st}')
    if c.get('client_id'):
        v = secrets.token_urlsafe(48); ch = base64.urlsafe_b64encode(hashlib.sha256(v.encode()).digest()).decode().rstrip('=')
        q = urllib.parse.urlencode({'response_type': 'code', 'client_id': c['client_id'], 'redirect_uri': back, 'code_challenge': ch, 'code_challenge_method': 'S256', 'state': 'check', 'scope': 'openid email'})
        st, h, _ = req(d['authorization_endpoint'] + '?' + q)
        loc = next((v for k, v in h.items() if k.lower() == 'location'), '')
        u = urllib.parse.urlsplit(loc); where = f'{u.scheme}://{u.netloc}{u.path}' if loc else '(none)'
        has_id = 'authorization_id' in urllib.parse.parse_qs(u.query)
        check(st in (302, 303) and where in (SITE + '/oauth/consent/', SITE + '/oauth/consent') and has_id, f'asking to sign in sends people to the consent page: {st} {where}')
        st, _, _ = req(SITE + '/oauth/consent/')
        print(f'the consent page on the website: {st} (200 once it is on main)')
print(f'{fails} failed')
sys.exit(1 if fails else 0)
