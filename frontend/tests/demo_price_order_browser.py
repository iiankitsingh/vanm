"""Synthetic demo fare-order regression; no external fares or exchange rates."""
from datetime import date,timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import os
from pathlib import Path
import re
from threading import Thread
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect

handler=partial(SimpleHTTPRequestHandler,directory=str(Path("dist").resolve()))
server=ThreadingHTTPServer(("127.0.0.1",0),handler)
Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}/"
day=(date.today()+timedelta(days=20)).isoformat()
def fare(num,currency,total):
    return {"type":"flight-offer","id":num,"source":"SYNTHETIC","validatingAirlineCodes":["ZZ"],
            "itineraries":[{"duration":"PT1H","segments":[{"departure":{"iataCode":"AAA","at":day+"T09:00:00"},
            "arrival":{"iataCode":"BBB","at":day+"T10:00:00"},"carrierCode":"ZZ","number":num,"duration":"PT1H",
            "id":num,"numberOfStops":0}]}],"price":{"currency":currency,"total":total,"base":total},"travelerPricings":[]}
try:
    with sync_playwright() as pw:
        options=dict(headless=True,chromium_sandbox=True,args=["--disable-background-networking","--no-first-run"])
        if os.environ.get("CHROME_EXECUTABLE"):options["executable_path"]=os.environ["CHROME_EXECUTABLE"]
        browser=pw.chromium.launch(**options)
        context=browser.new_context(viewport={"width":1300,"height":1000})
        records=[fare("101","EUR","20"),fare("102","INR","1000"),fare("103","EUR","100")]
        def route_request(r):
            u=urlparse(r.request.url)
            if r.request.url.startswith(url):
                if u.path=="/results":r.fulfill(content_type="text/html",body=Path("dist/index.html").read_text())
                else:r.continue_()
            elif u.netloc=="localhost:8787" and u.path=="/api/flights":
                r.fulfill(json={"data":records},headers={"Access-Control-Allow-Origin":"*"})
            elif u.netloc=="localhost:8787" and u.path in ("/api/airports","/api/inspiration","/api/flight-dates"):
                r.fulfill(json={"data":[]},headers={"Access-Control-Allow-Origin":"*"})
            else:r.abort()
        context.route("**/*",route_request)
        page=context.new_page();errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        route=url+"results?from=AAA&to=BBB&fromName=Alpha&toName=Beta&depart="+day+"&adults=1&cabin=ECONOMY&tripType=one-way"
        def order():
            return page.get_by_text(re.compile(r"^ZZ \d+$")).all_text_contents()
        page.goto(route,wait_until="domcontentloaded")
        expect(page.get_by_text("ZZ 103",exact=True)).to_be_visible()
        assert order()==["ZZ 102","ZZ 101","ZZ 103"], f"Cheapest incorrectly sorted raw amounts: {order()}"
        page.get_by_role("button",name="Best",exact=True).click()
        assert order()==["ZZ 102","ZZ 101","ZZ 103"]
        records.extend([fare("104","USD","5"),fare("105","INR","invalid")])
        page.goto(route,wait_until="domcontentloaded")
        expect(page.get_by_text("ZZ 105",exact=True)).to_be_visible()
        assert order()==["ZZ 102","ZZ 101","ZZ 103","ZZ 104","ZZ 105"], order()
        expect(page.get_by_text("USD 5.00",exact=True)).to_be_visible()
        expect(page.get_by_text("Price unavailable",exact=True)).to_be_visible()
        expect(page.get_by_text(re.compile("fixed demo rate"))).to_be_visible()
        page.get_by_role("button",name="Best",exact=True).click()
        assert order()==["ZZ 102","ZZ 101","ZZ 103","ZZ 104","ZZ 105"],order()
        slider=page.locator('input[type=range]:visible')
        expect(slider).to_have_attribute("min","1000")
        expect(slider).to_have_attribute("max","9100")
        slider.fill("1500")
        expect(page.get_by_text("ZZ 101",exact=True)).to_have_count(0)
        expect(page.get_by_text("ZZ 103",exact=True)).to_have_count(0)
        assert order()==["ZZ 102","ZZ 104","ZZ 105"], order()
        page.get_by_role("button",name="Reset All",exact=True).click()
        expect(page.get_by_text("ZZ 103",exact=True)).to_be_visible()
        records[:]=[fare("104","USD","5"),fare("105","INR","invalid")]
        page.goto(route,wait_until="domcontentloaded")
        expect(page.get_by_text("ZZ 105",exact=True)).to_be_visible()
        assert order()==["ZZ 104","ZZ 105"], order()
        assert not errors,errors
        print(f"Chrome {browser.version}: EUR/INR cheapest/best order, native currency and malformed price, demo conversion disclosure and comparable-price range/filter/reset pass.")
        browser.close()
finally:
    server.shutdown();server.server_close()
