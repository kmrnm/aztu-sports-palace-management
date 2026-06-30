#include <SPI.h>
#include <MFRC522.h>

// RC522 wiring for Arduino UNO/Nano:
// SDA/SS -> D10
// SCK    -> D13
// MOSI   -> D11
// MISO   -> D12
// RST    -> D9
// 3.3V   -> 3.3V
// GND    -> GND

#define SS_PIN 10
#define RST_PIN 9

MFRC522 rfid(SS_PIN, RST_PIN);

String uidToString(MFRC522::Uid uid) {
  String text = "";
  for (byte i = 0; i < uid.size; i++) {
    if (uid.uidByte[i] < 0x10) text += "0";
    text += String(uid.uidByte[i], HEX);
    if (i < uid.size - 1) text += " ";
  }
  text.toUpperCase();
  return text;
}

void setup() {
  Serial.begin(9600);
  while (!Serial) { ; }
  SPI.begin();
  rfid.PCD_Init();
  Serial.println("RFID_READY");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial()) return;

  String uid = uidToString(rfid.uid);
  Serial.print("UID:");
  Serial.println(uid);

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(900);
}
