# Konum Alarmı

Haritada bir hedef seç, bir yarıçap belirle (ör. 50 m). Telefon o çembere girdiğinde yüksek sesli
alarm çalar. Serviste ya da otobüste uyurken durağı kaçırmamak için.

## Özellikler

- Haritaya dokunarak veya adres arayarak hedef seçme, işareti sürükleyerek ince ayar
- 30 m ile 3 km arası yarıçap (kaydırıcı + 50 / 100 / 200 / 500 / 1000 m kısayolları)
- Arka planda konum takibi (telefon kilitliyken de çalışır)
- Çembere girince: tam ekran bilet, döngüde çalan ses, titreşim, ekranı uyanık tutma
- Uygulama askıdaysa: alarm kanalı üzerinden 30 sn arayla tekrar eden sesli bildirimler
- Kaydedilmiş alarmlar listesi: aç/kapat, düzenle, ••• menüsünden ya da sağa kaydırarak yıldızla, sil (geri alınabilir), canlı uzaklık
- Geçerli bilette kalan uzaklık ve hedefe yaklaştıkça yolda ilerleyen otobüs; "Yolculuğu dene" bunu yola
  çıkmadan gösterir, sonunda alarmı da çalar
- Sağ üstteki "i" ile iki sayfayı da anlatan 9 adımlı tanıtım turu
- "Alarmı dene" tuşu ile alarmı anında test etme

Alarm bir kez çaldıktan sonra kendini kapatır; listeden tekrar açabilirsin.

## Görünüm: bilet koçanı

Uygulama açılırken küçük bir bilet rotayı izler, sonuna pin düşer, oradan büyüyen daire ekranı kaplar
ve listenin ögeleri tek tek zıplayarak gelir. Ekrana dokununca atlanır, alarm çalıyorsa hiç oynamaz.
Uygulama kapanmadan arka plandan dönülürse rota atlanır, daire ve ögeler aynı hareketle gelir.

Her alarm bir bilet. Yeni bilet yazıcıdan çıkar gibi gelir, kaydederken makasla kesilir, alarm çalınca
koçana dokunarak ya da onu aşağı çekerek durdurulur. Bilet sağa kaydırılınca Sil ve Yıldızla açılır, daha çok çekilince yırtılır. Animasyonlar `react-native-reanimated` ile yapılır ve telefonda "Hareketi
azalt" açıksa kapanır.

## Demo modu

Demo modu anahtarı ve "Yolculuğu dene" yalnızca deneme sürümlerinde görünür. Mağaza sürümü
`EXPO_PUBLIC_STORE=1` ile derlenir (`eas.json` içindeki `production`) ve ikisi de gizlenir. Mağaza sürümüne
güncelleme yollarken de aynı değişken verilmelidir.

Bilet listesinin altındaki anahtar. Açıkken konum sadece uygulama ekranı açıkken takip
edilir, arka plan izni istenmez ve ekran kendiliğinden kapanmaz. Expo Go arka plan konumunu
desteklemediği için Expo Go'da demo modu her zaman açıktır. Development build'de kapatınca gerçek
arka plan takibine geçer.

## Windows'ta çalıştırma (PowerShell)

```powershell
cd C:\Users\Win11\Downloads\konum-alarmi
npm install
npx expo start
```

- Telefon ve bilgisayar aynı Wi-Fi'da olmalı. QR kodu iPhone'da Kamera ile, Android'de Expo Go ile okut.
- Aynı ağda değilseniz ya da bağlanmıyorsa: `npx expo start --tunnel`
- PowerShell "running scripts is disabled" derse `npx.cmd expo start` yaz ya da bir kez
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` çalıştır.
- Güncelleme sonrası eski kod gelirse önbelleği temizle: `npx expo start -c`

## Neden işletim sisteminin geofence API'si değil?

Android ve iOS'un hazır geofence'i 100-200 m altındaki çemberlerde güvenilir değil ve tetiklenmesi
dakikalarca gecikebiliyor. Uygulama bunun yerine arka planda sürekli konum alıyor (yaklaşık 15 m'de
bir) ve mesafeyi kendisi hesaplıyor (`src/tracking.ts`). Bu yüzden pil tüketimi biraz daha yüksek;
aktif alarm kalmayınca takip otomatik kapanır.

## Kurulum

```bash
npm install
```

### 1) Hızlı deneme: Expo Go

```bash
npx expo start
```

Telefona Expo Go'yu kur, QR kodu okut. Harita, nokta/yarıçap seçimi, liste ve "Alarmı dene" çalışır.
**Ama arka plan konum takibi Expo Go'da çalışmaz** (Android'de hiç, iOS'ta kısıtlı). Gerçek kullanım
için development build gerekir.

### 2) Gerçek kullanım: development build

Android (önerilen, en kolayı):

1. [Google Cloud Console](https://console.cloud.google.com/)'da "Maps SDK for Android"i aç, bir API
   anahtarı oluştur ve `app.json` içindeki `GOOGLE_MAPS_ANDROID_API_KEY_BURAYA` yerine yaz.
2. Bulutta derle (bilgisayarda Android Studio gerekmez):
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest build --profile development --platform android
   ```
   Çıkan APK'yı telefona kur. Ya da USB ile bağlı telefon ve Android Studio varsa:
   `npx expo run:android`
3. `npx expo start --dev-client` ile geliştirme sunucusunu aç, telefondaki uygulama bağlanır.

