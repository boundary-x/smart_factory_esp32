# 로봇팔 스튜디오 V2: 이동 완료 응답을 보내는 main.py
# 묶음의 모든 .py 파일을 ESP32에 함께 저장하세요.
from arm_runtime import Arm
from time import sleep_ms

arm = Arm()
while True:
    arm.tick()
    sleep_ms(1)
