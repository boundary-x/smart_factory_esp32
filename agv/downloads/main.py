# 자동차 스튜디오용 main.py
# 압축 파일의 모든 .py 파일을 ESP32에 함께 저장하세요.
from car_runtime import Car
from time import sleep_ms

car = Car()

# 센서 판단, 블루투스 수신, 모터 제어를 계속 반복합니다.
try:
    while True:
        car.tick()
        sleep_ms(20)
finally:
    # Thonny에서 중지하거나 오류가 발생해도 모터 출력을 끕니다.
    car.stop()
