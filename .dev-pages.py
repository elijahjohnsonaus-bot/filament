# Can one roll really be bought from the pages the app links to? Opens two per store in a normal Chrome and reads the button.
import json, re, urllib.request
from playwright.sync_api import sync_playwright
d=json.load(urllib.request.urlopen('https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/data/prices.json'))
pat=re.compile(r'[^\n]*(?:at least \d|min(?:imum|\.)? ?(?:order|qty|quantity|purchase|of \d)|buy (?:any )?\d+|\d+\+ (?:rolls|spools)|save \d+ ?%|\d+% off|mix (?:&|and|n) match|bulk (?:buy|discount|pricing)|quantity (?:break|discount))[^\n]*', re.I)
def tidy(t):
    out=[]
    for l in t.split('\n'):
        l=' '.join(l.split())
        if l and l not in out: out.append(l[:150])
    return out
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome', headless=False)
    for s in d['stores']:
        if s['key'] in ('sunlu','jayo'): continue
        g=sorted([x for x in d['groups'] if x['s']==s['key'] and .2<x['kg']<=1.5], key=lambda x:x['pk'])
        pick=[next((x for x in g if x['m']==m),None) for m in ('PLA','PETG')]
        c=b.new_context(locale='en-AU', timezone_id='Australia/Sydney', viewport={'width':1280,'height':1500}); c.set_default_timeout(20000); pg=c.new_page()
        for x in [x for x in pick if x]:
            u=x['c'][0][1]; u=u if u.startswith('http') else s['base']+u
            try:
                r=pg.goto(u+(('&' if '?' in u else '?')+'country=AU' if 'variant=' in u else ''), wait_until='domcontentloaded', timeout=60000); pg.wait_for_timeout(5000)
                t=pg.inner_text('main') if pg.locator('main').count() else pg.inner_text('body')
                btn=pg.evaluate("[...document.querySelectorAll('button,[role=button],input[type=submit],a')].filter(b=>/^\\s*(add to (cart|bag|basket)|buy it now|buy now|sold out|pre-?order|notify me|out of stock)/i.test(b.innerText||b.value||'')&&b.offsetParent).slice(0,4).map(b=>(b.innerText||b.value).trim().replace(/\\s+/g,' ').slice(0,26)+(b.disabled||b.getAttribute('aria-disabled')=='true'?' [off]':''))")
                print(f"== {s['key']} | {x['t'][:40]} ${x['p']} | {r.status if r else '?'} | {btn}"); print('     '+' // '.join(tidy('\n'.join(pat.findall(t)))[:9]), flush=True)
            except Exception as e: print(f"== {s['key']} | {x['t'][:40]} | FAILED {str(e)[:120]}", flush=True)
        c.close()
    b.close()
