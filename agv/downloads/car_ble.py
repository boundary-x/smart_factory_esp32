"""자동차 전용 BLE UART. 기존 ble_library.py를 덮어쓰지 않습니다."""
import bluetooth


class CarBLE:
    def __init__(self):
        self.ble = bluetooth.BLE()
        self.ble.active(True)
        self.connections = set()
        self.queue = []
        self.overflow = False
        self.disconnected = False
        uuid = bluetooth.UUID
        service = (uuid("6e400001-b5a3-f393-e0a9-e50e24dcca9e"), (
            (uuid("6e400003-b5a3-f393-e0a9-e50e24dcca9e"), 0x12),
            (uuid("6e400002-b5a3-f393-e0a9-e50e24dcca9e"), 0x0C)))
        ((self.tx, self.rx),) = self.ble.gatts_register_services((service,))
        self.ble.gatts_set_buffer(self.rx, 128, True)
        self.ble.irq(self.irq)
        self.advertise()

    def advertise(self):
        # flags + 이름 + 128비트 UART 서비스 = 30바이트
        name = b"ESP_CAR"
        service = bytes(bluetooth.UUID("6e400001-b5a3-f393-e0a9-e50e24dcca9e"))
        self.ble.gap_advertise(250000, adv_data=b"\x02\x01\x06" + bytes((len(name)+1, 9)) + name + b"\x11\x07" + service)

    def irq(self, event, data):
        if event == 1:
            self.connections.add(data[0])
        elif event == 2:
            self.connections.discard(data[0])
            self.disconnected = True
            self.advertise()
        elif event == 3 and data[1] == self.rx:
            value = self.ble.gatts_read(self.rx)
            if len(self.queue) >= 16:
                self.overflow = True
            else:
                self.queue.append(value)

    def connected(self):
        return bool(self.connections)

    def send(self, text):
        for handle in tuple(self.connections):
            try:
                self.ble.gatts_notify(handle, self.tx, text.encode())
            except OSError:
                pass