iOS: Mac + Xcode ile `npx expo run:ios --device` ya da ücretli Apple Developer hesabıyla
`npx eas-cli@latest build --profile development --platform ios`. iOS'ta harita Apple Maps kullanır,
API anahtarı gerekmez.

Uyanmak için şart olmayan, sadece kurulum sonrası tek seferlik ayarlar aşağıda.

## İzinler (önemli)

İlk alarmı kurarken uygulama sırayla konum ve bildirim izni ister.

**Android**
- Konum: "Uygulamayı kullanırken" yetmez, **"Her zaman izin ver"** seç (Android bunu ayrı bir
  ayarlar ekranında soruyor).
- Bildirim izni ver. Bildirim ayarlarında "Konum alarmı" kanalının sesi açık olsun.
- Ayarlar > Uygulamalar > Konum Alarmı > Pil: **"Kısıtlanmamış"** yap. Xiaomi, Huawei, Samsung gibi
  cihazlarda pil tasarrufu arka plan servisini öldürebiliyor. Bu en sık sorun kaynağıdır.
- Takip açıkken bildirim çubuğunda "Konum alarmı açık" bildirimi durur; bu servisin canlı olduğunu
  gösterir, kapatma.

**iOS**
- Konum: **"Her Zaman"** ve "Tam Konum" açık olsun.
- Bildirimlere izin ver. Odak / Rahatsız Etme modundaysan uygulamaya izin ver (bildirimler
  "Zamana Duyarlı" olarak gönderiliyor).
- iOS'ta uygulama arka plandayken ses bildirim üzerinden çalar (her biri en fazla 30 sn, 30 sn arayla
  10 kez tekrarlanır). Bildirime dokununca tam ekran alarm açılır ve ses sürekli çalar.
- Telefon sessizdeyse iOS bildirim sesini kısabilir; titreşim yine gelir. Sessizi aşan "Critical
  Alert" için Apple'dan özel izin gerekiyor, bu sürümde yok.

### Bilgisayar kapalıyken: Expo hesabına yükleme

Kod Expo hesabına yüklenir, telefon Expo Go ile oradan açar. PowerShell'de:

```
$env:EAS_NO_VCS=1                      # klasörde git yoksa gerekli
npx.cmd eas-cli@latest login
npx.cmd eas-cli@latest init            # ilk seferde projeyi hesaba bağlar
npx.cmd eas-cli@latest update --channel demo --environment preview --platform ios --message "Demo"
```

- Telefondaki Expo Go'da aynı Expo hesabı açık olmalı.
- Her kod değişikliğinden sonra yalnızca son komut yeniden çalıştırılır.
- `runtimeVersion` politikası `sdkVersion`, çünkü Expo Go yalnızca `exposdk:58.0.0` sürümünü açar. Mağaza
  ya da development build almadan önce `appVersion` yapılmalı.

### iPhone'a ücretsiz kurma (Sideloadly)

GitHub'da Actions > "iPhone dosyası" > Run workflow imzasız `konum-alarmi.ipa` üretir ve Releases'a koyar.
Sideloadly bu dosyayı ücretsiz bir Apple hesabıyla imzalayıp kurar; 7 günde bir yenilenmesi gerekir. Kurulan
uygulama `demo` kanalını dinler, yani `eas update --channel demo` ile yüklenen kod kabloya gerek kalmadan
gelir. Yeni native paket eklendiyse önce dosya yeniden derlenmeli.

## Dosya yapısı

```
index.ts                     arka plan görevini en başta tanımlar
App.tsx                      ekranlar arası geçiş, çalan alarmı yakalama
src/tracking.ts              arka plan konum görevi, mesafe kontrolü, izinler
src/alarm.ts                 bildirim kanalı, tekrar eden bildirimler, döngülü ses
src/storage.ts               AsyncStorage ile alarmların kaydı ve sırası
src/places.ts                adres ve yer araması (OpenStreetMap / Photon)
src/permissions.ts           eksik izinlerin bulunması ve uyarı metinleri
src/geo.ts                   haversine mesafe
src/theme.ts                 renkler ve yazı tipleri
src/motion.ts                animasyon eğrileri ve zamanlayıcılar
src/opening.ts               açılış hareketinin zamanları ve yolları
src/components/ui.tsx        tuş, anahtar, simge, kesik çizgi
src/components/Ticket.tsx    listedeki alarm bileti
src/components/Opening.tsx   açılıştaki rota, pin ve uygulama adı
src/components/SwipeToTear.tsx  kaydırınca açılan düğmeler ve yırtılan bilet
src/components/LiveCircle.tsx   yarıçap değişirken haritadaki çember
src/screens/MapScreen.tsx    harita, nokta ve yarıçap seçimi, adres arama
src/screens/AlarmListScreen.tsx  kaydedilmiş alarmlar
src/screens/RingingScreen.tsx    koçanı yırtılan tam ekran alarm bileti
assets/alarm.wav             alarm sesi (28 sn bip)
```

## Bilinen kısıtlar / sonraki adımlar

- Android'de kilit ekranının üstünde tam ekran açılan alarm (full-screen intent) yok; şimdilik
  bildirim + ses + titreşim. Gerekirse native modül ile eklenebilir.
- Hedefe uzakken de yüksek doğrulukla takip ediyor; uzaktayken seyrek, yaklaşınca sık konum alan
  pil dostu mod eklenebilir.
