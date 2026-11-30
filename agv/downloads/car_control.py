"""자동차의 판단 규칙. mode: 0=원격, 1=라인, 2=장애물 회피."""


class CarControl:
    def __init__(self):
        self.mode = 0
        self.speed = 70
        self.turn = 70
        self.side = 70
        self.threshold = 20
        self.cross_stop = True
        self.running = False
        self.key = 5
        self.last_contact = None
        self.last_key = None
        self.reason = "STOP"
        self.avoiding = False
        self.black_count = 0

    def stop(self, reason="STOP"):
        self.running = False
        self.key = 5
        self.reason = reason
        self.avoiding = False
        self.black_count = 0

    def command(self, text, now):
        if text == "X":
            self.stop()
        elif text == "H" or text == "V":
            pass
        elif text.startswith("C"):
            fields = text[1:].split(",")
            if len(fields) != 5 or not all(x.isdigit() for x in fields):
                return False
            mode, speed, turn, threshold, cross = [int(x) for x in fields]
            if not (0 <= mode <= 2 and 0 <= speed <= 100 and
                    0 <= turn <= 100 and 5 <= threshold <= 80 and cross in (0, 1)):
                return False
            self.stop()
            self.mode, self.speed, self.turn = mode, speed, turn
            self.threshold, self.cross_stop = threshold, bool(cross)
        elif text.startswith("Y") and text[1:].isdigit():
            if not 0 <= int(text[1:]) <= 100:
                return False
            self.side = int(text[1:])
        elif text == "R":
            if self.mode == 0:
                return False
            self.running = True
            self.reason = "READY"
        elif text.startswith("K") and text[1:].isdigit():
            key = int(text[1:])
            if self.mode != 0 or not 1 <= key <= 12:
                return False
            if key in (5, 11):
                self.stop()
            else:
                self.key = key
                self.running = True
                self.last_key = now
        else:
            return False
        self.last_contact = now
        return True

    def step(self, now, diff, connected, lines, distance, fresh):
        if not connected:
            self.stop("OFFLINE")
        elif self.last_contact is None or diff(now, self.last_contact) > 1500:
            self.stop("TIMEOUT")
        if not self.running:
            return "stop", 0, 0
        if self.mode == 0:
            if self.last_key is None or diff(now, self.last_key) > 600:
                self.stop("STOP")
                return "stop", 0, 0
            direct = {2: "forward", 8: "backward", 4: "left", 6: "right"}
            diagonal = {1: 7, 3: 9, 7: 1, 9: 3, 10: 4, 12: 6}
            self.reason = "KEY" + str(self.key)
            if self.key in direct:
                speed = self.turn if self.key in (4, 6) else self.speed
                return "drive", direct[self.key], speed
            return "mecanum", diagonal[self.key], self.side if self.key in (10, 12) else self.speed
        if self.mode == 1:
            if lines is None:
                self.stop("LINE_ERR")
                return "stop", 0, 0
            self.black_count = self.black_count + 1 if sum(lines) == 5 else 0
            if self.cross_stop and self.black_count >= 3:
                self.stop("ALL_BLACK")
                return "stop", 0, 0
            direction = sum(w * v for w, v in zip((-2, -1, 0, 1, 2), lines))
            if direction < 0:
                self.reason = "LEFT"
                return "drive", "left", self.turn
            if direction > 0:
                self.reason = "RIGHT"
                return "drive", "right", self.turn
            self.reason = "FORWARD" if sum(lines) else "NO_LINE"
            return "drive", "forward", self.speed
        # 측정 실패는 멀리 떨어진 장애물로 간주하지 않습니다.
        if not fresh or distance is None:
            self.stop("RANGE_ERR")
            return "stop", 0, 0
        if distance <= self.threshold:
            if not self.avoiding:
                self.avoiding = True
                self.reason = "OBSTACLE"
                return "stop", 0, 0
        elif distance >= self.threshold + 5:
            self.avoiding = False
        if self.avoiding:
            self.reason = "AVOID"
            return "drive", "right", self.turn
        self.reason = "FORWARD"
        return "drive", "forward", self.speed
