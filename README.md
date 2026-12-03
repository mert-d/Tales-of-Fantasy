# Tales of Fantasy — Gerçek Dünya Zombi Savunma Roguelite

*Zombies Aren't Real* ilhamlı, gerçek dünya şehir haritalarında geçen fantastik zombi savunma roguelite oyunu.

## Özellikler
- **Gerçek Dünya Şehirleri (OpenStreetMap):** Nominatim + Overpass API ile dünyadaki herhangi bir şehir/semti canlı yükle (binalar, sokaklar, nehirler, parklar ve köprüler).
- **4 Hazır Çevrimdışı Şehir + Rekor Kaydı:** *İstanbul (Haliç & Tarihi Yarımada)*, *Venedik (Büyük Kanal & 5 Köprü)*, *Manhattan (Midtown Izgara)* ve *Tokyo (Shibuya Kavşağı & Nehir)*.
- **Zırhlı Tahliye Konvoyları & Rünik Mayınlar:** Sıkışan sivilleri sokaklardan toplayıp Kutsal Sığınağa taşıyan (teslimat başına +3◆ Altın) zırhlı konvoylar ve köprü/sokaklara kurulan patlayıcı Rünik Mayınlar.
- **5 Fantastik Kule + Sv.3 Usta Yükseltme + Elemental Kombolar:** *Elf Okçu, Ateş Büyücü, Buz Büyücü, Yıldırım Kulesi, Kutsal Mancınık* + mobil *Şövalyeler*. **Buz + Ateş = Buz Kırılması**, **Buz + Yıldırım = İletkenlik Kombo!**
- **Dinamik Zombi Mutasyonu:** Sabit boss yerine savaş içinde beslenen, duvar döven veya büyü altında hayatta kalan zombiler canlı olarak **Gölge Avcısı**, **Kan Azmanı** ve **Veba Anası** mutasyonlarına evrimleşir.
- **Yıkılabilir Köprüler & Karantina Zaferi:** Güneş Meteoru ile köprüleri yıkıp adaları karantinaya al.
- **Kalıcı Ruh Kristali Yetenek Ağacı (`✧`) & 3 Komutan:** Her run sonunda kazanılan Ruh Kristalleri ile 8 kalıcı yetenek yükseltmesi + *Normal / Hardcore / Sandbox* modları.
- **Senaryo & Harita Editörü (`✎`):** Salgın noktaları, binalar, köprüler ve su ekleyip kaldır; özel haritanı JSON olarak dışa/içe aktar.

## Çalıştırma
```bash
python3 -m http.server 8080
```
Tarayıcıda `http://localhost:8080` adresini aç.
