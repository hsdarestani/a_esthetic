"""Exercise the actual staff fallback calendar module and CSS with synthetic Book data."""
import argparse
import functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument("--root",type=Path,default=Path(__file__).resolve().parents[1])
parser.add_argument("--before",action="store_true")
parser.add_argument("--output",type=Path,default=Path("artifacts"))
args=parser.parse_args()
args.output.mkdir(parents=True,exist_ok=True)
server=ThreadingHTTPServer(("127.0.0.1",0),functools.partial(SimpleHTTPRequestHandler,directory=args.root))
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=["--no-sandbox"])
        page=browser.new_page(viewport={"width":390,"height":844},timezone_id="America/Los_Angeles",is_mobile=True,has_touch=True)
        page.goto(f"http://127.0.0.1:{server.server_port}/www/mobile/calendar.mjs")
        page.set_content("""<meta name="viewport" content="width=device-width,initial-scale=1">
        <link rel="stylesheet" href="/www/mobile/design.css">
        <style>body{margin:0} .mw{grid-template-rows:minmax(0,1fr)}</style><main class="mw"><div id="calendar" class="mw-main"></div></main>""")
        page.evaluate("""async ()=> {
            const {createCalendar}=await import('/www/mobile/calendar.mjs');
            window.source={id:90,staff_id:1,kind:'block',text:'Station',date:'2026-12-14',start:'10:00',end:'17:00',
                start_at:'2026-12-14T10:00:00+01:00',end_at:'2026-12-15T17:00:00+01:00',editable:false};
            window.selected=[];
            createCalendar(document.querySelector('#calendar'),{
              api:async()=>({appointments:[{id:44,staff_id:1,customer_name:'Test',service_name:'Test',date:'2026-12-30',
                start_at:'2026-12-30T14:30:00+01:00',end_at:'2026-12-30T15:10:00+01:00',treatment_end_at:'2026-12-30T15:00:00+01:00'}],
                blocks:[source,{id:91,staff_id:1,kind:'block',date:'2026-12-30',start:'15:15',end:'15:30',text:'Pause'}],availability:[]}),
              catalog:{providers:[{id:1,name:'Demo',services:[]}],services:[]},
              escape:s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;'),
              select:item=>selected.push(item),add:()=>{},error:e=>{throw e}
            });
        }""")
        day=page.locator("[data-cal-date]")
        day.fill("2026-12-14")
        card=page.locator("[data-cal-item='block:90']")
        card.wait_for()
        # Visible start and end align with the 10:00 and midnight ruler.
        assert card.evaluate("e=>parseFloat(e.style.top)")==744
        assert abs(card.evaluate("e=>parseFloat(e.style.height)")-1041.6)<.01
        scroll=page.locator("[data-cal-scroll]")
        # Baseline centers the long button label; capture its actual visible
        # portion with the same viewport and time ruler as the corrected view.
        scroll.evaluate("e=>e.scrollTop=9*60*1.24")
        assert scroll.evaluate("e=>e.scrollTop")>600
        if args.before:
            card.locator("strong").scroll_into_view_if_needed()
            page.screenshot(path=args.output/"web-before.png")
        else:
            assert "14.12.2026 10:00" in card.inner_text()
            assert "15.12.2026 17:00" in card.inner_text()
            assert "Weiter" in card.get_attribute("aria-label")
            assert card.locator("strong").bounding_box()["y"]<800
            page.screenshot(path=args.output/"web-after-day1.png")
            card.locator("strong").tap()
            page.wait_for_function("window.selected.length===1")
            assert page.evaluate("selected[0].end_at")== "2026-12-15T17:00:00+01:00"
            assert page.evaluate("selected[0].editable")==False
            day.fill("2026-12-15")
            page.wait_for_function("document.querySelector('[data-cal-item]').style.top==='0px'")
            assert "Fortsetzung" in card.get_attribute("aria-label")
            assert abs(card.evaluate("e=>parseFloat(e.style.height)")-1264.8)<.01
            scroll.evaluate("e=>e.scrollTop=9*60*1.24")
            assert scroll.evaluate("e=>e.scrollTop")>600
            # Continuation heading must be within the viewport even when its
            # actual start is before the currently visible hours.
            bounds=card.locator(".mw-cal-interval-copy").bounding_box()
            viewport=scroll.bounding_box()
            assert viewport["y"]-2 <= bounds["y"] < viewport["y"]+viewport["height"]-40
            page.screenshot(path=args.output/"web-after-day2.png")
            page.set_viewport_size({"width":1100,"height":800})
            day.fill("2026-12-14")
            page.locator("[data-cal-mode]").select_option("week")
            page.wait_for_function("document.querySelectorAll('[data-cal-item]').length===2")
            assert all("15.12.2026 17:00" in x for x in card.all_text_contents())
            scroll.evaluate("e=>e.scrollTop=9*60*1.24")
            assert scroll.evaluate("e=>e.scrollTop")>600
            page.screenshot(path=args.output/"web-after-week.png")
            page.locator("[data-cal-mode]").select_option("day")
            day.fill("2026-12-30")
            buffer=page.locator(".mw-cal-buffer")
            buffer.wait_for()
            buffer.scroll_into_view_if_needed()
            treatment=page.locator(".mw-cal-appointment").bounding_box()
            gap=page.locator("[data-cal-item='block:91']").bounding_box()["y"]
            box=buffer.bounding_box()
            assert abs(treatment["y"]+treatment["height"]-box["y"])<.2, (box,treatment)
            assert abs(box["height"]-12.4)<.2 and abs(gap-box["y"]-box["height"]-6.2)<.2, (box,gap)
            buffer.tap()
            page.wait_for_function("selected.at(-1).id===44 && selected.at(-1).type==='appointment'")
            assert page.evaluate("selected.at(-1).end_at")=="2026-12-30T15:10:00+01:00"
            print("PASS Chromium staff fallback daily/weekly interval, geometry, day switch and immutable selection")
        browser.close()
finally:
    server.shutdown()
