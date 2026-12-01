# RigNabız – Android (APK)

Bu klasör, PC'nizdeki RigNabız panelini telefonda tam ekran açan hafif bir Android uygulamasıdır
(WebView). İlk açılışta bilgisayarın adresini (örn. `192.168.1.20:47832`) sorar ve saklar.

## APK'yı üretmenin 3 yolu

### 1) GitHub Actions (bilgisayara bir şey kurmadan)
1. Projeyi bir GitHub deposuna yükleyin.
2. **Actions → Android APK → Run workflow** deyin.
3. İş bitince **Artifacts → RigNabiz-APK** altından `app-debug.apk` dosyasını indirin.

### 2) Android Studio
1. Android Studio ▸ **Open** ▸ bu `android` klasörünü seçin.
2. Gradle senkronizasyonu bitince **Build ▸ Build APK(s)**.
3. APK: `app/build/outputs/apk/debug/app-debug.apk`

### 3) Komut satırı (JDK 17 + Android SDK + Gradle 8.9)
```
cd android
gradle assembleDebug
```

## Telefona kurulum
APK'yı telefona atın, "Bilinmeyen kaynaklardan yüklemeye izin ver" seçeneğini açıp kurun.
Telefon ve PC aynı Wi-Fi ağında olmalı; PC'de RigNabız çalışıyor olmalı.
Adres, panelin **Bağlantı** sekmesinde yazar. Adresi değiştirmek için üst çubuktaki **Sunucu** düğmesine dokunun.

## PC kapalıyken uyandırma
PC'ye ulaşılamayınca açılan bağlantı ekranında **PC'yi Uyandır** düğmesi vardır; Wake-on-LAN paketini doğrudan telefon gönderir.
MAC adresi panele bir kez bağlanınca otomatik kaydedilir (veya elle girilir).

## Notlar
- Debug imzalı APK doğrudan kurulabilir. Google Play için kendi anahtarınızla *release* imzası gerekir.
- WebView, tarayıcı bildirimlerini (Notification API) desteklemez; uyarılar ekranda, titreşim ve sesle gelir.
  Uygulama kapalıyken bildirim için panelin **Bildirimler** sekmesinden ntfy / Telegram / Discord kullanın.
- Trafik düz HTTP'dir (yerel ağ). Panel internete açılacaksa HTTPS arkasına alın.
