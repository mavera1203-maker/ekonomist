# Bütçem

Gelir, gider, bütçe, ödeme takvimi, borç, alacak ve yatırım takibi için Türkçe bir web uygulaması. Telefonun ana ekranına uygulama olarak eklenebilir (PWA). Android, iPhone/iPad ve masaüstü tarayıcılarda çalışır.

- Yapımcı / geliştirici / sahibi: bkz. `uygulama-bilgisi.js`
- © 2026. Tüm hakları saklıdır.

## Kayıtlar nerede saklanır?

Kayıtlar yalnızca kullanıcının kendi cihazındaki tarayıcı deposunda tutulur. Hiçbir sunucuya gönderilmez, cihazlar arasında eşitlenmez. Bu depo herkese açık olsa da içinde kimsenin kişisel kaydı bulunmaz. Başka bir cihaza geçmek için: **Ayarlar › Yedek indir (JSON)**, yeni cihazda **Ayarlar › Yedekten geri yükle**.

Banka şifresi, kart numarası, kart PIN’i ve internet bankacılığı bilgileri hiçbir alanda istenmez ve saklanmaz.

## GitHub Pages ile yayınlama

1. `uygulama-bilgisi.js` dosyasında `[AD SOYAD]` yazan yerlere adınızı girin. Yayın adresini öğrendikten sonra `adres` alanına yazın (paylaş düğmesi bu adresi kullanır).
2. GitHub’da yeni bir depo açın (örnek ad: `kisisel-finans`). Depo **Public** olmalı; ücretsiz hesaplarda GitHub Pages yalnızca herkese açık depolarda çalışır.
3. Bu klasördeki bütün dosyaları deponun ana dizinine yükleyin (bu depoda zaten yüklü) (**Add file › Upload files**). `.nojekyll` dosyası da yüklenmeli.
4. Depoda **Settings › Pages** bölümüne gidin. **Source: Deploy from a branch**, **Branch: main**, klasör **/(root)** seçip **Save**’e basın.
5. 1–2 dakika sonra adres görünür: `https://mavera1203-maker.github.io/ekonomist/`. GitHub Pages bu adresi otomatik olarak HTTPS ile sunar (**Enforce HTTPS** işaretli kalsın).

## Güncelleme yayınlarken

Dosyaları değiştirdikten sonra `sw.js` içindeki `SURUM` değerini artırın (örn. `kf-v1.0.1`). Böylece telefona eklenmiş uygulamalar yeni sürümü alır.

## Dosyalar

| Dosya | Görevi |
|---|---|
| `index.html` | Sayfa, stiller, PWA etiketleri |
| `core.js` | Hesap motoru (kuruş hassasiyetinde para, vergi, bütçe, tahmin) |
| `app.js`, `moduller.js`, `premium.js` | Ekranlar ve özellikler |
| `pwa.js` | Ana ekrana ekleme, paylaşma, Hakkında, çevrimdışı çalışma |
| `uygulama-bilgisi.js` | Uygulama adı, yapımcı ve telif bilgileri (tek yerden) |
| `manifest.webmanifest`, `sw.js`, `icons/` | PWA dosyaları |
| `fonts/` | PDF raporlarında Türkçe karakterler için yazı tipi |
| `tests.js` | Hesap kuralı testleri: `node tests.js` |

## claude.ai sürümüyle farklar

Fiş ve bordro okuma, asistan ve internetten fiyat güncelleme Claude ile çalışır; bu yüzden GitHub Pages sürümünde gizlidir. Bu bilgiler elle girilebilir. Diğer bütün özellikler aynıdır.
