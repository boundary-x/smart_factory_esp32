from time import ticks_ms, ticks_diff
from machine import Pin, I2C
from servo import Servo
from arm_ble import ArmBLE
from arm_motion import ArmMotion, decode_move, angle_hex


class Arm:
    def __init__(self):
        self.servos = (Servo(32, "MG995"), Servo(33, "MG995"),
                       Servo(25, "MG995"), Servo(26, "MG90S"))
        self.motion = ArmMotion()
        for servo in self.servos:
            servo.write(90)
        self.radio = ArmBLE()
        self.oled = None
        try:
            from ssd1306 import SSD1306_I2C
            i2c = I2C(0, sda=Pin(21), scl=Pin(22), freq=400000)
            if 0x3C in i2c.scan():
                self.oled = SSD1306_I2C(128, 64, i2c, addr=0x3C)
        except (OSError, ImportError) as error:
            print("OLED 연결 확인:", error)
        self.buffer = b""
        self.last_contact = ticks_ms()
        self.last_update = ticks_ms()
        self.last_report = ticks_ms()
        self.last_display = ticks_ms()
        self.draw_oled()
        print("ESP_ARM / protocol V2 / 90,90,90,90")

    def tick(self):
        now = ticks_ms()
        if self.radio.disconnected or self.radio.overflow or not self.radio.connected():
            self.motion.stop()
            self.buffer = b""
            self.radio.queue.clear()
            self.radio.disconnected = self.radio.overflow = False
        while self.radio.queue:
            self.buffer += self.radio.queue.pop(0)
        if len(self.buffer) > 512:
            self.buffer = b""
            self.motion.stop()
        while b"\n" in self.buffer:
            raw, self.buffer = self.buffer.split(b"\n", 1)
            try:
                text = raw.decode().strip()
            except UnicodeError:
                continue
            if text in ("H", "V", "X"):
                self.last_contact = now
                if text == "V":
                    self.radio.send("V2\n")
                elif text == "X":
                    self.motion.stop()
                    self.radio.send("S" + angle_hex(self.motion.angles) + "\n")
            elif text.startswith("M"):
                move = decode_move(text)
                if move:
                    job, target, duration = move
                    self.last_contact = now
                    if job == self.motion.last_done:
                        self.radio.send("D" + job + "\n")
                    elif self.motion.active:
                        if job == self.motion.job:
                            self.radio.send("A{},{}\n".format(job, self.motion.duration))
                        else:
                            self.radio.send("E" + job + ",BUSY\n")
                    elif self.motion.begin(job, target, duration, now):
                        print("이동:", job, target, self.motion.duration, "ms")
                        self.radio.send("A{},{}\n".format(job, self.motion.duration))
                    else:
                        self.radio.send("E" + job + ",RANGE\n")
            elif text.startswith("Q") and len(text) == 5:
                job = text[1:]
                self.last_contact = now
                if self.motion.active and self.motion.job == job:
                    self.radio.send("U" + job + angle_hex(self.motion.angles) + "\n")
                elif self.motion.last_done == job:
                    self.radio.send("D" + job + "\n")
                else:
                    self.radio.send("E" + job + ",UNKNOWN\n")
            elif len(text) == 16 and text.startswith("P"):
                values = text[1:].split(",")
                if len(values) == 4 and all(len(v) == 3 and v.isdigit() for v in values):
                    self.last_contact = now
                    target = [int(v) for v in values]
                    # 수동 슬라이더: 마지막 목표로 내부에서 부드럽게 이동
                    self.motion.begin(None, target, 0, now)
        if ticks_diff(now, self.last_contact) > 1500 and self.motion.active:
            job = self.motion.job
            self.motion.stop()
            if job:
                self.radio.send("E" + job + ",LINK\n")
        if ticks_diff(now, self.last_update) >= 20:
            self.last_update = now
            done = self.motion.update(now, ticks_diff)
            for servo, angle in zip(self.servos, self.motion.angles):
                servo.write(angle)
            if done:
                self.radio.send("D" + done + "\n")
        if ticks_diff(now, self.last_report) >= 100:
            self.last_report = now
            if self.motion.active and self.motion.job:
                self.radio.send("U" + self.motion.job + angle_hex(self.motion.angles) + "\n")
        # 화면은 0.5초마다 갱신합니다. 이동 시간은 ticks_ms로 계산합니다.
        if ticks_diff(now, self.last_display) >= 500:
            self.last_display = now
            self.draw_oled()

    def draw_oled(self):
        if self.oled is None:
            return
        b, s, e, g = [int(a + 0.5) for a in self.motion.angles]
        status = "HOLD"
        if self.motion.active:
            elapsed = ticks_diff(ticks_ms(), self.motion.started)
            status = "MOVE" if elapsed < self.motion.duration else "WAIT"
        try:
            self.oled.fill(0)
            self.oled.text("ESP_ARM", 0, 0)
            self.oled.text("BLE:" + ("ON " if self.radio.connected() else "OFF") + " " + status, 0, 12)
            self.oled.text("CMD B:{:3d} S:{:3d}".format(b, s), 0, 26)
            self.oled.text("    E:{:3d} G:{:3d}".format(e, g), 0, 38)
            self.oled.text("JOB:" + (self.motion.job or "----"), 0, 52)
            self.oled.show()
        except OSError as error:
            print("OLED 오류:", error)
            self.oled = None

    def stop(self):
        self.motion.stop()

