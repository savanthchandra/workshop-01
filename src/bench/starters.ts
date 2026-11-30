import type { Project, Wire } from './types'

const now = '2026-11-30T00:00:00.000Z'
let w = 0
const W = (a: string, ap: string, b: string, bp: string): Wire => ({
  id: `sw${++w}`,
  from: { node: a, pin: ap },
  to: { node: b, pin: bp },
})
const B = 'board'

const parking: Project = {
  id: 'p-parking',
  name: 'Parking sensor',
  idea: 'Ultrasonic sensor + buzzer that beeps faster as something gets closer, like a car reversing sensor.',
  stage: 'idea',
  placed: [
    { uid: 'us', partId: 'k25', x: 170, y: 520 },
    { uid: 'bz', partId: 'k08', x: 600, y: 560 },
  ],
  wires: [
    W('us', 'VCC', B, '5V'),
    W('us', 'GND', B, 'GND.2'),
    W('us', 'TRIG', B, '9'),
    W('us', 'ECHO', B, '10'),
    W('bz', 'S', B, '8'),
    W('bz', '-', B, 'GND.3'),
  ],
  code: `// Parking sensor: beeps faster as an object gets closer
const int TRIG = 9;
const int ECHO = 10;
const int BUZZER = 8;

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZER, OUTPUT);
  Serial.begin(9600);
}

long readCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);       // 10 µs pulse starts a measurement
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);
  return us == 0 ? 999 : us / 58; // sound: ~58 µs per cm, there and back
}

void loop() {
  long cm = readCm();
  Serial.print(cm);
  Serial.println(" cm");

  if (cm < 5) {                   // very close: solid tone
    tone(BUZZER, 2000);
    delay(100);
  } else if (cm < 100) {          // closer = shorter gap between beeps
    tone(BUZZER, 2000, 60);
    delay(map(cm, 5, 100, 80, 600));
  } else {
    noTone(BUZZER);
    delay(200);
  }
}
`,
  wokwiUrl: '',
  created: now,
  updated: now,
}

const climate: Project = {
  id: 'p-climate',
  name: 'Climate logger',
  idea: 'Log hostel room temperature and humidity to an SD card every 5 seconds, as a CSV I can graph later.',
  stage: 'idea',
  placed: [
    { uid: 'dht', partId: 'k24', x: 90, y: 540 },
    { uid: 'sd', partId: 'k45', x: 520, y: 540 },
  ],
  wires: [
    W('dht', 'S', B, '2'),
    W('dht', '+', B, '5V'),
    W('dht', '-', B, 'GND.2'),
    W('sd', 'CS', B, '4'),
    W('sd', 'SCK', B, '13'),
    W('sd', 'MOSI', B, '11'),
    W('sd', 'MISO', B, '12'),
    W('sd', 'VCC', B, '5V'),
    W('sd', 'GND', B, 'GND.3'),
  ],
  code: `// Climate logger: temperature + humidity to SD card every 5 s
#include <SPI.h>
#include <SD.h>
#include <DHT.h>

#define DHTPIN 2
#define DHTTYPE DHT11
const int SD_CS = 4;

DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(9600);
  dht.begin();
  if (!SD.begin(SD_CS)) {
    Serial.println("SD card failed");
    while (true) {}
  }
  File f = SD.open("climate.csv", FILE_WRITE);
  if (f) {
    f.println("ms,temp_c,humidity");
    f.close();
  }
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (isnan(t) || isnan(h)) {
    Serial.println("DHT read failed");
    delay(2000);
    return;
  }

  File f = SD.open("climate.csv", FILE_WRITE);
  if (f) {
    f.print(millis()); f.print(',');
    f.print(t);        f.print(',');
    f.println(h);
    f.close();
  }

  Serial.print(t); Serial.print(" C   ");
  Serial.print(h); Serial.println(" %");
  delay(5000);
}
`,
  wokwiUrl: '',
  created: now,
  updated: now,
}

const irRemote: Project = {
  id: 'p-ir',
  name: 'IR colour remote',
  idea: 'Change an RGB LED colour with any TV remote. First learn the button codes from the Serial Monitor.',
  stage: 'idea',
  placed: [
    { uid: 'ir', partId: 'k26', x: 100, y: 540 },
    { uid: 'rgb', partId: 'k01', x: 540, y: 540 },
  ],
  wires: [
    W('ir', 'S', B, '2'),
    W('ir', '+', B, '5V'),
    W('ir', '-', B, 'GND.2'),
    W('rgb', 'R', B, '9'),
    W('rgb', 'G', B, '10'),
    W('rgb', 'B', B, '6'),
    W('rgb', '-', B, 'GND.3'),
  ],
  code: `// IR colour remote: TV remote buttons change the RGB LED colour
// Needs the IRremote library (v4+).
#include <IRremote.hpp>

const int IR_PIN = 2;
const int R = 9, G = 10, B = 6;   // PWM pins

void setColor(int r, int g, int b) {
  analogWrite(R, r);
  analogWrite(G, g);
  analogWrite(B, b);
}

void setup() {
  Serial.begin(9600);
  IrReceiver.begin(IR_PIN);
  pinMode(R, OUTPUT);
  pinMode(G, OUTPUT);
  pinMode(B, OUTPUT);
  setColor(0, 0, 0);
}

void loop() {
  if (IrReceiver.decode()) {
    uint8_t cmd = IrReceiver.decodedIRData.command;
    Serial.print("Button code: 0x");
    Serial.println(cmd, HEX);      // press buttons, note the codes, edit below

    switch (cmd) {
      case 0x0C: setColor(255, 0, 0);     break;  // red
      case 0x18: setColor(0, 255, 0);     break;  // green
      case 0x5E: setColor(0, 0, 255);     break;  // blue
      case 0x08: setColor(255, 255, 255); break;  // white
      case 0x1C: setColor(0, 0, 0);       break;  // off
    }
    IrReceiver.resume();
  }
}
`,
  wokwiUrl: '',
  created: now,
  updated: now,
}

const blink: Project = {
  id: 'p-blink',
  name: 'Blink + button',
  idea: 'The classic first circuit: each button press toggles the LED on or off.',
  stage: 'idea',
  placed: [
    { uid: 'btn', partId: 'k10', x: 140, y: 540 },
    { uid: 'led', partId: 'k01', x: 540, y: 540 },
  ],
  wires: [
    W('btn', 'S', B, '2'),
    W('btn', '-', B, 'GND.2'),
    W('led', 'R', B, '9'),
    W('led', '-', B, 'GND.3'),
  ],
  code: `// Blink + button: each press toggles the LED
const int BUTTON = 2;
const int LED = 9;

bool ledOn = false;
bool lastState = HIGH;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);  // reads LOW while pressed
  pinMode(LED, OUTPUT);
}

void loop() {
  bool now = digitalRead(BUTTON);
  if (lastState == HIGH && now == LOW) {   // just pressed
    ledOn = !ledOn;
    digitalWrite(LED, ledOn);
    delay(30);                             // simple debounce
  }
  lastState = now;
}
`,
  wokwiUrl: '',
  created: now,
  updated: now,
}

export const STARTERS: Project[] = [parking, climate, irRemote, blink]
