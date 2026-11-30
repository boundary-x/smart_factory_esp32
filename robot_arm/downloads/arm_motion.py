"""ESP32 내부에서 네 관절의 가속·감속 궤적을 함께 계산합니다."""
from math import sqrt

MAX_SPEED = (80, 60, 60, 90)       # 도/초
MAX_ACCELERATION = (160, 120, 120, 180)  # 도/초²
SETTLE_MS = 300                   # 출력 완료 후 안정화 대기


def easing(t):
    t = max(0.0, min(1.0, t))
    return t * t * t * (10 + t * (-15 + 6 * t))


class ArmMotion:
    def __init__(self):
        self.angles = [90.0] * 4
        self.origin = self.angles[:]
        self.target = self.angles[:]
        self.job = None
        self.last_done = None
        self.active = False
        self.duration = 0
        self.started = 0

    def begin(self, job, target, requested_ms, now):
        if len(target) != 4 or not all(0 <= a <= 180 for a in target[:3]) or not 90 <= target[3] <= 180:
            return False
        if not 0 <= requested_ms <= 10000:
            return False
        seconds = max(0.35, requested_ms / 1000)
        for i in range(4):
            distance = abs(target[i] - self.angles[i])
            # 5차 곡선의 최대 속도·가속도를 제한하는 최소 이동 시간
            seconds = max(seconds, 1.875 * distance / MAX_SPEED[i],
                          sqrt(5.774 * distance / MAX_ACCELERATION[i]))
        self.origin = self.angles[:]
        self.target = list(target)
        self.started = now
        self.duration = int(seconds * 1000 + 1)
        self.job = job
        self.active = True
        return True

    def update(self, now, diff):
        if not self.active:
            return None
        elapsed = max(0, diff(now, self.started))
        ratio = easing(elapsed / self.duration)
        self.angles = [a + (b - a) * ratio for a, b in zip(self.origin, self.target)]
        if elapsed >= self.duration + SETTLE_MS:
            self.angles = self.target[:]
            self.active = False
            self.last_done = self.job
            return self.job
        return None

    def stop(self):
        self.active = False
        self.target = self.angles[:]
        self.job = None
        # 중지한 이동은 완료로 처리하지 않습니다.


def decode_move(text):
    if len(text) != 17 or text[0] != "M" or not all(c in "0123456789ABCDEF" for c in text[1:]):
        return None
    return text[1:5], [int(text[i:i+2], 16) for i in (5, 7, 9, 11)], int(text[13:17], 16)


def angle_hex(angles):
    return "".join("{:02X}".format(int(a + 0.5)) for a in angles)
