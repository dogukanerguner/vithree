# vithree

**three.js yaz, film al.** Kod tabanlı, kare-hassas 3D video: çizgi film, hareketli grafik, tanıtım videosu —
doğrudan WebGL'den sesli mp4'e. [English README](README.md) · [Site ve galeri (sesli)](https://dogukanerguner.github.io/vithree/) · [Yapay zekâ ajanları için kılavuz](AGENTS.md)

Remotion ve Hyperframes gibi araçlar videonun kod olabileceğini gösterdi. vithree bu fikri gerçek zamanlı 3D'ye
taşır: kompozisyonun bir three.js sahnesidir; three.js'in çizebildiği her şey (shader, PBR, instancing,
GPU parçacıkları, iskelet animasyonu, post-process) videoya dönüşür.

```bash
npm install
npm run dev                    # stüdyo: zaman çizelgesi, sesli önizleme
npm run render little-bot      # → out/little-bot.mp4 (1920×1080, 60 fps, sesli)
```

Gereksinimler: Node 20+, PATH'te `ffmpeg`, kurulu Chrome/Chromium (`CHROME_PATH` ile gösterilebilir).

## Film = senaryo

En hızlı yol: kadroyu ve senaryoyu yaz. Kit; karakterleri, dekoru, kamerayı, dudak senkronlu sesleri,
altyazıları, ses efektlerini ve müziği üretir.

```js
import { film } from 'vithree/kit';

export default film({
  id: 'ilk-merhaba', set: 'meadow', music: 'playful',
  cast: { pip: { kind: 'critter', at: [-5, 0] }, bolt: { kind: 'robot', at: [1.5, 0] } },
  script: [
    { shot: 'wide', title: 'İLK MERHABA', for: 2.6 },
    { shot: 'full:pip', pip: ['walk', { to: [-0.6, 0] }] },
    { shot: 'two', pip: ['say', 'Şey... merhaba?'] },
    { shot: 'close:bolt', bolt: 'surprise' },
    { shot: 'wide', pip: 'cheer', bolt: 'jump' },
  ],
});
```

`npm run new filmim` şablondan yeni film açar. `size: [1080, 1920]` aynı senaryoyu dikey videoya çevirir.
Ayrıntı: [senaryo başvurusu](docs/screenplay.md), [yol haritası](ROADMAP.md).

## Reklam ve sosyal medya videoları

Ürün reklamı, Instagram reel, uygulama tanıtımı ve indirim duyurusu şablonlardan çıkar: markayı, ürünü ve metni doldurursun;
yerleşim 16:9, 1:1, 4:5 ve 9:16 için kendini yeniden kurar.

```bash
npm run new reklamim -- --template product-launch
npm run render reklamim
```

Şablonlar: `product-launch`, `reel`, `app-promo`, `sale`, `testimonial`, `event`. Ürünler: kutu, şişe, paket, uygulama ekranlı telefon, kendi görselin (afiş, ürün fotoğrafı) ya da glTF modelin. Logo için `brand.logo`.
Ayrıntı: [docs/promo.md](docs/promo.md).

## Tek kural

**Kompozisyon, kare numarasından piksellere giden saf bir fonksiyondur.** Saat okumak, `Math.random()`,
kareler arası durum yok. Karşılığında: istediğin kareye atlarsın, kareler paralel render edilir, aynı kod aynı filmi üretir.

## Bu repoda neler var

- **`catch`** — kod yazılmadan, yalnızca `films/catch.json` dosyasıyla tanımlanmış film.
- **`the-gift`** — iki mekânlı, eşyalı senaryo filmi (hediye elden ele geçer, gündüzden geceye).
- **`first-hello`** — tamamı senaryo olarak yazılmış 30 saniyelik film (yatay ve dikey).
- **`little-bot`** — 40 saniyelik çizgi film: iki karakter, bir gezegen, dokuz kamera çekimi, dudak senkronlu
  replikler, altyazı, müzik ve ses efektleri. Hazır medya dosyası yok.
- **`showreel`** — 32 saniyelik hareketli grafik gösterisi: müziğin FFT'siyle hareket eden şehir, krom 3B yazı, 320.000 parçacık.
- **`hello`** — en küçük örnek.

## Çizgi film araçları

| İhtiyaç | Araç |
| --- | --- |
| Cel gölgeleme ve kontur | `toon()`, `outline()`, `smoothNormals()` |
| Zaman içinde canlandırma | `track()`, `steps()`, `pulseAt()`, `spring()`, `interpolate()` |
| Konuşan karakter | `speech()` — sentetik ses + dudak senkronu için `mouth(t)` |
| Altyazı, başlık, jenerik | `createOverlay()`, `Subtitles`, `textLetters()` |
| Çekimler ve geçişler | `Stage` |
| Hazır (rigli) modeller | `loadActor()` — glTF klipleri, kare-hassas |
| Müzik | `audio(ctx)` — WebAudio grafiği; `ctx.beat` ve `ctx.audio` görselleri sürer |

Ayrıntılar: [Başlangıç](docs/getting-started.md) · [Çizgi film kılavuzu](docs/cartoon-guide.md) · [API](docs/api.md) (İngilizce).

## Sınırlar

Yalnızca WebGL canvas yakalanır (HTML/CSS katmanı yok). Henüz npm paketi ve TypeScript tipleri yok.
Durum biriktiren efektler kare atlamayla uyumlu değildir. Render macOS (Apple Silicon) üzerinde doğrulandı.

## Lisans

MIT.
