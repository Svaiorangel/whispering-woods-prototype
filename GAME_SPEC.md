# GAME_SPEC.md — Fısıltı Ormanı (Whispering Woods) Vertical Slice

## 1. Oyun Özeti ve Vizyon
- **Başlık:** Fısıltı Ormanı (*Whispering Woods*)
- **Tür:** 3. şahıs (Third-Person) atmosferik keşif ve hafif platform dikey kesiti (vertical slice)
- **Estetik:** Karanlık ormanda geçen el yapımı kil / stop-motion (claymation) 3D diorama estetiği — mat kil yüzeyler, ay ışığı altındaki derin lacivert sis, sıcak kehribar fener parıltıları, ateşböcekleri ve isteğe bağlı 12 FPS stop-motion animasyon basamaklama modu.
- **Hedef Platform:** Modern masaüstü web tarayıcıları (Three.js + TypeScript + Vite).

## 2. Dikey Kesit Kapsamı
### Kapsam İçi (Olmazsa Olmaz)
1. **Tek Oynanabilir Sahne:** Yükseltili kil patika, zıplanabilir yosunlu kaya/kütük platformları, 3 farklı kil ağaç varyantıyla çevrili karanlık orman açıklığı ve ateşböceği/spor atmosferi.
2. **Karakter Hareketi (3Cs):**
   - `WASD` / Ok tuşları: kamera yönüne göre akıcı hareket
   - `Shift`: koşma (hız artışı + `Running` Mixamo klibine yumuşak geçiş)
   - `Space`: yerçekimli zıplama (**100 ms Coyote Time**, **120 ms Input Buffering**, platform üstüne çıkma)
   - Ağaç gövdeleri, kayalar, NPC'ler ve orman sınırında takılmadan kayan dairesel/AABB çarpışma.
   - Mixamo iskeletli `clay_boy.glb` (`Walking` + `Running`) + prosedürel stop-motion idle/jump pozları + 12 FPS stepped stop-motion animasyon seçeneği.
3. **Kamera Takibi:**
   - Kare hızından bağımsız üstel sönümlemeli (`1 - exp(-lambda * dt)`) üçüncü şahıs takip kamerası.
   - Fare sürükleme (sol/sağ tuş) veya `Q`/`R` ile yatay orbit dönüşü, fare tekerleği ile yakınlaştırma, zemin altına inmeyi engelleyen yükseklik koruması.
4. **İlk Etkileşim Mekaniği (`E`):**
   - **3 Fısıltı Feneri (Whispering Lanterns):** Başlangıçta sönük (soğuk mavi hayalet parıltı). Oyuncu menzile girdiğinde zemin halkası + HUD `[E] Feneri Yak` görünür. `E` tuşuna basıldığında fener `unlit` → `lit` durumuna geçer, sıcak kehribar ışık açılır, ormanın sisi kademeli olarak aralanır, ateşböcekleri güçlenir ve sayaç `X / 3` artar.
   - **3 Orman Karakteri (Etkileşimli NPC):**
     - **Fener Bekçisi (`lantern_keeper.glb`):** Patika girişinde elinde sıcak fenerle oyuncuyu yönlendirir.
     - **Orman Tilkisi (`woodland_fox.glb`):** İkinci fener yakınında zıplayarak oyuncuyu selamlar ve yüksek kayadaki fenere işaret eder.
     - **Atkılı Canavar (`scarf_monster.glb`):** Kuzey açıklıkta bekler; tüm fenerler yanmadan önce karanlıktan ürperir, 3/3 fener yakıldığında sevinçle zıplar ve dikey kesit hedefine ulaşılır.
5. **Temiz HUD ve Menü:**
   - Açılış ekranı (Başlat, Kontroller, Stop-Motion 12 FPS toggle).
   - Olay güdümlü (event-driven, zero-tick DOM) oynanış HUD'u: Fener sayacı (`0/3`), bağlamsal `[E]` istemi, durum göstergesi, diyalog/olay bildirim bandı.
   - `ESC` duraklatma menüsü (Devam Et, Yeniden Başlat, Stop-Motion 12 FPS, Kamera Hassasiyeti).

### Kapsam Dışı (Kesinlikle Eklenmeyecek)
- Çok oyunculu ağ kodu
- Karmaşık envanter / eşya üretimi
- Harici ses motoru / Wwise / FMOD entegrasyonu
- Ek seviyeler veya dünya haritası geçişleri

## 3. Teknik ve Performans Standartları
- **Modüler Mimari:** `math/`, `assets/`, `world/`, `player/`, `interaction/`, `ui/`, `engine/` ayrımı.
- **Sıcak Döngüde Sıfır Tahsisat:** `update(dt)` döngülerinde `new Vector3/Quaternion/Matrix4` veya per-frame DOM manipülasyonu yasaktır.
- **Varlık Yönetimi:** Yalnızca `public/models/manifest.json` içindeki yerel `.glb` dosyaları yüklenir; eksik modeller prosedürel ilkel geometri fallback'i ile güvenle karşılanır ve manifestte açıkça işaretlenir.
- **Kabul Kriterleri:**
  1. `npx tsc --noEmit` ve `npm run build` → 0 hata.
  2. Tarayıcıda 0 `console.error` ve 0 `pageerror`.
  3. Hareket, yerçekimi/zıplama, çarpışma ve `E` etkileşim durum değişimleri doğrulanmış.
  4. Akıcı kare süresi, optimize edilmiş `.glb` varlıkları, sonsuz döngü yok.
