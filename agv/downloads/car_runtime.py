"""웹앱 연동과 센서 표시. 반복 동작은 main.py의 while에서 실행합니다."""
from machine import Pin, I2C
from time import ticks_ms, ticks_diff
from motor import Motor
from line import LineSensor
from car_control import CarControl
from car_ble import CarBLE


class Car:
    def __init__(self):
        self.motor = Motor()
        self.motor.stop()
        self.control = CarControl()
        self.line = LineSensor()
        self.i2c = I2C(0, sda=Pin(21), scl=Pin(22), freq=400000)
        self.range = None
        self.oled = None
        devices = self.i2c.scan()
        if 0x29 in devices:
            try:
                import VL53L0X as driver
                self.range = driver.VL53L0X(self.i2c)
                driver._IO_TIMEOUT = 50
                self.range.start()
            except Exception as error:
                print("거리센서 초기화 실패:", error)
                self.range = None
        if 0x3C in devices:
            try:
                from ssd1306 import SSD1306_I2C
                self.oled = SSD1306_I2C(128, 64, self.i2c)
            except Exception as error:
                print("OLED 초기화 실패:", error)
        self.radio = CarBLE()
        self.buffer = b""
        self.distance = None
        self.distance_at = None
        self.last_display = ticks_ms()
        self.last_poll = ticks_ms()
        self.applied = None
        print("ESP_CAR 준비 완료 / 웹앱에서 연결하세요.")

    def tick(self):
        now = ticks_ms()
        if self.radio.overflow or self.radio.disconnected or not self.radio.connected():
            self.control.stop("OFFLINE" if not self.radio.connected() else "STOP")
            self.motor.stop()
            self.applied = None
            self.buffer = b""
            self.radio.queue.clear()
            self.radio.overflow = self.radio.disconnected = False
        while self.radio.queue:
            self.buffer += self.radio.queue.pop(0)
        if len(self.buffer) > 256:
            self.buffer = b""
            self.control.stop("BAD_DATA")
        while b"\n" in self.buffer:
            raw, self.buffer = self.buffer.split(b"\n", 1)
            try:
                command = raw.decode().strip()
            except UnicodeError:
                command = ""
            if self.control.command(command, now):
                if command == "V":
                    self.radio.send("V1\n")
                if command.startswith("C"):
                    self.radio.send("A" + command[1:] + "\n")
                if command.startswith("C") or command == "X":
                    self.motor.stop()
                    self.applied = None
            else:
                self.control.stop("BAD_DATA")
        lines = self.line.read()
        if self.range and ticks_diff(now, self.last_poll) >= 60:
            self.last_poll = now
            try:
                # 연속 측정에서 준비된 결과만 읽어 제어 루프가 기다리지 않게 합니다.
                if self.i2c.readfrom_mem(0x29, 0x13, 1)[0] & 7:
                    cm = self.range.distance()
                    self.distance = cm if 0 <= cm <= 200 else None
                    self.distance_at = ticks_ms()
            except Exception:
                self.distance = None
                self.distance_at = None
        now = ticks_ms()
        fresh = self.distance_at is not None and ticks_diff(now, self.distance_at) < 500
        action = self.control.step(now, ticks_diff, self.radio.connected(), lines, self.distance, fresh)
        if action != self.applied:
            kind, direction, speed = action
            if kind == "stop":
                self.motor.stop()
            elif kind == "drive":
                self.motor.drive(direction, speed)
            else:
                self.motor.mecanum(direction, speed)
            self.applied = action
        if ticks_diff(now, self.last_display) >= 250:
            self.last_display = now
            bits = "".join(str(v) for v in lines)
            distance = "{:.1f}".format(self.distance) if fresh and self.distance is not None else "-"
            self.radio.send("S{},{},{}\n".format(self.control.mode, int(self.control.running), self.control.reason))
            self.radio.send("L" + bits + "\n")
            self.radio.send("D" + distance + "\n")
            if self.oled:
                try:
                    self.oled.fill(0)
                    self.oled.text("ESP_CAR", 0, 0)
                    self.oled.text("BLE: ON" if self.radio.connected() else "BLE: OFF", 0, 12)
                    self.oled.text(("REMOTE", "LINE", "AVOID")[self.control.mode], 0, 24)
                    self.oled.text(self.control.reason, 64, 24)
                    self.oled.text("LINE " + bits, 0, 38)
                    self.oled.text("DIST " + distance + " cm", 0, 52)
                    self.oled.show()
                except OSError:
                    self.oled = None

    def stop(self):
        self.motor.stop()
