"""Drive the real calendar with Android emulator input and synthetic data."""
import base64
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageChops


def adb(*args):
    return subprocess.check_output(["adb", *map(str, args)])


def screenshot():
    return Image.open(BytesIO(adb("exec-out", "screencap", "-p"))).convert("RGB")


def swipe(x, y, dx, dy, duration):
    adb("shell", "input", "swipe", x, y, x + dx, y + dy, duration)


def actions():
    logs = adb("logcat", "-d", "-s", "APlusCalendarQA:I", "*:S").decode()
    return re.findall(r"APlusCalendarQA\s*:\s*ACTION (.+)", logs)


def visible_nodes():
    adb("shell", "uiautomator", "dump", "/sdcard/calendar-touch.xml")
    root = ET.fromstring(adb("exec-out", "cat", "/sdcard/calendar-touch.xml"))
    return list(root.iter("node"))


def tap_node(node):
    left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
    adb("shell", "input", "tap", (left + right) // 2, (top + bottom) // 2)


def tap_text(label, scroll=False):
    for _ in range(4 if scroll else 1):
        nodes = visible_nodes()
        for node in nodes:
            if label in (node.get("text"), node.get("content-desc")):
                tap_node(node)
                return
        if scroll:
            width, height = screenshot().size
            swipe(width // 2, height * 3 // 4, 0, -(height // 3), 300)
    raise AssertionError(f"Missing native control {label}; visible text: "
                         f"{[node.get('text') for node in nodes if node.get('text')]}")


def wait_for_calendar_focus(package="de.aplusesthetic.app"):
    for _ in range(20):
        focus=adb("shell","dumpsys","window").decode()
        focused=[line.strip() for line in focus.splitlines() if "mCurrentFocus" in line]
        if any(package in line for line in focused):
            time.sleep(2)
            return
        time.sleep(.5)
    raise AssertionError(f"Calendar never became the focused window: {focused}")


def main():
    apk, fixture, week_fixture, *interval_fixtures = map(Path, sys.argv[1:])
    package = "de.aplusesthetic.app"
    adb("install", "-r", apk)

    def launch(path):
        payload = base64.b64encode(path.read_bytes()).decode()
        # adb transports shell commands in a bounded packet. Diagnose size
        # before invoking adb; never log the full synthetic JSON on failure.
        assert len(payload)<63000, f"Fixture {path.name} exceeds adb shell argument limit"
        adb("shell", "am", "force-stop", package)
        adb("shell", "am", "start", "-W", "-n", f"{package}/.MainActivity",
            "--es", "APLUS_NATIVE_QA_FIXTURE", payload)

    if len(interval_fixtures)>1:
        launch(interval_fixtures[1])
        wait_for_calendar_focus(package)
        for _ in range(25):
            img=screenshot()
            def rows_for(color):
                return [y for y in range(img.height) if img.getpixel((int(img.width*.69),y))==color]
            blue, orange, blocked = map(rows_for, [(0,125,166),(255,158,72),(227,171,91)])
            if blue and orange and blocked and min(blocked)>max(orange):
                break
            time.sleep(1)
        img.save("artifacts/android-buffer.png")
        assert blue and orange and blocked, "Missing treatment, buffer or blocked period"
        # Sample broad, flat parts of each painted band away from the title.
        treatment_height=max(blue)-min(blue)+1
        assert abs(min(orange)-max(blue)-2)<5
        assert abs(max(orange)-min(orange)+1-treatment_height/3)<5
        assert abs(min(blocked)-max(orange)-3-treatment_height/6)<5
        adb("logcat","-c")
        adb("shell","input","tap",img.width//2,(min(orange)+max(orange))//2)
        time.sleep(1)
        assert actions()[-1:]==["appointment:44"], actions()
        print("PASS Android buffer pixels, 5-minute gap and appointment selection")
    launch(fixture)
    for attempt in range(36):
        before = screenshot()
        width, height = before.size
        x_station, x_appointment = int(width * .32), int(width * .77)
        station_rows = [y for y in range(height) if before.getpixel((x_station, y)) == (227, 171, 91)]
        if len(station_rows) > height // 3:
            break
        if attempt in (8, 20):
            try:
                nodes = visible_nodes()
                if any("Quickstep" in (node.get("text") or "") and
                       "isn't responding" in (node.get("text") or "") for node in nodes):
                    close = next((node for node in nodes if node.get("text") == "Close app"), None)
                    if close is not None:
                        tap_node(close)
            except (subprocess.CalledProcessError, ET.ParseError):
                pass
            launch(fixture)
        time.sleep(1)
    else:
        before.save("artifacts/android-calendar-startup-failed.png")
        raise AssertionError("Native Station fixture did not load")
    # A frame can be visible before the dialog becomes the focused input
    # window, particularly while Google APIs emulator boot jobs settle.
    wait_for_calendar_focus(package)
    before=screenshot()
    station_rows=[row for row in range(height) if before.getpixel((x_station,row)) == (227,171,91)]
    assert len(station_rows)>height//3, "Station fixture lost before gesture"
    y = (station_rows[0] + station_rows[-1]) // 2
    blue_rows = [row for row in range(y - 20, y + 20)
                 if before.getpixel((x_appointment, row)) == (0, 125, 166)]
    assert blue_rows, "The appointment must share the scrolling viewport"
    y_appointment = blue_rows[len(blue_rows) // 2]
    distance = height // 8
    adb("logcat", "-c")
    ruler = (0, station_rows[0] + 5, width // 10, station_rows[-1] - 5)
    before.save("artifacts/android-calendar-before-scroll.png")
    # If the emulator dropped the first input during dialog focus transition,
    # retry at most twice. None of these attempts may open a calendar item.
    # Count only a swipe with observed ruler motion as gesture 1 of 50.
    for attempt in range(3):
        swipe(x_station, y, 0, -distance, 550)
        for _ in range(15):
            after = screenshot()
            if ImageChops.difference(before.crop(ruler), after.crop(ruler)).getbbox():
                break
            time.sleep(.2)
        assert not actions(), f"Scroll attempt selected entry: {actions()}"
        if ImageChops.difference(before.crop(ruler), after.crop(ruler)).getbbox():
            break
        print("NO_MOTION_ATTEMPT",attempt+1,flush=True)
        print(adb("logcat","-d","-s","APlusCalendarQA:I","*:S").decode()[-3500:],flush=True)
        time.sleep(1)
    else:
        after.save("artifacts/android-calendar-scroll-failed.png")
        raise AssertionError("Timeline did not scroll after focused input attempts")
    after.save("artifacts/android-calendar-after-scroll.png")
    swipe(x_appointment, y_appointment, 0, distance, 100)
    for index in range(48):
        x, start = (x_station, y) if index % 2 == 0 else (x_appointment, y_appointment)
        direction = -1 if index % 4 < 2 else 1
        if index % 4 == 0:
            swipe(x, start, 0, direction * max(12, distance // 7), 420)
        elif index % 4 == 1:
            swipe(x, start, width // 20, direction * distance, 260)
        else:
            swipe(x, start, 0, direction * distance, 95)
    assert not actions(), f"A scroll triggered a calendar action: {actions()}"
    print("PASS 50 Android emulator scrolls with zero unintended openings", flush=True)

    swipe(x_station, y, 0, 0, 650)
    assert not actions(), "Long press selected an entry"
    swipe(x_appointment, y_appointment, -(width // 3), 0, 280)
    assert actions() == ["day-next"], actions()
    time.sleep(.3)
    swipe(x_station, y, width // 3, 0, 280)
    assert actions() == ["day-next", "day-prev"], actions()
    time.sleep(.3)
    adb("shell", "input", "tap", x_station, y)
    assert actions()[-1] == "block-info:90", actions()
    tap_text("×")
    swipe(x_station, y, 0, -distance, 200)
    assert actions()[-2:] == ["block-info:90", "calendar"], actions()
    adb("shell", "input", "tap", x_appointment, y_appointment)
    assert actions()[-1].startswith("appointment:"), actions()
    tap_text("Edit", scroll=True)
    assert actions()[-1] == "edit-appointment", actions()
    tap_text("×")
    swipe(x_appointment, y_appointment, 0, -distance, 170)
    assert actions()[-2:] == ["edit-appointment", "calendar"], actions()
    print("PASS day swipe, long press, Station and appointment selection, edit and immediate scrolling", flush=True)

    launch(week_fixture)
    wait_for_calendar_focus(package)
    weekly = Path("artifacts/weekly.png")
    screenshot().save(weekly)
    subprocess.run([sys.executable, "scripts/test_native_calendar_swipe.py", weekly], check=True)

    if interval_fixtures:
        launch(interval_fixtures[0])
        for _ in range(30):
            day1 = screenshot()
            width, height = day1.size
            rows = [y for y in range(height) if day1.getpixel((width//2,y)) == (227,171,91)]
            if len(rows) > height//3:
                break
            time.sleep(1)
        else:
            day1.save("artifacts/android-station-failed.png")
            raise AssertionError("Multi-day Station fixture did not load")
        wait_for_calendar_focus(package)
        screenshot().save("artifacts/android-station-day1.png")
        adb("logcat", "-c")
        # After relaunch Android can lose a synthetic input before focus has
        # settled. Verify the exact action, not the number of adb commands.
        for attempt in range(3):
            swipe(width*3//4, rows[len(rows)//2], -width//3, 0, 280)
            for _ in range(10):
                received=actions()
                if received:break
                time.sleep(.2)
            if received:break
        assert received==["day-next"], received
        time.sleep(.5)
        screenshot().save("artifacts/android-station-day2.png")
        for _ in range(3):
            adb("shell", "input", "tap", width//2, rows[len(rows)//3])
            for _ in range(10):
                received=actions()
                if len(received)>1:break
                time.sleep(.2)
            if len(received)>1:break
        assert received==["day-next","block-info:90"], received
        for _ in range(8):
            nodes=visible_nodes()
            labels=" ".join(n.get("text","")+" "+n.get("content-desc","") for n in nodes)
            if "14.12.2026 10:00" in labels and "15.12.2026 17:00" in labels:
                break
            time.sleep(.25)
        else:
            raise AssertionError("Station detail omits an endpoint")
        screenshot().save("artifacts/android-station-details.png")
        print("PASS Android multi-day Station day switch and German full interval", flush=True)


if __name__ == "__main__":
    main()
