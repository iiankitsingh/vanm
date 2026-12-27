"""Synthetic mobile filter recovery test: no live offers or API requests."""
from datetime import date,timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

handler=partial(SimpleHTTPRequestHandler,directory=str(Path("dist").resolve()))
server=ThreadingHTTPServer(("127.0.0.1",0),handler)
Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}/"
day=(date.today()+timedelta(days=20)).isoformat()
def leg(a,b,depart,arrive,num):
    return {"departure":{"iataCode":a,"at":day+"T"+depart},"arrival":{"iataCode":b,"at":day+"T"+arrive},
            "carrierCode":"ZZ","number":num,"duration":"PT1H","id":num,"numberOfStops":0}
offer={"data":[{"type":"flight-offer","id":"synthetic","source":"SYNTHETIC","validatingAirlineCodes":["ZZ"],
               "itineraries":[{"duration":"PT3H","segments":[leg("AAA","CCC","09:00:00","10:00:00","1"),leg("CCC","BBB","11:00:00","12:00:00","2")]}],
               "price":{"currency":"INR","total":"1000","base":"1000"},"travelerPricings":[]}]}
try:
    with sync_playwright() as pw:
        options=dict(headless=True,chromium_sandbox=True,args=["--disable-background-networking","--no-first-run"])
        if os.environ.get("CHROME_EXECUTABLE"):options["executable_path"]=os.environ["CHROME_EXECUTABLE"]
        browser=pw.chromium.launch(**options)
        context=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
        calls=[];empty_mode=False
        def route_request(r):
            u=urlparse(r.request.url)
            if r.request.url.startswith(url):
                if u.path=="/results":r.fulfill(content_type="text/html",body=Path("dist/index.html").read_text())
                else:r.continue_()
            elif u.netloc=="localhost:8787" and u.path=="/api/flights":
                calls.append(r.request.url)
                r.fulfill(json={"data":[]} if empty_mode else offer,headers={"Access-Control-Allow-Origin":"*"})
            elif u.netloc=="localhost:8787" and u.path in ("/api/airports","/api/inspiration","/api/flight-dates"):
                r.fulfill(json={"data":[]},headers={"Access-Control-Allow-Origin":"*"})
            else:r.abort()
        context.route("**/*",route_request)
        page=context.new_page();errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        route=url+"results?from=AAA&to=BBB&fromName=Alpha&toName=Beta&depart="+day+"&adults=1&cabin=ECONOMY&tripType=one-way"
        page.goto(route,wait_until="domcontentloaded")
        expect(page.get_by_text("ZZ 1",exact=True)).to_be_visible()
        initial_calls=len(calls)
        button=page.get_by_role("button",name="Filter & Sort",exact=True)
        button.click()
        page.get_by_role("radio",name="Non-stop only").check()
        page.get_by_role("button",name="Close filters").click()
        expect(page.get_by_text("ZZ 1",exact=True)).to_have_count(0)
        expect(button).to_be_visible(timeout=2000)
        button.click()
        page.get_by_role("radio",name="All Flights").check()
        page.get_by_role("button",name="Close filters").click()
        expect(page.get_by_text("ZZ 1",exact=True)).to_be_visible()
        button.click()
        page.get_by_role("radio",name="Non-stop only").check()
        page.get_by_role("button",name="Close filters").click()
        page.get_by_role("button",name="Clear filters",exact=True).click()
        expect(page.get_by_text("ZZ 1",exact=True)).to_be_visible()
        expect(page).to_have_url(route)
        assert len(calls)==initial_calls, "local filter changes must not issue more searches"
        empty_mode=True
        page.goto(route,wait_until="domcontentloaded")
        expect(page.get_by_role("heading",name="No Flights Found",exact=True)).to_be_visible()
        expect(page.get_by_role("button",name="Search again",exact=True)).to_be_visible()
        expect(button).to_have_count(0)
        assert not errors,errors
        print(f"Chrome {browser.version}: mobile zero-match filters recover in-place; genuinely empty response separately displayed.")
        browser.close()
finally:
    server.shutdown();server.server_close()
