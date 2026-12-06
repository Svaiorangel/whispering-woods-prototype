# LEARNED.md — Kritik Teknik Bulgular ve Çözümler

Bu dosya proje geliştirme ve doğrulama sırasında karşılaşılan gerçek kök nedenleri ve kalıcı çözümleri kaydeder.

## 1. Ham Meshy / Mixamo GLB Varlıklarının WebGL Poligon ve Doku Bütçesi
- **Bulgu:** Kullanıcının Meshy ve Google Drive üzerindeki ham `.glb` çıktıları yüksek yoğunluklu heykel ağları ve 4K–8K sıkıştırılmamış dokular içeriyor (`clay_tree_c.glb`: 110 MB / 2.44M tris, `clay_tree_b.glb`: 65.5 MB / 1.05M tris, `lantern_keeper.glb`: 78.7 MB / 857k tris, `clay_boy` animated: 32.6 MB / 289k tris).
- **Kök Neden:** Ham heykel mesh'leri doğrudan Three.js'e yüklendiğinde hem indirme/parse süresi aşırı uzuyor hem de özellikle yazılım WebGL veya dizüstü GPU'larda kare bütçesi çöküyor.
- **Çözüm:** `scripts/optimize-models.mjs` ile `@gltf-transform` + `meshoptimizer` (`simplify`) + `sharp` kullanılarak tüm modeller `<= 1024px` JPEG/WebP dokulara ve gerçek zamanlı oyun üçgen bütçesine indirgenerek `public/models/` altına alındı; `clay_boy.glb` üzerindeki Mixamo iskeleti ve `Walking`/`Running` animasyon klipleri eksiksiz korundu.
