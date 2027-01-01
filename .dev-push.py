import json, sys, time
from playwright.sync_api import sync_playwright
APP = 'https://filament.elijahjohnsonaus.workers.dev/'
t0 = time.time()
def say(*a): print(f'[{time.time()-t0:6.1f}]', *a, flush=True)
NOTES = "navigator.serviceWorker.ready.then(r => r.getNotifications()).then(l => l.map(n => ({ title: n.title, body: n.body, tag: n.tag, to: n.data })))"
with sync_playwright() as p:
    c = p.chromium.launch_persistent_context('/tmp/profile', channel='chrome', headless=False, viewport={'width': 390, 'height': 844}, locale='en-AU', timezone_id='Australia/Sydney',
        ignore_default_args=['--disable-background-networking', '--disable-sync', '--disable-component-update', '--disable-default-apps'])
    c.grant_permissions(['notifications'], origin=APP.rstrip('/'))
    pg = c.pages[0] if c.pages else c.new_page()
    pg.on('pageerror', lambda e: say('PAGEERROR', e))
    pg.on('response', lambda r: say('server:', r.request.method, r.url.split('/')[-1], r.status) if '/alerts' in r.url else None)
    pg.goto(APP); pg.wait_for_selector('.row'); say('app open,', pg.inner_text('#count'), '|', pg.inner_text('#status'))
    pg.click('#mats button:has-text("PETG")'); pg.click('#dots button[aria-label="Black"]'); pg.click('#size button:has-text("Single")')
    pg.click('#bell'); say('dialog:', pg.inner_text('.al-new').replace('\n', ' | '))
    pg.click('.al-new .go')
    for _ in range(60):
        pg.wait_for_timeout(500)
        t = pg.inner_text('#alertsbody')
        if 'The alert is on' in t or "didn't work" in t or 'blocked' in t: break
    say('after the tap:', t.replace('\n', ' | '))
    say('push address at', pg.evaluate("navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).then(s => s && new URL(s.endpoint).host)"))
    def wait(what, secs):
        end = time.time() + secs
        while time.time() < end:
            got = [n for n in pg.evaluate(NOTES) if what(n)]
            if got: return got
            time.sleep(2)
        return []
    got = wait(lambda n: n['title'] == 'Alerts are on', 60); say('NOTIFICATION', json.dumps(got, ensure_ascii=False))
    if not got: say('FAILED: no hello'); sys.exit(1)
    pg.click('.al-list .link'); got = wait(lambda n: n['title'] == 'This is a test', 60); say('NOTIFICATION', json.dumps(got, ensure_ascii=False))
    # Two more that have to go off at the next check: a price it already beat, and deals since Christmas
    pg.evaluate("keep([...AL.list, { id: 'e2e1', name: 'PETG, Black', f: { m: ['PETG'], col: 'K', rolls: 1 }, at: 500, seen: 400, made: new Date().toISOString() }, { id: 'deals', name: 'New deals on OzBargain', made: '2026-12-15T00:00:00.000Z' }])")
    say('saved:', pg.evaluate("AL.list.map(a => a.id + ' ' + a.name + ' ' + a.at).join('; ')"))
    say('WAITING for the alerts job')
    got = wait(lambda n: n['tag'] == 'e2e1', 900); say('NOTIFICATION', json.dumps(got, ensure_ascii=False))
    got2 = wait(lambda n: n['tag'] == 'deals', 30); say('NOTIFICATION', json.dumps(got2, ensure_ascii=False))
    if got:
        pg.goto(got[0]['to']); pg.wait_for_selector('.row'); say('tapped:', pg.url, pg.inner_text('#count'), '|', pg.inner_text('.row:first-child .hit').replace('\n', ' '))
    pg.evaluate("keep([])"); pg.wait_for_timeout(1500)
    say('cleaned up:', pg.evaluate("JSON.stringify(AL)"), pg.evaluate("navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).then(s => String(s))"))
    c.close()
    if not got: sys.exit(1)
