"""Isolated synthetic search-navigation and out-of-order reply regression."""
from datetime import date as calendar_date, timedelta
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
date=(calendar_date.today()+timedelta(days=20)).isoformat()
def fixture(origin,dest,departure_date,number):
    return {"data":[{"type":"flight-offer","id":number,"source":"SYNTHETIC","validatingAirlineCodes":["ZZ"],
                    "itineraries":[{"duration":"PT1H","segments":[{"departure":{"iataCode":origin,"at":departure_date+"T09:00:00"},
                     "arrival":{"iataCode":dest,"at":departure_date+"T10:00:00"},"carrierCode":"ZZ","number":number,"duration":"PT1H","id":"1","numberOfStops":0}]}],
                    "price":{"currency":"INR","total":"1000","base":"1000"},"travelerPricings":[]}]}
try:
    with sync_playwright() as pw:
        options=dict(headless=True,chromium_sandbox=True,args=["--disable-background-networking","--no-first-run"])
        if os.environ.get("CHROME_EXECUTABLE"):options["executable_path"]=os.environ["CHROME_EXECUTABLE"]
        browser=pw.chromium.launch(**options)
        context=browser.new_context(viewport={"width":1300,"height":1000})
        pending={};failed=[]
        def request_key(request_url):
            q=parse_qs(urlparse(request_url).query)
            return (q.get("origin",[""])[0],q.get("destination",[""])[0],q.get("departureDate",[""])[0])
        def route_request(r):
            u=urlparse(r.request.url)
            if r.request.url.startswith(url):
                if u.path=="/results":r.fulfill(status=200,content_type="text/html",body=Path("dist/index.html").read_text())
                else:r.continue_()
            elif u.netloc=="localhost:8787" and u.path=="/api/flights":
                pending.setdefault(request_key(r.request.url),[]).append(r)
            elif u.netloc=="localhost:8787" and u.path in ("/api/airports","/api/inspiration","/api/flight-dates"):
                r.fulfill(json={"data":[]},headers={"Access-Control-Allow-Origin":"*"})
            else:r.abort()
        context.route("**/*",route_request)
        page=context.new_page();errors=[]
        page.on("requestfailed",lambda r:failed.append(r.url))
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(url+"results?from=AAA&to=BBB&fromName=Alpha&toName=Beta&depart="+date+"&adults=1&cabin=ECONOMY&tripType=one-way",wait_until="domcontentloaded")
        first=("AAA","BBB",date);second=("BBB","AAA",date)
        def wait_pending(key):
            for _ in range(100):
                if pending.get(key):return
                page.wait_for_timeout(50)
            raise AssertionError(f"No request for {key}")
        def reply(key,number,status=200):
            routes=pending.pop(key)
            for r in routes:
                try:r.fulfill(status=status,json=fixture(*key,number),headers={"Access-Control-Allow-Origin":"*"})
                except Error:
                    assert any(urlparse(u).path=="/api/flights" and request_key(u)==key for u in failed)
        wait_pending(first)
        expect(page.get_by_role("heading",name="Alpha to Beta")).to_be_visible()
        page.get_by_text("Modify Flight Parameters",exact=True).click()
        page.get_by_title("Swap locations").click()
        page.get_by_role("button",name="Search Flights",exact=True).click()
        wait_pending(second)
        expect(page.get_by_role("heading",name="Beta to Alpha")).to_be_visible()
        reply(second,"222")
        expect(page.get_by_text("ZZ 222",exact=True)).to_be_visible()
        reply(first,"111")
        page.wait_for_timeout(300)
        expect(page.get_by_text("ZZ 222",exact=True)).to_be_visible()
        expect(page.get_by_text("ZZ 111",exact=True)).to_have_count(0)
        # Same-path date updates cannot keep the old flight card visible while loading.
        next_date=(calendar_date.fromisoformat(date)+timedelta(days=1)).isoformat()
        third=("BBB","AAA",next_date)
        page.locator("input[type=date]").first.fill(next_date)
        page.get_by_role("button",name="Search Flights",exact=True).click()
        wait_pending(third)
        expect(page.get_by_text("ZZ 222",exact=True)).to_have_count(0)
        reply(third,"333",503)
        expect(page.get_by_role("heading",name="Flight Search Failed")).to_be_visible()
        page.get_by_role("button",name="Retry Search").click()
        wait_pending(third)
        reply(third,"334")
        expect(page.get_by_text("ZZ 334",exact=True)).to_be_visible()
        # Browser history must restore same-path query changes and refresh results.
        page.go_back()
        wait_pending(second)
        expect(page.get_by_text("ZZ 334",exact=True)).to_have_count(0)
        reply(second,"225")
        expect(page.get_by_text("ZZ 225",exact=True)).to_be_visible()
        page.go_forward()
        wait_pending(third)
        reply(third,"335")
        expect(page.get_by_text("ZZ 335",exact=True)).to_be_visible()
        expect(page.get_by_text("ZZ 225",exact=True)).to_have_count(0)
        assert not errors,errors
        print(f"Chrome {browser.version}: same-path swaps/date changes, reversed responses, stale-card clearing, retry, back and forward passed.")
        browser.close()
finally:
    server.shutdown();server.server_close()
