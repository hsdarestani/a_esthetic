"""Compare a real Android weekly swipe before and after. Synthetic calendar only."""
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image, ImageChops

before_path = Path(sys.argv[1])
before = Image.open(before_path).convert('RGB')
w, h = before.size
ruler_color = (246, 247, 251)
ruler_rows = [y for y in range(h // 5, (h * 9) // 10) if before.getpixel((5, y)) == ruler_color]
assert len(ruler_rows) > h // 4, 'Missing native ruler in weekly fixture'
top, bottom = min(ruler_rows), max(ruler_rows)
middle = (top + bottom) // 2
width = next(x for x in range(5, w // 3) if before.getpixel((x, middle)) != ruler_color)
assert width > 15, 'Cannot locate the fixed ruler width'
after_path = before_path.with_name(before_path.stem + '-swiped.png')
ruler_box = (0, top + 5, width - 2, bottom - 5)
grid_box = (width + 5, max(0, top - int(width*.6)), int(w*.95), bottom - 5)

def pixels_changed(after, box):
    return sum(1 for pixel in ImageChops.difference(before.crop(box), after.crop(box)).getdata() if max(pixel)>8)

# Freshly relaunched emulators can drop an initial synthetic gesture while
# the focused dialog settles. Bound retries and require real column motion.
# Any ruler movement remains an immediate failure.
for attempt in range(3):
    subprocess.run(['adb', 'shell', 'input', 'swipe', str(int(w*.87)), str(middle),
                    str(int(w*.25)), str(middle), '650'], check=True, timeout=25)
    for _ in range(5):
        time.sleep(.35)
        with after_path.open('wb') as stream:
            subprocess.run(['adb', 'exec-out', 'screencap', '-p'], stdout=stream, check=True, timeout=20)
        after = Image.open(after_path).convert('RGB')
        assert pixels_changed(after, ruler_box) <= 15, 'Ruler moved during real weekly swipe'
        if pixels_changed(after, grid_box) > 250:
            print('PASS actual Android horizontal swipe: dates move, fixed ruler unchanged')
            sys.exit(0)
    print('WEEKLY_NO_MOTION_ATTEMPT',attempt+1,flush=True)
raise AssertionError('Weekly day columns did not move after focused real swipe attempts')
