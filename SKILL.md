---
name: whispering-woods-vertical-slice
description: Engineering and asset guidelines for the Whispering Woods stop-motion 3D web prototype (Three.js + Vite + TypeScript + Meshy clay GLBs).
---

# Whispering Woods — Proje Geliştirme Kuralları (SKILL.md)

## 1. Varlık ve Model Hijyeni
- Tüm 3D modeller `public/models/` altında tutulur ve `public/models/manifest.json` üzerinden okunur.
- Kod içinde uydurma veya harici URL model yolu yazılmaz.
- Ham Meshy / Mixamo `.glb` çıktıları doğrudan tarayıcıya konulmaz; önce `scripts/optimize-models.mjs` ile:
  - Dokular en fazla `1024x1024` çözünürlüğe ve web-dostu JPEG/WebP formatına indirgenir.
  - Aşırı üçgen sayıları (100k–2.4M tris) `meshoptimizer` (`simplify`) ile oyun-hazır poligon bütçesine (`6k–22k` tris) düşürülür.
  - Yükleme sırasında alt-merkez (`bottom_center`, `minY = 0`) hizalaması ve hedef metrik yükseklik (`targetHeight`) deterministik olarak uygulanır.
- Eksik olan fener direği, kaya basamağı ve kütük platformları gibi objeler için temiz prosedürel kil/ilkel geometri kullanılır ve `manifest.json` içinde `"type": "placeholder_primitive"` olarak işaretlenir.

## 2. 3Cs ve Kare Hızından Bağımsız Matematik
- Kamera takibi, hızlanma ve karakter dönüşünde asla `lerp(a, b, speed * dt)` kullanılmaz; `src/math/damping.ts` içindeki `damp` / `dampAngle` (`1 - Math.exp(-lambda * dt)`) kullanılır.
- Zıplama hissi için milisaniye tabanlı `COYOTE_TIME_S = 0.10` ve `JUMP_BUFFER_S = 0.12` zorunludur.
- `dt` değeri sekme değişimlerinde fizik patlamasını önlemek için en fazla `0.05` saniyeye kırpılır.

## 3. Performans ve Sıfır Tahsisat Disiplini
- `update(dt)` sıcak döngülerinde `new THREE.Vector3()`, `new THREE.Quaternion()` veya per-frame dizi/obje üretimi yapılmaz; modül/sınıf düzeyinde ön-tahsisli `_scratch` vektörleri kullanılır.
- HUD güncellemeleri yalnızca durum gerçekten değiştiğinde (dirty-check / event-driven) DOM'a yazılır.

## 4. Doğrulama Kapısı
Her büyük değişiklikten sonra sırasıyla doğrulanır:
1. `npm run typecheck` (0 hata)
2. `npm test` (tüm birim testler yeşil)
3. `npm run build` (0 hata)
4. Canlı tarayıcı doğrulaması (0 `console.error`, 0 `pageerror`, mekanik testleri + görsel ekran görüntüsü incelemesi).
