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


def recover_launcher(nodes):
    stuck = ("Pixel Launcher isn't responding", "Quickstep isn't responding")
    if not any(node.get("text") in stuck for node in nodes):
        return False
    close = next((node for node in nodes if node.get("text") == "Close app"), None)
    if close is None:
        return False
    tap_node(close)
    return True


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


def main():
    apk, fixture, week_fixture = map(Path, sys.argv[1:])
    package = "de.aplusesthetic.app"
    adb("install", "-r", apk)

    def launch(path):
        payload = base64.b64encode(path.read_bytes()).decode()
        adb("shell", "am", "force-stop", package)
        adb("shell", "am", "start", "-W", "-n", f"{package}/.MainActivity",
            "--es", "APLUS_NATIVE_QA_FIXTURE", payload)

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
                if recover_launcher(visible_nodes()):
                    continue
            except (subprocess.CalledProcessError, ET.ParseError):
                pass
            launch(fixture)
        time.sleep(1)
    else:
        before.save("artifacts/android-calendar-startup-failed.png")
        raise AssertionError("Native Station fixture did not load")
    y = (station_rows[0] + station_rows[-1]) // 2
    blue_rows = [row for row in range(y - 20, y + 20)
                 if before.getpixel((x_appointment, row)) == (0, 125, 166)]
    assert blue_rows, "The appointment must share the scrolling viewport"
    y_appointment = blue_rows[len(blue_rows) // 2]
    distance = height // 8
    adb("logcat", "-c")
    swipe(x_station, y, 0, -distance, 550)
    after = screenshot()
    ruler = (0, station_rows[0] + 5, width // 10, station_rows[-1] - 5)
    assert ImageChops.difference(before.crop(ruler), after.crop(ruler)).getbbox(), "Timeline did not scroll"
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
    for _ in range(10):
        try:
            nodes = visible_nodes()
            if recover_launcher(nodes):
                continue
            if any(node.get("text") == "Calendar (Week)" for node in nodes):
                break
        except (subprocess.CalledProcessError, ET.ParseError):
            pass
        time.sleep(1)
    else:
        screenshot().save("artifacts/weekly-fixture-failed.png")
        raise AssertionError("Weekly calendar fixture did not load")
    weekly = Path("artifacts/weekly.png")
    screenshot().save(weekly)
    panes = [node for node in nodes
             if node.get("class") == "android.widget.HorizontalScrollView" and node.get("scrollable") == "true"]
    assert panes, "Week timeline must expose a scrollable horizontal viewport"
    left, top, right, bottom = map(int, re.findall(r"\d+", panes[0].get("bounds")))
    y = top + (bottom - top) // 3
    subprocess.run([sys.executable, "scripts/test_native_calendar_swipe.py", weekly,
                    str(right - (right - left) // 8), str(left + (right - left) // 6), str(y)], check=True)


if __name__ == "__main__":
    main()
