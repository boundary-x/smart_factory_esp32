from machine import Pin, PWM
from time import sleep_us

M0 = 0
M1 = 1
M2 = 2
M3 = 3

# Full-scale user speed maps to 70% of the hardware PWM range.
_MAX_DUTY = 1023 * 70 // 100  # 716


class Motor:
    """한 보드에서 인스턴스 하나만 사용하세요.

    motor_channels: {0: (27, 13), ...} 형태의 GPIO 쌍.
    pwm_freq: 기본 1000 Hz. 이 라이브러리에서 허용하는 범위 1~20000 Hz.
    reversed_motors: 방향을 반전할 모터 번호 튜플. 기본 (2,)으로 M2 보정.
    명시적으로 지정하면 기본값을 대체합니다. ()은 방향 보정을 해제합니다.
    """

    def __init__(self, motor_channels=None, pwm_freq=1000,
                 reversed_motors=(2,)):
        if motor_channels is None:
            motor_channels = {0: (27, 13), 1: (4, 2),
                              2: (17, 12), 3: (14, 15)}
        if set(motor_channels) != {0, 1, 2, 3}:
            raise ValueError("motor_channels must define motors 0, 1, 2, 3")
        if type(pwm_freq) is not int or not 1 <= pwm_freq <= 20000:
            raise ValueError("pwm_freq must be an integer from 1 to 20000")
        self._reversed = tuple(reversed_motors)
        if any(type(n) is not int or n not in range(4)
               for n in self._reversed):
            raise ValueError("reversed_motors must contain motor numbers 0..3")
        # ESP32-WROOM output GPIOs, excluding flash pins and serial REPL pins.
        allowed = (0, 2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19,
                   21, 22, 23, 25, 26, 27, 32, 33)
        self.motor_channels = {}
        used = set()
        for n in range(4):
            pair = tuple(motor_channels[n])
            if len(pair) != 2:
                raise ValueError("Each motor needs two GPIO pins")
            for gpio in pair:
                if type(gpio) is not int or gpio not in allowed or gpio in used:
                    raise ValueError("Invalid or duplicate output GPIO: {}".format(gpio))
                used.add(gpio)
            self.motor_channels[n] = pair
        self._pwms = []
        self._pins = []
        self._speeds = [0, 0, 0, 0]
        self._closed = False
        try:
            # Set every driver input low before allocating PWM channels.
            for n in range(4):
                for gpio in self.motor_channels[n]:
                    self._pins.append(Pin(gpio, Pin.OUT, value=0))
            for pin in self._pins:
                self._pwms.append(PWM(pin, freq=pwm_freq, duty=0))
        except BaseException:
            self.deinit()
            raise

    @staticmethod
    def _limit(value, minimum):
        if not isinstance(value, (int, float)):
            raise TypeError("speed must be a number")
        if value != value or value == float("inf") or value == -float("inf"):
            raise ValueError("speed must be finite")
        return max(minimum, min(100, value))

    def move(self, motor_num, speed_percent):
        """모터 0~3 개별 제어. -100~100%, 0은 양쪽 입력 LOW.

        범위 밖 속도는 제한합니다. 양수=정방향, 음수=역방향.
        입력 100%는 PWM 716(하드웨어 최댓값의 약 70%)에 대응합니다.
        정역 전환 시 PWM을 끄고 1 ms 대기합니다(기계적 정지 보장 아님).
        """
        if self._closed:
            raise RuntimeError("Motor controller has been deinitialized")
        if type(motor_num) is not int or motor_num not in range(4):
            raise ValueError("motor_num must be 0, 1, 2 or 3")
        speed = self._limit(speed_percent, -100)
        if motor_num in self._reversed:
            speed = -speed
        first, second = self._pwms[2 * motor_num:2 * motor_num + 2]
        duty = int(abs(speed) * _MAX_DUTY / 100)
        if self._speeds[motor_num] * speed < 0:
            first.duty(0)
            second.duty(0)
            sleep_us(1000)
        # Disable the opposite input before enabling the requested input.
        if speed > 0:
            second.duty(0)
            first.duty(duty)
        else:
            first.duty(0)
            second.duty(duty)
        self._speeds[motor_num] = speed

    def drive(self, direction, speed=0):
        """forward/backward/left/right/stop. left/right는 제자리 회전."""
        patterns = {
            "forward": (1, 1, 1, 1), "backward": (-1, -1, -1, -1),
            "left": (1, 1, -1, -1), "right": (-1, -1, 1, 1),
            "stop": (0, 0, 0, 0),
        }
        if direction not in patterns:
            raise ValueError("direction must be forward/backward/left/right/stop")
        self._apply(patterns[direction], speed)

    def mecanum(self, direction_code, speed=0):
        """숫자 키패드 방향 1~9, 5=정지. 메카넘 휠 X 배치 기준.

        7=좌전진 8=전진 9=우전진 / 4=좌이동 6=우이동 /
        1=좌후진 2=후진 3=우후진. 참고 라이브러리의 패턴 유지.
        """
        patterns = {
            7: (1, 0, 1, 0), 9: (0, 1, 0, 1),
            4: (1, -1, 1, -1), 6: (-1, 1, -1, 1),
            1: (0, -1, 0, -1), 3: (-1, 0, -1, 0),
            8: (1, 1, 1, 1), 2: (-1, -1, -1, -1),
            5: (0, 0, 0, 0),
        }
        if type(direction_code) is not int or direction_code not in patterns:
            raise ValueError("direction_code must be an integer from 1 to 9")
        self._apply(patterns[direction_code], speed)

    def _apply(self, pattern, speed):
        speed = self._limit(speed, 0)
        for n in range(4):
            self.move(n, pattern[n] * speed)

    def stop(self):
        """모든 모터의 양쪽 입력을 LOW로 설정."""
        self.drive("stop")

    def deinit(self):
        """출력 정지 후 PWM 해제. 다시 사용하려면 새 인스턴스를 생성."""
        if self._closed:
            return
        # Best effort cleanup of every channel, including partial construction.
        error = None
        for pwm in self._pwms:
            try:
                pwm.duty(0)
            except Exception as exc:
                error = exc
            try:
                pwm.deinit()
            except Exception as exc:
                error = exc
        for pin in self._pins:
            try:
                pin.init(Pin.OUT, value=0)
            except Exception as exc:
                error = exc
        self._closed = True
        if error is not None:
            raise error
