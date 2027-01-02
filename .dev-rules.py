import re, sys
from playwright.sync_api import sync_playwright
S='https://store.sunlu.com/products/'; J='https://store.jayo3d.com/products/'
pages=[S+'over-6kg-of-pla-pla-meta-3d-filaments-1kg-2-2lbs-fit-most-of-fdm-printer?variant=45470436688154', S+'over-6kg-bundle-sale-pla-and-pla-plus-pla-meta-macaron-filament1kg-roll?variant=44717165805850', S+'sunlu-pla-metallic-3d-filament-1kg?variant=52787875578138', S+'3d-printer-filament-bundle?variant=53847294017818',
 S+'christmas-aesthetic-tree-silk-decor-bundle-silk-filament-1kg-5-rolls?variant=52389429870874',
 J+'new-colors-jayo-petg-1-1kg-3d-printing-filament-reusable-spool?variant=58189304430897', J+'new-colors-jayo-1-1kg-pla-reusable-spool-3d-printer-filament?variant=58055490076977', J+'reusable-spool-jayo-petg-1-1kg-3d-printing-filament-reusable-spool?variant=58260829176113', J+'au-jayo-high-speed-petg-1-1kg?variant=58189392118065', J+'au-only-jayo-pla-plus-1-1kg-plastic-spool?variant=58058589110577', J+'au-jayo-high-speed-matte-pla-filament?variant=57865378332977', J+'reusable-spooljayo-1-1kg-pla-3d-printer-filament-1-75mm-high-strengt-0-02mm?variant=58190488174897']
pat=re.compile(r'[^\n]*(?:at least \d|minimum (?:order|quantity)|buy \d+|over \d+ rolls|save \d+ ?%|\d+% off|mix (?:&|and) match|free shipping)[^\n]*', re.I)
def tidy(t): 
    out=[]
    for l in t.split('\n'):
        l=' '.join(l.split())
        if l and l not in out: out.append(l[:170])
    return out
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome', headless=False)
    def fresh():
        c=b.new_context(locale='en-AU', timezone_id='Australia/Sydney', viewport={'width':1280,'height':1400}); c.set_default_timeout(20000); return c
    c=fresh(); pg=c.new_page()
    for u in pages:
        try:
            pg.goto(u+'&country=AU', wait_until='domcontentloaded', timeout=60000); pg.wait_for_timeout(9000)
            t=pg.inner_text('main') if pg.locator('main').count() else pg.inner_text('body')
            btn=pg.evaluate("[...document.querySelectorAll('main button, main [role=button], main input[type=submit]')].filter(b=>/add to cart|check ?out|buy it now|sold out/i.test(b.innerText||b.value||'')&&b.offsetParent).slice(0,6).map(b=>(b.innerText||b.value).trim().replace(/\\s+/g,' ').slice(0,30)+(b.disabled?' [off]':''))")
            print('\n==',u.split('/products/')[1][:90]); print('   buttons',btn); print('   ', '\n    '.join(tidy('\n'.join(pat.findall(t)))[:10]), flush=True)
        except Exception as e: print('\n==',u[:120],'FAILED',str(e)[:200], flush=True)
    c.close()
    # put some in the cart the way a shopper does, and read what the cart says
    for u,n in ((S+'australia-sunlu-basic-filament-collection-pla-pla-pla-2-0-petg-pla-matte-pla-meta-from-everyday-prints-to-pro-results?variant=52244835369242',4),(S+'australia-sunlu-basic-filament-collection-pla-pla-pla-2-0-petg-pla-matte-pla-meta-from-everyday-prints-to-pro-results?variant=52244835369242',10),(J+'au-jayo-high-speed-petg-1-1kg?variant=58189392118065',4)):
        c=fresh(); pg=c.new_page()
        try:
            pg.goto(u+'&country=AU', wait_until='domcontentloaded', timeout=60000); pg.wait_for_timeout(10000)
            q=pg.locator('.multivariants_block_qty_input:visible').first
            print('\n## cart', u.split('/products/')[1][:60], n, 'inputs', pg.locator('.multivariants_block_qty_input:visible').count(), flush=True)
            q.scroll_into_view_if_needed(); q.click(click_count=3); pg.keyboard.type(str(n), delay=120); pg.keyboard.press('Tab'); pg.wait_for_timeout(2500)
            for sel in ('text=/Total unit/i','text=/Selected unit/i'):
                l=pg.locator(sel)
                for i in range(min(l.count(),2)): print('   widget:', ' '.join(l.nth(i).inner_text().split())[:160])
            add=pg.locator('main button:visible', has_text=re.compile('add to cart',re.I)).first
            print('   button', add.inner_text().strip(), 'off' if add.is_disabled() else 'on')
            if not add.is_disabled():
                add.click(); pg.wait_for_timeout(6000)
                pg.goto(u.split('/products/')[0]+'/cart', wait_until='domcontentloaded', timeout=60000); pg.wait_for_timeout(8000)
                t=pg.inner_text('main') if pg.locator('main').count() else pg.inner_text('body')
                lines=tidy(t); print('   cart:', '\n         '.join([l for l in lines if re.search(r'\$|discount|save|off|quantity|total', l, re.I)][:14]), flush=True)
        except Exception as e: print('   FAILED', str(e)[:300], flush=True)
        c.close()
    b.close()
