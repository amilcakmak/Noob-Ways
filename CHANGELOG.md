# Değişiklik Günlüğü (Changelog)

Tüm önemli Noobs-Ways güncellemeleri bu dosyada **SemVer + tarih (`vX.Y.Z - YYYY-MM-DD`)** biçimiyle tutulur. GitHub Actions OTA yayın iş akışı en üstteki sürüm başlığını ve notlarını otomatik olarak GitHub Releases ile oyun içi güncelleme bildirimine aktarır.

## [v1.1.0 - 2027-01-01]

### Türkçe Notlar
- Canlı OTA `ota-manifest.json` paketleme hatası düzeltildi (`zipUrl`, `sha256`, `sizeBytes`, `publishedAt`, `releaseDate`, `displayVersion` artık zorunlu doğrulamadan geçiyor).
- Sürüm biçimi **SemVer + tarih** (`v1.1.0 - 2027-01-01`) olarak standartlaştırıldı; `CHANGELOG.md` ve `README.md` otomatik sürüm akışına bağlandı.
- Güncelleme paketi boyutu **~36.7 MB'tan ~15 MB civarına** düşürüldü (yinelenen ham görsel kopyaları ve kullanılmayan referans ekran görüntüleri OTA zip'inden çıkarıldı).
- Güncelleme ekranında kahramanların ters yürüme hatası düzeltildi (`-Z` yön ekseni, saldırı eğimi ve silah savurma yönleri hizalandı).
- Mobil Android WebView için `CapacitorHttp.get()` kullanılarak GitHub Releases yönlendirmelerindeki olası CORS engeli kaldırıldı.

### English Notes
- Fixed OTA `ota-manifest.json` generation so `zipUrl`, `sha256`, `sizeBytes`, `publishedAt`, `releaseDate`, and `displayVersion` are always populated and validated before publishing.
- Standardized versioning to **SemVer + date** (`v1.1.0 - 2027-01-01`) and wired `CHANGELOG.md` automatically into GitHub Releases and in-app update notes.
- Reduced OTA `dist.zip` size from **~36.7 MB to ~15 MB** by removing duplicate unbundled image copies and excluding unused reference screenshots from the release archive.
- Fixed backwards hero movement on the 3D voxel updating screen (`-Z` facing axis, attack lean, and weapon swing direction).
- Switched native Android manifest fetches to `CapacitorHttp.get()` to avoid WebView CORS issues on GitHub Releases redirects.

## [v1.0.0 - 2026-12-30]

### Türkçe Notlar
- **Yerel OTA Güncelleyici & Canlı Voxel Güncelleme Ekranı**: `@capgo/capacitor-updater` entegrasyonu, arka planda otomatik indirme, isteğe bağlı/zorunlu güncelleme akışı ve 5 biyomlu blok blok enfeksiyon geçişli 3D Minecraft tarzı chunk güncelleme sahnesi eklendi.
- **Toplu İşlem Çarpanı**: Kahraman seviye yükseltme, kahraman sandığı alma/açma ve evcil hayvan yükseltme ekranlarına `1x → 5x → 10x → 100x → Tümü` çarpan butonu ile `5'li / 10'lu / 15'li / 20'li` hızlı sandık açma butonları eklendi.
- **Zindan Ganimet Kartlarını Gizle/Göster**: Auto-Equip ayarlarına ve kart üstü kısayoluna kartları gizleyip arka planda işleme seçeneği eklendi.
- **Gelişmiş Oyun Hızı Kontrolü**: Zindan ve PvP ekranlarında `1x–999x` sürüklenebilir çubuk, aç/kapa anahtarı ve sınırsız manuel hız girişi (donma olmadan kademeli simülasyon) eklendi.
- **Android AdMob & GitHub Actions APK**: AdMob test/canlı yapılandırması, UMP onay akışı ve otomatik APK derleme iş akışı tamamlandı.

### English Notes
- **Local OTA Updater & Live Voxel Updating Screen**: Integrated `@capgo/capacitor-updater`, silent background download, optional/mandatory update flow, and a 5-biome block-by-block infection-spreading 3D voxel chunk updating screen.
- **Bulk Multiplier & Quick Box Open**: Added shared `1x → 5x → 10x → 100x → Max` cycling multiplier for hero leveling, hero boxes (buy/open), and pet upgrades, plus exact `5 / 10 / 15 / 20` quick-open hero box buttons.
- **Dungeon Loot Card Visibility Toggle**: Added hide/show dungeon loot cards option in Auto-Equip settings and card header shortcut with silent background processing.
- **Advanced Game Speed Control**: Added `1x–999x` slider, ON/OFF toggle, and unlimited manual speed input with stepped freeze-free simulation for both Dungeon and PvP.
- **Android AdMob & GitHub Actions APK**: Completed AdMob configuration, UMP consent handling, and automated APK build workflow.
