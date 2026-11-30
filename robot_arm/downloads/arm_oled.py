"""128×64 흑백 OLED 대시보드. 각도는 실측값이 아닌 출력 명령입니다."""


def draw_dashboard(oled, connected, angles, status, job, progress):
    oled.fill(0)
    # 왼쪽 위 블루투스 아이콘
    if connected:
        oled.line(3, 1, 3, 10, 1)
        oled.line(3, 1, 7, 4, 1)
        oled.line(7, 4, 0, 8, 1)
        oled.line(0, 3, 7, 7, 1)
        oled.line(7, 7, 3, 10, 1)
    else:
        oled.rect(1, 3, 6, 6, 1)
        oled.line(0, 1, 8, 10, 1)
    oled.text("ESP_ARM", 12, 2)
    # 반전 배지: MOVE / WAIT / HOLD / OFF
    badge = status if connected else "OFF"
    oled.fill_rect(88, 0, 40, 11, 1)
    oled.text(badge, 92 if len(badge) == 4 else 96, 2, 0)
    oled.hline(0, 12, 128, 1)

    for i, label in enumerate(("B", "S", "E", "G")):
        y = 16 + i * 10
        value = max(0, min(180, int(angles[i] + 0.5)))
        oled.text(label, 0, y)
        oled.text("{:3d}".format(value), 13, y)
        # 도(°) 표시와 0~180도 막대
        oled.rect(39, y, 3, 3, 1)
        oled.rect(51, y + 1, 76, 7, 1)
        width = int(72 * value / 180)
        if width:
            oled.fill_rect(53, y + 3, width, 3, 1)

    oled.hline(0, 55, 128, 1)
    oled.text("#" + (job or "----"), 0, 56)
    if progress is None:
        oled.text("READY", 88, 56)
    else:
        percent = max(0, min(100, int(progress)))
        oled.rect(49, 58, 41, 5, 1)
        if percent:
            oled.fill_rect(51, 60, int(37 * percent / 100), 1, 1)
        oled.text("{:3d}%".format(percent), 96, 56)
    oled.show()
