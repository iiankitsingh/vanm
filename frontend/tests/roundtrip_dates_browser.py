"""Synthetic round-trip date constraints; no flight service or booking."""
from datetime import date,timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect

handler=partial(SimpleHTTPRequestHandler,directory=str(Path("dist").resolve()))
server=ThreadingHTTPServer(("127.0.0.1",0),handler)
Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}/"
depart=date.today()+timedelta(days=20);ret=depart+timedelta(days=2);later=ret+timedelta(days=1)
def leg(a,b,day,num):
    return {"duration":"PT1H","segments":[{"departure":{"iataCode":a,"at":day+"T09:00:00"},
        "arrival":{"iataCode":b,"at":day+"T10:00:00"},"carrierCode":"ZZ","number":num,
        "duration":"PT1H","id":num,"numberOfStops":0}]}
def fixture(d,r):
    return {"data":[{"type":"flight-offer","id":"fixture","source":"SYNTHETIC","validatingAirlineCodes":["ZZ"],
                    "itineraries":[leg("AAA","BBB",d,"1")]+([leg("BBB","AAA",r,"2")] if r else []),
                    "price":{"currency":"INR","total":"1000","base":"1000"},"travelerPricings":[]}]}
def route(d,r=None,roundtrip=True):
    return url+"results?from=AAA&to=BBB&fromName=Alpha&toName=Beta&depart="+str(d)+("&return="+str(r) if r else "")+"&adults=1&cabin=ECONOMY&tripType="+("round-trip" if roundtrip else "one-way")
try:
    with sync_playwright() as pw:
        options=dict(headless=True,chromium_sandbox=True,args=["--disable-background-networking","--no-first-run"])
        if os.environ.get("CHROME_EXECUTABLE"):options["executable_path"]=os.environ["CHROME_EXECUTABLE"]
        browser=pw.chromium.launch(**options)
        context=browser.new_context(viewport={"width":1300,"height":1000})
        calls=[]
        def route_request(r):
            u=urlparse(r.request.url)
            if r.request.url.startswith(url):
                if u.path=="/results":r.fulfill(content_type="text/html",body=Path("dist/index.html").read_text())
                else:r.continue_()
            elif u.netloc=="localhost:8787" and u.path=="/api/flights":
                q=parse_qs(u.query);d=q["departureDate"][0];ret=q.get("returnDate",[None])[0]
                calls.append((d,ret));r.fulfill(json=fixture(d,ret),headers={"Access-Control-Allow-Origin":"*"})
            elif u.netloc=="localhost:8787" and u.path in ("/api/airports","/api/inspiration","/api/flight-dates"):
                r.fulfill(json={"data":[]},headers={"Access-Control-Allow-Origin":"*"})
            else:r.abort()
        context.route("**/*",route_request)
        page=context.new_page();errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(route(depart,ret),wait_until="domcontentloaded")
        expect(page.get_by_role("heading",name="Price Calendar")).to_be_visible()
        forbidden=page.locator(f'button[data-date="{later}"]')
        # A baseline app sends the invalid reversed date pair on ordinary click.
        if forbidden.is_enabled():
            forbidden.click()
            page.wait_for_timeout(250)
            assert (str(later),str(ret)) not in calls, f"Invalid flight request generated: {calls}"
        expect(forbidden).to_be_disabled()
        same=page.locator(f'button[data-date="{ret}"]')
        expect(same).to_be_enabled()
        same.click()
        expect(page.get_by_role("heading",name="Price Calendar")).to_be_visible()
        assert calls[-1]==(str(ret),str(ret)),calls
        assert (str(later),str(ret)) not in calls
        for invalid in (route(later,ret),route(depart,None),route("2027-02-30",ret)):
            before=len(calls)
            page.goto(invalid,wait_until="domcontentloaded")
            expect(page.get_by_role("heading",name="Check travel dates")).to_be_visible()
            page.wait_for_timeout(200)
            assert len(calls)==before,"Invalid deep-link made a flight request"
        # A malformed round-trip link should still reopen the editor in round-trip mode.
        page.goto(route(depart,None),wait_until="domcontentloaded")
        expect(page.get_by_role("heading",name="Check travel dates")).to_be_visible()
        page.get_by_text("Modify Flight Parameters",exact=True).click()
        date_fields=page.locator("input[type=date]")
        expect(date_fields).to_have_count(2)
        expect(date_fields.nth(1)).to_have_value("")
        date_fields.nth(1).fill(str(ret))
        page.get_by_role("button",name="Search Flights",exact=True).click()
        expect(page.get_by_role("heading",name="Price Calendar")).to_be_visible()
        assert calls[-1]==(str(depart),str(ret)),calls
        page.goto(route(depart,None,False),wait_until="domcontentloaded")
        expect(page.get_by_role("heading",name="Price Calendar")).to_be_visible()
        one_way_later=page.locator(f'button[data-date="{later}"]')
        expect(one_way_later).to_be_enabled();one_way_later.click()
        expect(page.get_by_role("heading",name="Price Calendar")).to_be_visible()
        assert calls[-1]==(str(later),None),calls
        assert not errors,errors
        print(f"Chrome {browser.version}: invalid round-trip calendar and deep links blocked; same-day return, round-trip editor repair and one-way selection preserved.")
        browser.close()
finally:
    server.shutdown();server.server_close()
