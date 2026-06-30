# AzTU Sports Palace RFID Booking + Analytics Demo

Bu prototip magistr dissertasiyasının müdafiəsi üçün hazırlanmış demo sistemdir. Sistem yalnız zal rezervasiya etmir; RFID kart vasitəsilə istifadəçi identifikasiyası, rezervasiya datası, check-in/no-show qeydi, KPI dashboard və avtomatik optimallaşdırma tövsiyələrini birləşdirir.

## Əsas ideya

RFID kart → istifadəçi tanınır → zal/saat seçilir → rezervasiya yaranır → check-in/no-show datası toplanır → menecer dashboardda istifadə səmərəliliyini görür → sistem optimallaşdırma tövsiyəsi verir.

Bu, dissertasiya mövzusu ilə birbaşa bağlıdır:

> AzTU İdman Sarayının istifadə səmərəliliyinin data əsaslı üsullarla artırılması

## Nə var?

- Student/kart ekranı: `http://localhost:3000`
- Manager panel: `http://localhost:3000/manager.html`
- Demo login: `admin / admin123`
- Demo kart UID: `DE AD BE EF`
- Lokal JSON data bazası: `data/`
- Arduino RC522 sketch: `arduino/rfid_uid_reader/rfid_uid_reader.ino`

## Yeni əlavə olunan müdafiəlik funksiyalar

### 1. KPI Dashboard

Manager paneldə avtomatik hesablanır:

- Today Reservations
- Utilization Rate
- Occupancy Rate
- Peak Hour
- Most Used Hall
- Least Used Hall
- No-show Rate
- Reschedule Count

### 2. Hall Utilization Chart

Zallar üzrə istifadə faizi bar chart kimi göstərilir. Bu, dissertasiyada istifadə etdiyiniz “zallar üzrə istifadə səmərəliliyi” yanaşmasının app daxilində prototipidir.

### 3. Peak Hour Heatmap

Saat aralıqları üzrə yüklənmə low / medium / high kimi göstərilir. Bu, səhər-günorta-axşam bölgüsü və pik saat analizinə bağlanır.

### 4. Optimization Suggestions

Sistem avtomatik tövsiyələr verir:

- Zal çox yüklənibsə alternativ saat/zala yönləndirmə
- Zal az istifadə olunursa tələbə qrupları və açıq sessiya təklifi
- Pik saat varsa cədvəl optimallaşdırılması
- No-show yüksəkdirsə limit/xatırlatma/təsdiq mexanizmi

### 5. RFID Check-in / No-show Logic

Tələbə rezervasiya yaradır. Sonra eyni kart yenidən oxudulanda sistem onu check-in kimi qeyd edə bilir. Menecer panelində statuslar görünür:

- Aktiv
- Check-in edilib
- No-show
- Ləğv edilib

## Quraşdırma

Terminalda project folderə daxil ol:

```bash
npm install
npm start
```

Sonra browserdə aç:

```text
http://localhost:3000
```

Arduino qoşulmadan test etmək üçün əsas ekrandakı “Demo: Kamran kartını oxut” düyməsini sıx.

## Demo ssenarisi

1. `http://localhost:3000` aç.
2. `http://localhost:3000/manager.html` aç və `admin / admin123` ilə daxil ol.
3. Manager paneldə “Demo datanı yüklə” düyməsini sıx. Dashboard dolacaq.
4. Student ekranında “Demo: Kamran kartını oxut” düyməsini sıx.
5. Boş zal və saat seç, rezervasiya yarat.
6. Manager paneldə yeni rezervasiyanın gəldiyini göstər.
7. Eyni kartı yenidən oxut və check-in məntiqini göstər.
8. Manager paneldə KPI-lərin, hall utilization chart-ın, heatmap-in və optimization suggestions hissəsinin dəyişdiyini göstər.

## Arduino + RC522 qoşulması

Arduino UNO/Nano üçün RC522 bağlantısı:

| RC522 pin | Arduino pin |
|---|---|
| SDA / SS | D10 |
| SCK | D13 |
| MOSI | D11 |
| MISO | D12 |
| RST | D9 |
| 3.3V | 3.3V |
| GND | GND |

Vacib: RC522 modulu adətən 3.3V ilə işləyir. 5V vermə.

Arduino IDE-də bu kitabxananı quraşdır:

- MFRC522 by GithubCommunity / miguelbalboa

Sonra `arduino/rfid_uid_reader/rfid_uid_reader.ino` faylını Arduino-ya upload et.

## Mac-da serial portu tapmaq

Arduino IDE → Tools → Port bölməsində port adını görəcəksən. Adətən belə olur:

```text
/dev/tty.usbmodemXXXX
/dev/tty.usbserial-XXXX
```

Serveri Arduino portu ilə başlad:

```bash
SERIAL_PORT=/dev/tty.usbmodemXXXX npm start
```

Əgər baud rate dəyişmək istəsən:

```bash
SERIAL_PORT=/dev/tty.usbmodemXXXX BAUD_RATE=9600 npm start
```

## Öz kart UID-ni əlavə etmək

1. Serveri serial portla başlad.
2. Kartı RC522-yə yaxınlaşdır.
3. Terminalda belə bir şey görəcəksən:

```text
UID: A1 B2 C3 D4
```

4. `data/students.json` faylında `uid` dəyərini öz kartının UID-si ilə əvəz et.

Məsələn:

```json
{
  "uid": "A1 B2 C3 D4",
  "name": "Kamran Məmmədov",
  "role": "Magistrant",
  "faculty": "Kompüter mühəndisliyi",
  "group": "Biliklərin Əldə Edilməsi Sistemləri"
}
```

## Müdafiədə demək üçün hazır mətn

Bu prototip AzTU İdman Sarayının istifadəsinin data əsaslı idarə olunması üçün konseptual model kimi hazırlanmışdır. Sistem RFID identifikasiya, real vaxtda boş saatların göstərilməsi, rezervasiya idarəetməsi, check-in/no-show izlənməsi və menecer üçün analitik dashboard funksiyalarını birləşdirir. Toplanan rezervasiya və giriş məlumatları əsasında utilization rate, occupancy rate, peak hour, no-show rate və zallar üzrə istifadə faizi kimi KPI-lər avtomatik hesablanır. Beləliklə, tətbiq yalnız rezervasiya sistemi deyil, həm də dissertasiya işində təklif olunan data əsaslı optimallaşdırma yanaşmasının praktiki nümayişidir.
