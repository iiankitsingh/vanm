"""Synthetic-only browser regression: older airport replies must not replace newer choices."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect, Error

handler=partial(SimpleHTTPRequestHandler,directory=str(Path("dist").resolve()))
server=ThreadingHTTPServer(("127.0.0.1",0),handler)
Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}/"
def fixture(city,code):
    return {"data":[{"type":"location","subType":"AIRPORT","name":f"{city} Demo Airport","id":code,"iataCode":code,
                     "address":{"cityName":city,"cityCode":code,"countryName":"Fictional","countryCode":"ZZ"}}]}
try:
    with sync_playwright() as pw:
        options=dict(headless=True,chromium_sandbox=True,args=["--disable-background-networking","--no-first-run"])
        if os.environ.get("CHROME_EXECUTABLE"): options["executable_path"]=os.environ["CHROME_EXECUTABLE"]
        browser=pw.chromium.launch(**options)
        context=browser.new_context(viewport={"width":1300,"height":1000})
        pending={};failed=[]
        def route_request(r):
            u=urlparse(r.request.url)
            if r.request.url.startswith(url):r.continue_()
            elif u.netloc=="localhost:8787" and u.path=="/api/airports":
                pending[parse_qs(u.query)["keyword"][0]]=r
            elif u.netloc=="localhost:8787" and u.path=="/api/inspiration":
                r.fulfill(json={"data":[]},headers={"Access-Control-Allow-Origin":"*"})
            else:r.abort()
        context.route("**/*",route_request)
        page=context.new_page()
        page.on("requestfailed",lambda r:failed.append(r.url))
        page.goto(url,wait_until="domcontentloaded")
        entry=page.get_by_placeholder("Origin Airport or City")
        def query(keyword):
            with page.expect_request(lambda r: urlparse(r.url).path=="/api/airports" and parse_qs(urlparse(r.url).query).get("keyword")==[keyword]):
                entry.fill(keyword)
            for _ in range(20):
                if keyword in pending:break
                page.wait_for_timeout(50)
            assert keyword in pending
        def reply(keyword,city,code,status=200):
            # Aborted obsolete fetches cannot be fulfilled on every browser.
            # A non-aborted late reply must still be ignored by the hook.
            try:
                pending.pop(keyword).fulfill(status=status,json=fixture(city,code),headers={"Access-Control-Allow-Origin":"*"})
            except Error:
                assert any(parse_qs(urlparse(u).query).get("keyword")==[keyword] for u in failed)
        query("Alpha")
        query("Beta")
        reply("Beta","Beta","BBB")
        expect(page.get_by_role("button",name="Beta (BBB) Beta Demo Airport — Fictional")).to_be_visible()
        reply("Alpha","Alpha","AAA")
        page.wait_for_timeout(300)
        expect(page.get_by_role("button",name="Beta (BBB) Beta Demo Airport — Fictional")).to_be_visible()
        expect(page.get_by_role("button",name="Alpha (AAA) Alpha Demo Airport — Fictional")).to_have_count(0)
        # Clear down to a short input while a request is in flight.
        query("Gamma")
        entry.fill("G")
        reply("Gamma","Gamma","GGG")
        page.wait_for_timeout(200)
        expect(page.get_by_role("button",name="Gamma (GGG) Gamma Demo Airport — Fictional")).to_have_count(0)
        # Return to a prior query: a new request must not show the prior cached result.
        query("Beta")
        expect(page.get_by_text("Searching airports...",exact=True)).to_be_visible()
        expect(page.get_by_role("button",name="Beta (BBB) Beta Demo Airport — Fictional")).to_have_count(0)
        reply("Beta","Beta New","BBN")
        expect(page.get_by_role("button",name="Beta New (BBN) Beta New Demo Airport — Fictional")).to_be_visible()
        # A stale failure must not erase a newer successful result.
        query("Delta")
        query("Epsilon")
        reply("Epsilon","Epsilon","EEE")
        expect(page.get_by_role("button",name="Epsilon (EEE) Epsilon Demo Airport — Fictional")).to_be_visible()
        reply("Delta","Delta","DDD",503)
        page.wait_for_timeout(300)
        expect(page.get_by_role("button",name="Epsilon (EEE) Epsilon Demo Airport — Fictional")).to_be_visible()
        expect(page.get_by_text("Airport search unavailable. Try again.")).to_have_count(0)
        # Latest failures differ from legitimate empty results; recovery works.
        query("Zeta")
        reply("Zeta","Zeta","ZZZ",503)
        expect(page.get_by_text("Airport search unavailable. Try again.")).to_be_visible()
        expect(page.get_by_text("No airports or cities found")).to_have_count(0)
        query("Empty")
        pending.pop("Empty").fulfill(json={"data":[]},headers={"Access-Control-Allow-Origin":"*"})
        expect(page.get_by_text("No airports or cities found")).to_be_visible()
        query("Theta")
        reply("Theta","Theta","TTT")
        page.get_by_role("button",name="Theta (TTT) Theta Demo Airport — Fictional").click()
        expect(entry).to_have_value("Theta (TTT)")
        # Other field can run independently with synthetic data.
        entry=page.get_by_placeholder("Destination Airport or City")
        query("Kappa")
        reply("Kappa","Kappa","KKK")
        page.get_by_role("button",name="Kappa (KKK) Kappa Demo Airport — Fictional").click()
        expect(entry).to_have_value("Kappa (KKK)")
        expect(page.get_by_placeholder("Origin Airport or City")).to_have_value("Theta (TTT)")
        print(f"Chrome {browser.version}: reversed replies, short input, repeated query, stale error, current error/empty/recovery and independent selections passed.")
        browser.close()
finally:
    server.shutdown();server.server_close()
