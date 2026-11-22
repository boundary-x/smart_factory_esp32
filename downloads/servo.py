"""ESP32 Maker ESP32 PRO servo control, with Arduino-style method names.

For positional MG995 / MG90S servos. Board servo GPIOs: 25, 26, 32, 33.
50 Hz PWM; MG995: 500..2500 us, MG90S: 500..2100 us.
Actual travel depends on the servo; logical 0..180 is not a travel guarantee.
Use attach(pin, min_us, max_us) to calibrate endpoints for your specific unit.
Requires MicroPython machine.PWM.duty_u16().
"""
from machine import Pin, PWM

MG995 = "MG995"
MG90S = "MG90S"

# User setup profiles, not universal model specs.
# MG90S minimum confirmed at 500 us; maximum retains the previous setting.
_PROFILES = {MG995: (500, 2500), MG90S: (500, 2100)}


class Servo:
    _used_pins = set()

    def __init__(self, pin=None, model=MG995, min_us=None, max_us=None):
        """Servo(25, 'MG995') or Servo(26, 'MG90S').

        Optional per-unit pulse limits override the model profile.
        Specifying pin starts PWM immediately; Servo() remains supported.
        """
        if not isinstance(model, str) or model.upper() not in _PROFILES:
            raise ValueError("model must be MG995 or MG90S")
        self.model = model.upper()
        profile_min, profile_max = _PROFILES[self.model]
        min_us = profile_min if min_us is None else min_us
        max_us = profile_max if max_us is None else max_us
        self._check_limits(min_us, max_us)
        self._pwm = None
        self._pin = None
        self._pin_number = None
        self._min_us = min_us
        self._max_us = max_us
        self._pulse_us = (min_us + max_us + 1) // 2
        if pin is not None:
            self.attach(pin)

    @staticmethod
    def _check_limits(min_us, max_us):
        if type(min_us) is not int or type(max_us) is not int:
            raise TypeError("Pulse limits must be integer microseconds")
        if not 500 <= min_us < max_us <= 2500:
            raise ValueError("Require 500 <= min_us < max_us <= 2500")

    @staticmethod
    def _duty(pulse_us):
        # 50 Hz = 20000 us; convert pulse width to a rounded 16-bit ratio.
        return (pulse_us * 65535 + 10000) // 20000

    def attach(self, pin, min_us=None, max_us=None):
        """Attach to GPIO 25/26/32/33 and output the stored command immediately.

        Omitted limits retain the selected profile/per-unit settings.
        New objects start at the midpoint. Explicit limits must satisfy
        500 <= min_us < max_us <= 2500 (us); choose limits your servo supports.
        Returns None. No Arduino timer/channel identifier is returned.
        """
        if type(pin) is not int or pin not in (25, 26, 32, 33):
            raise ValueError("Use a board servo GPIO: 25, 26, 32 or 33")
        min_us = self._min_us if min_us is None else min_us
        max_us = self._max_us if max_us is None else max_us
        self._check_limits(min_us, max_us)
        if pin in Servo._used_pins and pin != self._pin_number:
            raise ValueError("This servo GPIO is already attached")
        # Validate first, then release any previous attachment.
        self.detach()
        self._min_us = min_us
        self._max_us = max_us
        self._pulse_us = max(min_us, min(max_us, self._pulse_us))
        self._pin = Pin(pin, Pin.OUT, value=0)
        self._pin_number = pin
        try:
            self._pwm = PWM(self._pin, freq=50,
                            duty_u16=self._duty(self._pulse_us))
        except BaseException:
            self.detach()
            raise
        Servo._used_pins.add(pin)

    def write(self, angle):
        """Command logical angle 0..180 degrees, clamped to that range.

        Returns immediately; allow time for mechanical movement.
        Before attach(), only stores the command. Always interprets input as degrees.
        """
        if type(angle) not in (int, float):
            raise TypeError("angle must be a number")
        if angle != angle or angle == float("inf") or angle == -float("inf"):
            raise ValueError("angle must be finite")
        angle = max(0, min(180, angle))
        pulse = self._min_us + int((self._max_us - self._min_us) * angle / 180 + 0.5)
        self.writeMicroseconds(pulse)

    def writeMicroseconds(self, us):
        """Command a pulse width, clamped to the attach() limits."""
        if type(us) is not int:
            raise TypeError("us must be an integer")
        pulse = max(self._min_us, min(self._max_us, us))
        if self._pwm is not None:
            self._pwm.duty_u16(self._duty(pulse))
        self._pulse_us = pulse

    def read(self):
        """Return the stored command as an integer angle, NOT measured position."""
        return int((self._pulse_us - self._min_us) * 180 /
                   (self._max_us - self._min_us) + 0.5)

    def readMicroseconds(self):
        """Return the last commanded pulse width in microseconds."""
        return self._pulse_us

    def attached(self):
        """Return True if this object owns an active PWM output."""
        return self._pwm is not None

    def detach(self):
        """Release PWM, set signal LOW, and retain the last command.

        Stops control pulses; does not disconnect servo power or guarantee holding.
        Calling detach() more than once is allowed.
        """
        pwm, pin, number = self._pwm, self._pin, self._pin_number
        self._pwm = None
        self._pin = None
        self._pin_number = None
        try:
            if pwm is not None:
                pwm.deinit()
        finally:
            try:
                if pin is not None:
                    pin.init(Pin.OUT, value=0)
            finally:
                if number is not None:
                    Servo._used_pins.discard(number)
