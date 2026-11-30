"""128×64 AGV OLED: 연결·모드·동작·속도·거리·라인센서."""

_DIGITS = (
    (7, 5, 5, 5, 7), (2, 6, 2, 2, 7), (7, 1, 7, 4, 7),
    (7, 1, 7, 1, 7), (5, 5, 7, 1, 1), (7, 4, 7, 1, 7),
    (7, 4, 7, 5, 7), (7, 1, 1, 1, 1), (7, 5, 7, 5, 7),
    (7, 5, 7, 1, 7),
)
_STATES = {
    "STOP": "STOP", "OFFLINE": "OFFLINE", "TIMEOUT": "NO LINK",
    "READY": "READY", "FORWARD": "FORWARD", "LEFT": "LEFT",
    "RIGHT": "RIGHT", "NO_LINE": "NO LINE", "ALL_BLACK": "ALL BLACK",
    "RANGE_ERR": "NO RANGE", "LINE_ERR": "LINE ERR",
    "OBSTACLE": "OBSTACLE", "AVOID": "AVOID R", "BAD_DATA": "DATA ERR",
}
_KEYS = ("", "FWD L", "FORWARD", "FWD R", "TURN L", "STOP", "TURN R",
         "BACK L", "BACK", "BACK R", "SLIDE L", "STOP", "SLIDE R")


def _number(oled, text, x, y, scale=3):
    # 3×5 비트맵 숫자를 확대해 거리값을 읽기 쉽게 표시합니다.
    for char in text:
        if char == ".":
            oled.fill_rect(x, y + 4 * scale, scale, scale, 1)
            x += 2 * scale
            continue
        rows = _DIGITS[int(char)] if char.isdigit() else (0, 0, 7, 0, 0)
        for row, bits in enumerate(rows):
            for col in range(3):
                if bits & (1 << (2 - col)):
                    oled.fill_rect(x + col * scale, y + row * scale, scale, scale, 1)
        x += 4 * scale


def draw_dashboard(oled, connected, mode, reason, speed, lines, distance, threshold):
    oled.fill(0)
    if connected:
        oled.line(3, 1, 3, 10, 1)
        oled.line(3, 1, 7, 4, 1)
        oled.line(7, 4, 0, 8, 1)
        oled.line(0, 3, 7, 7, 1)
        oled.line(7, 7, 3, 10, 1)
    else:
        oled.rect(1, 3, 6, 6, 1)
        oled.line(0, 1, 8, 10, 1)
    oled.text("ESP_CAR", 12, 2)
    badge = ("RC", "LINE", "AVOID")[mode] if connected else "OFF"
    oled.fill_rect(80, 0, 48, 11, 1)
    oled.text(badge, 80 + (48 - 8 * len(badge)) // 2, 2, 0)
    oled.hline(0, 12, 128, 1)
    state = _STATES.get(reason, "STOP")
    if reason.startswith("KEY") and reason[3:].isdigit():
        key = int(reason[3:])
        if 1 <= key <= 12:
            state = _KEYS[key]
    oled.text(state, 0, 16)
    oled.text("{:3d}%".format(max(0, min(100, int(speed)))), 96, 16)

    value = "{:.1f}".format(distance) if distance is not None and 0 <= distance <= 200 else "--.-"
    _number(oled, value, 0, 29)
    oled.text("cm", 64, 36)
    oled.line(87, 28, 87, 44, 1)
    if mode == 2:
        oled.text("LIM", 100, 28)
        oled.text("{:3d}".format(threshold), 100, 38)
    else:
        oled.text("DIR", 100, 28)
        dx = -1 if " L" in state or state == "LEFT" else 1 if " R" in state or state == "RIGHT" else 0
        dy = -1 if "FWD" in state or state in ("FORWARD", "NO LINE") else 1 if "BACK" in state else 0
        if speed == 0 or (dx == 0 and dy == 0):
            oled.fill_rect(109, 38, 7, 7, 1)
        else:
            cx, cy = 112, 41
            tx, ty = cx + dx * 5, cy + dy * 3
            oled.line(cx - dx * 5, cy - dy * 3, tx, ty, 1)
            oled.line(tx, ty, tx - dx * 3 - dy * 2, ty - dy * 2 + dx * 2, 1)
            oled.line(tx, ty, tx - dx * 3 + dy * 2, ty - dy * 2 - dx * 2, 1)

    oled.hline(0, 47, 128, 1)
    oled.text("LINE", 0, 56)
    for i in range(5):
        x = 36 + i * 18
        _number(oled, str(5 - i), x + 6, 49, 1)
        oled.rect(x, 56, 15, 8, 1)
        if lines is not None and lines[i]:
            oled.fill_rect(x + 2, 58, 11, 4, 1)
        elif lines is None:
            oled.line(x + 2, 58, x + 12, 61, 1)
    oled.show()
