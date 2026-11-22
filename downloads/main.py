import bluetooth
from time import sleep_ms
from servo import Servo
from ble_library import BLESimplePeripheral

base = Servo(32, "MG995")
shoulder = Servo(33, "MG995")
elbow = Servo(25, "MG995")
gripper = Servo(26, "MG90S")

# 시작 자세: 세 관절 90도, 집게 닫힘 90도
base.write(90)
shoulder.write(90)
elbow.write(90)
gripper.write(90)

received = []
buffer = ""


def receive(text):
    # 수신이 처리보다 빨라지면 오래된 데이터를 비운다.
    if len(received) >= 32:
        received.clear()
        received.append("\n")
    received.append(text)


device = BLESimplePeripheral(bluetooth.BLE(), name=b"ESP32")
device.on_write(receive)
print("로봇팔 스튜디오: ESP32 연결 대기")

while True:
    if not device.is_connected():
        received.clear()
        buffer = ""

    elif received:
        buffer += received.pop(0)

        while "\n" in buffer:
            packet, buffer = buffer.split("\n", 1)
            packet = packet.strip()
            print("수신 데이터:", packet)

            # P베이스,어깨,팔꿈치,집게 (모두 실제 명령 각도)
            # 예: P090,090,090,180
            if len(packet) == 16 and packet[0] == "P":
                values = packet[1:].split(",")

                if len(values) == 4:
                    digits = "".join(values)
                    if (all(len(value) == 3 for value in values)
                            and all("0" <= digit <= "9" for digit in digits)):
                        b = int(values[0])
                        s = int(values[1])
                        e = int(values[2])
                        g = int(values[3])

                        if (0 <= b <= 180 and 0 <= s <= 180
                                and 0 <= e <= 180 and 90 <= g <= 180):
                            base.write(b)
                            shoulder.write(s)
                            elbow.write(e)
                            gripper.write(g)

        if len(buffer) > 1024:
            buffer = ""

    sleep_ms(20)
