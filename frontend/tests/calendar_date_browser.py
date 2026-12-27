"""Synthetic date-only UI regression in east/west time zones. No live API."""
from datetime import datetime, timezone, date as calendar_date, timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
import re
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright, expect

handler=partial(SimpleHTTPRequestHandler,directory=str(Path("dist").resolve()))
server=ThreadingHTTPServer(("127.0.0.1",0),handler)
Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}/"
fixed=datetime(2027,1,10,19,tzinfo=timezone.utc)
def fixture(day):
    return {"data":[{"type":"flight-offer","id":"fixture","source":"SYNTHETIC","validatingAirlineCodes":["ZZ"],
                    "itineraries":[{"duration":"PT1H","segments":[{"departure":{"iataCode":"AAA","at":day+"T09:00:00"},
                     "arrival":{"iataCode":"BBB","at":day+"T10:00:00"},"carrierCode":"ZZ","number":"42","duration":"PT1H","id":"1","numberOfStops":0}]}],
                    "price":{"currency":"INR","total":"1000","base":"1000"},"travelerPricings":[]}]}
try:
    with sync_playwright() as pw:
        options=dict(headless=True,chromium_sandbox=True,args=["--disable-background-networking","--no-first-run"])
        if os.environ.get("CHROME_EXECUTABLE"):options["executable_path"]=os.environ["CHROME_EXECUTABLE"]
        browser=pw.chromium.launch(**options)
        for zone,today,label in [("Asia/Kolkata","2027-01-11","Jan 11, 2027"),("America/Los_Angeles","2027-01-10","Jan 10, 2027")]:
            context=browser.new_context(viewport={"width":1300,"height":1000},timezone_id=zone,locale="en-US")
            dates=[]
            def route_request(r):
                u=urlparse(r.request.url)
                if r.request.url.startswith(url):
                    if u.path=="/results":r.fulfill(content_type="text/html",body=Path("dist/index.html").read_text())
                    else:r.continue_()
                elif u.netloc=="localhost:8787" and u.path=="/api/flights":
                    day=parse_qs(u.query)["departureDate"][0];dates.append(day)
                    r.fulfill(json=fixture(day),headers={"Access-Control-Allow-Origin":"*"})
                elif u.netloc=="localhost:8787" and u.path in ("/api/airports","/api/inspiration","/api/flight-dates"):
                    r.fulfill(json={"data":[]},headers={"Access-Control-Allow-Origin":"*"})
                else:r.abort()
            context.route("**/*",route_request)
            page=context.new_page();errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.clock.set_fixed_time(fixed)
            page.goto(url,wait_until="domcontentloaded")
            expect(page.locator("input[type=date]").first).to_have_value(today,timeout=3000)
            expect(page.locator("input[type=date]").first).to_have_attribute("min",today)
            page.goto(url+"results?from=AAA&to=BBB&fromName=Alpha&toName=Beta&depart="+today+"&adults=1&cabin=ECONOMY&tripType=one-way",wait_until="domcontentloaded")
            expect(page.get_by_role("heading",name="Alpha to Beta")).to_be_visible()
            expect(page.get_by_text(label,exact=False)).to_be_visible()
            expect(page.get_by_role("heading",name="Price Calendar")).to_be_visible()
            cells=page.locator("button[data-selected]")
            expect(cells.first).to_have_attribute("data-selected","true")
            expect(cells.first).to_have_attribute("data-date",today)
            expect(cells.first).to_contain_text(str(int(today[-2:])))
            expect(page.locator("button[data-selected=true]")).to_have_count(1)
            dates.clear()
            next_day=str(calendar_date.fromisoformat(today)+timedelta(days=1))
            expect(cells.nth(1)).to_have_attribute("data-date",next_day)
            with page.expect_request(lambda r: urlparse(r.url).path=="/api/flights" and parse_qs(urlparse(r.url).query).get("departureDate")==[next_day]):
                cells.nth(1).click()
            expect(page).to_have_url(re.compile("depart="+next_day))
            assert not errors,errors
            print(zone,"default, header and calendar selection use same local date")
            context.close()
        browser.close()
finally:
    server.shutdown();server.server_close()
