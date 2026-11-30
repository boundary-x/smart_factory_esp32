"""ESP32 5채널 디지털 라인 센서.

OUT1~OUT5: GPIO 5, 16, 18, 19, 23.
반환값: 1=검은색 감지, 0=그 외. 채널 번호는 1~5.
read()는 실물 왼쪽부터 OUT5, OUT4, OUT3, OUT2, OUT1 순서입니다.
read(channel)의 번호는 인덱스가 아니라 보드의 OUT 번호입니다.
기본 active_low=False는 검은색에서 HIGH를 출력하는 현재 모듈 기준입니다.
다른 모듈에서 검은색의 출력이 LOW라면 active_low=True를 사용하세요.
"""
from machine import Pin


class LineSensor:
    """5채널 입력. 내부 풀업/풀다운 없이 모듈의 디지털 출력을 읽습니다.

    active_low=True: GPIO LOW를 감지(1)로 변환.
    active_low=False: GPIO HIGH를 감지(1)로 변환.
    GPIO는 ESP32에 맞는 3.3V 신호여야 합니다.
    """

    def __init__(self, active_low=False):
        if type(active_low) is not bool:
            raise TypeError("active_low must be True or False")
        self._active_level = 0 if active_low else 1
        self._pins = tuple(Pin(gpio, Pin.IN) for gpio in (5, 16, 18, 19, 23))

    def read(self, channel=None):
        """전체 결과 튜플 또는 지정 채널(1~5)의 0/1을 반환합니다.

        read() -> (OUT5, OUT4, OUT3, OUT2, OUT1), 왼쪽부터 오른쪽.
        read(1) -> OUT1(맨 오른쪽) 감지 여부.
        read(3) -> OUT3 감지 여부
        전체 결과의 인덱스 i는 OUT(5-i)에 해당합니다.
        전체 채널은 순서대로 읽으며 동시 샘플링은 아닙니다.
        """
        if channel is None:
            return tuple(1 if pin.value() == self._active_level else 0
                         for pin in reversed(self._pins))
        if type(channel) is not int:
            raise TypeError("channel must be an integer from 1 to 5")
        if not 1 <= channel <= 5:
            raise ValueError("channel must be from 1 to 5")
        return 1 if self._pins[channel - 1].value() == self._active_level else 0
