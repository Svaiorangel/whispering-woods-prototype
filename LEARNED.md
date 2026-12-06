# LEARNED.md — Kritik Teknik Bulgular ve Çözümler

Bu dosya proje geliştirme ve doğrulama sırasında karşılaşılan gerçek kök nedenleri ve kalıcı çözümleri kaydeder.

## 1. Ham Meshy / Mixamo GLB Varlıklarının WebGL Poligon ve Doku Bütçesi
- **Bulgu:** Kullanıcının Meshy ve Google Drive üzerindeki ham `.glb` çıktıları yüksek yoğunluklu heykel ağları ve 4K–8K sıkıştırılmamış dokular içeriyordu (`clay_tree_c.glb`: 115.4 MB / 2.44M tris, `clay_tree_b.glb`: 68.7 MB / 1.05M tris, `lantern_keeper.glb`: 82.6 MB / 857k tris, `clay_boy` animated: 34.2 MB / 289k tris; toplam ~504 MB).
- **Kök Neden:** Ham heykel mesh'leri doğrudan Three.js'e yüklendiğinde hem indirme/parse süresi aşırı uzuyor hem de özellikle yazılım WebGL veya dizüstü GPU'larda kare bütçesi çöküyor.
- **Çözüm:** `scripts/optimize-models.mjs` ile `@gltf-transform` + `meshoptimizer` (`simplify`) + `sharp` kullanılarak 7 model toplam **4.23 MB**'a (~119x küçülme) ve oyun-hazır üçgen bütçesine (`4k–12k` tris) indirgenerek `public/models/` altına alındı; `clay_boy.glb` üzerindeki Mixamo iskeleti ve `Walking`/`Running` animasyon klipleri eksiksiz korundu.

## 2. Quad-Remesh GLB'lerde Parçalanmış UV Adalarının Simplification'ı Kilitlemesi
- **Bulgu:** `clay_tree_a` için ilk seçilen `remesh_quad.glb` (`01a20670`) `meshoptimizer` sonrası `42,734` vertex / `29,559` üçgende takılı kaldı (vertex sayısı üçgenden fazlaydı).
- **Kök Neden:** Quad-remesh çıktısı yüzlerce küçük kopuk UV adası ürettiği için `weld()` kenar vertex'lerini birleştiremedi ve sadeleştirici UV dikişlerini çökertemedi.
- **Çözüm:** Aynı ağacın temiz sürekli UV haritalı `texture.glb` sürümüne (`01a20666-f2fe-7722-8e04-beddd1897fd8`) geçildi; model `100.72 MB / 1.81M tris` → **`0.41 MB / 6,653 tris`** düzeyine düştü ve sahne toplam üçgeni `357k` → `176k` seviyesine indi.

## 3. Mixamo İskeletinde T-Pose Olmadan Doğal Idle ve Jump Klipleri
- **Bulgu:** Mixamo rig'li `clay_boy.glb` yalnızca `Walking` ve `Running` kliplerini içeriyordu; rest/bind pozu yatay kollarla T-Pose durumundaydı.
- **Kök Neden:** İskelet üzerinde `Idle` veya `Jump` klibi yoksa dururken kollar yana açık kalıyor, manuel Euler rotasyonları ise Mixamo kemik eksenlerinde dönme hatası yaratabiliyor.
- **Çözüm:** `src/player/playerController.ts` içinde `synthesizePoseClip` ile gerçek `Walking` klibinin kolların yanda serbest durduğu geçiş karesi (`t = 0.533s`) ile dik bacak kareleri (`LeftUpLeg: 0.667s`, `RightUpLeg: 0.400s`) örneklenerek sıfır T-Pose'lu doğal `SynthesizedIdle` ve `Running` pikinden `SynthesizedJump` klipleri üretildi.

## 4. Headless Linux Konteynerinde SwiftShader WebGL Ekran Görüntüsü Kilidi
- **Bulgu:** Donanım GPU'su olmayan Linux konteynerinde hem `webview_browser` `capturePage` hem de Playwright `page.screenshot()` WebGL2 aktifken `"taking page screenshot"` aşamasında zaman aşımına uğradı; `gl.finish()` ölçümü tek SwiftShader karesinin ~1.3s sürdüğünü gösterdi.
- **Kök Neden:** Yazılım SwiftShader üzerinde çalışan WebGL2 kanvası, Chromium Viz kompozitörünün `CopyOutputRequest` okuma çağrısını kilitliyor; ayrıca `.overlay` üzerindeki `backdrop-filter: blur(5px)` her kare ekstra tam ekran bulanıklaştırma geçişi ekliyor.
- **Çözüm:** `.overlay` üzerinden `backdrop-filter` kaldırılıp temiz radyal vinyet gradyanına geçildi; E2E görsel doğrulama için `window.__WHISPERING_WOODS__.captureWebGLDataUrl()` (`renderer.render` + senkron `canvas.toDataURL('image/png')`) kullanıldı ve her 3D kare güvenilir şekilde PNG olarak incelendi.

## 5. `RingGeometry.rotateX(-PI/2)` Sonrası Eksen Karışıklığı
- **Bulgu:** Canlı ekran görüntüsü incelemesinde (`03_lantern_keeper_dialogue.png`, `04_lantern_lit_glow.png`) etkileşim odak halkasının zemine yatay oturmak yerine dikey yay gibi kalktığı tespit edildi.
- **Kök Neden:** Geometri `rotateX(-Math.PI / 2)` ile XZ düzlemine yatırıldıktan sonra `focusRing.rotation.z = elapsed * 0.5` uygulanması nesneyi Z ekseninde deviriyordu.
- **Çözüm:** `src/interaction/interactionSystem.ts` içinde dönüş ekseni `focusRing.rotation.y` olarak düzeltildi; ayrıca fener halesi `THREE.AdditiveBlending` ile sıcak kehribar parıltısına kavuşturuldu.

## 6. Menüden Oynanışa Geçişte Klavye Odağı (Canvas Focus)
- **Bulgu:** `Oyna` düğmesine tıklandıktan sonra odak düğmede kaldığında ilk `Escape` basışının duraklatma menüsünü açmaması gözlemlendi.
- **Çözüm:** `#game-canvas` öğesine `tabindex="0"` eklendi ve `onStart`, `onResume`, `onRestart` akışlarında aktif düğme `blur()` edilip odak doğrudan kanvasa alındı.

## 7. Uzak Önizleme Proxy'sinde Vite 6 `preview` 403 Host Engeli
- **Bulgu:** `vite preview --host 127.0.0.1` uzak önizleme panelinden açıldığında yalnızca `127.0.0.1` dinlediği ve Vite 6'nın varsayılan `preview.allowedHosts` koruması proxy `Host` başlığına `HTTP 403 Forbidden` döndürdüğü için sayfa açılmadı.
- **Çözüm:** `vite.config.ts` içine `server` ve `preview` için `host: '0.0.0.0'`, `allowedHosts: true`, `cors: true` eklendi ve önizleme sunucusu `0.0.0.0:4173` üzerinde yeniden başlatılarak proxy `Host` başlığıyla `HTTP 200 OK` doğrulandı.

