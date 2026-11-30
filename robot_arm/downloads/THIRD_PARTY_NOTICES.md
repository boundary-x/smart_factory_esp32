# 원본 코드 출처 확인

원본별 출처와 배포 고지입니다.
원본 파일에 포함된 주석은 유지했습니다.

- VL53L0X.py: 사용자 제공 원본 https://github.com/uceeatz/VL53L0X .
  확인한 저장소에 LICENSE 파일이 없고 GitHub 라이선스 API도 404를 반환했습니다.
  배포자가 2026-09-27 재배포 허락을 받았음을 확인했습니다.
  이 확인은 별도의 포괄적 오픈소스 라이선스 부여를 뜻하지 않습니다.
- ssd1306.py: 사용자 제공 문서 https://docs.micropython.org/en/latest/esp8266/tutorial/ssd1306.html .
  MicroPython 공식 드라이버 https://github.com/micropython/micropython-lib/tree/master/micropython/drivers/display/ssd1306 .
  관련 MIT 고지를 LICENSES에 포함했습니다. 사용자 파일과 일치하는 원본 버전 확인은 남아 있습니다.
- ble_library.py: 사용자 폴더의 BLE UART 구현. 아래 공식 예제와 유사한 코드가 있습니다.
  https://github.com/micropython/micropython/blob/master/examples/bluetooth/ble_simple_peripheral.py
  https://github.com/micropython/micropython/blob/master/examples/bluetooth/ble_advertising.py
  관련 MIT 고지를 LICENSES에 포함했습니다. 정확한 유입 경로는 확인 대기입니다.
- motor.py, servo.py, line.py: 이 작업에서 작성한 라이브러리. 이 패키지에 함께 배포합니다.

패키지 전체에 일괄적인 오픈소스 라이선스를 지정하지 않았습니다.
