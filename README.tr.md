<h1 align="center">vithree</h1>

<p align="center">
  <b>three.js yaz, film al.</b><br/>
  Kodla yazılan, kare hassasiyetinde 3B video — çizgi film, hareketli grafik, tanıtım filmi — doğrudan WebGL'den sesli mp4'e.
</p>

<p align="center">
  <a href="https://dogukanerguner.github.io/vithree/"><b>Site ve galeri (sesli)</b></a> ·
  <a href="docs/getting-started.md">Başlangıç</a> ·
  <a href="AGENTS.md">Yapay zekâ ajanları için</a> ·
  <a href="https://github.com/dogukanerguner/vithree/discussions">Tartışmalar</a> ·
  <a href="README.md">English</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT lisansı" src="https://img.shields.io/badge/licence-MIT-ff5d3b" /></a>
  <a href="https://github.com/dogukanerguner/vithree/releases/latest"><img alt="Son sürüm" src="https://img.shields.io/github/v/release/dogukanerguner/vithree?color=ffc247" /></a>
  <a href="https://github.com/dogukanerguner/vithree/stargazers"><img alt="GitHub yıldızları" src="https://img.shields.io/github/stars/dogukanerguner/vithree?style=flat&color=5ee6c4" /></a>
  <a href="https://github.com/dogukanerguner/vithree/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/dogukanerguner/vithree/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="three.js üzerine kurulu" src="https://img.shields.io/badge/built%20on-three.js-111" />
</p>

<p align="center">
  <a href="https://dogukanerguner.github.io/vithree/"><img src="docs/media/catch-with-json.gif" width="100%" alt="Solda bir JSON senaryo, sağda ondan çıkan çizgi film" /></a>
</p>

<p align="center">
  <a href="https://dogukanerguner.github.io/vithree/"><img src="docs/media/little-bot.gif" width="49%" alt="Little Bot — koddan render edilmiş kısa bir çizgi film" /></a>
  <a href="https://dogukanerguner.github.io/vithree/"><img src="docs/media/showreel.gif" width="49%" alt="vithree tanıtım kurgusu" /></a>
</p>

<p align="center">
  <sub>İki klip de bu depoda kod olarak duruyor. Video dosyası yok, ses dosyası yok, 3B model yok — her piksel ve her ses örneği üretiliyor.<br/>
  <a href="https://dogukanerguner.github.io/vithree/">▶ Hepsini galeride sesli izleyin</a></sub>
</p>

---

Remotion ve Hyperframes gibi araçlar **videonun kod olabileceğini** gösterdi. vithree bu fikri gerçek zamanlı 3B'ye
taşır: kompozisyonunuz bir three.js sahnesidir; three.js'in çizebildiği her şey — shader'lar, PBR malzemeler,
instancing, GPU parçacıkları, iskelet animasyonu, post-processing — videoya dönüşebilir.

## İlk videonuz

Node 20+, `ffmpeg` ve Chrome gerekir. Boş bir klasörde:

```bash
mkdir videolarim && cd videolarim
npm init -y                                  # kurulum bu klasörde kalsın
npm install github:dogukanerguner/vithree
npx vithree new my-film                      # films/my-film.json: düzenlenecek kısa bir çizgi film
npx vithree render my-film                   # out/my-film.mp4, sesli
```

`films/my-film.json` dosyasını açın, bir repliği değiştirin ve yeniden render etmeden önce bakın:

```bash
npx vithree info my-film                     # ne zaman ne oluyor, dosyadaki bütün yanlışlar
npx vithree sheet my-film                    # filmin tamamı tek görselde: out/my-film-sheet.png
npx vithree render my-film --changed         # yalnızca değişeni çizer
npx vithree dev                              # ya da tarayıcıda, film yazının yanındayken düzenleyin
```

Reklam da böyle başlar: `npx vithree new my-ad --template product-launch`. Devamı: [Getting started](docs/getting-started.md).

**Ya da önce örneklere bakın**, deponun bir kopyasında:

```bash
git clone https://github.com/dogukanerguner/vithree && cd vithree
npm install
npm run dev                    # stüdyo: zaman çizelgesinde gezin, sesli oynat
npm run render little-bot      # → out/little-bot.mp4  (1920×1080, 60 fps, sesli)
```

Gereksinimler: Node 20+, PATH'te `ffmpeg` ve kurulu bir Chrome ya da Chromium (alışılmadık bir yerdeyse `CHROME_PATH` ile gösterin; Windows'ta Chrome yoksa Edge kullanılır). Linux ve Windows her değişiklikte CI'da, macOS geliştirme makinesinde sınanır: [Windows kurulumu](docs/getting-started.md#windows).

| | vithree | Remotion | Hyperframes |
| --- | --- | --- | --- |
| Kare nedir | bir three.js / WebGL sahnesi | bir React bileşeni (DOM) | bir HTML sayfası |
| 3B | yerleşik | React Three Fiber entegrasyonuyla | sayfaya ne gömülürse |
| HTML / CSS yerleşimi | yok — yalnızca canvas | var | var |
| Hazır karakterler, dudak senkronu, senaryo | var | yok | yok |
| Olgunluk | yeni, tek geliştirici | yıllardır üretimde, bulutta render | arkasında bir şirket var |
| Lisans | MIT | kaynağı açık; belli bir ekip büyüklüğünün üstünde şirket lisansı | açık kaynak |

<sub>Aralık 2026'da, her projenin herkese açık belgelerinden yazıldı; güncel durum için kendilerine bakın. Videonuz çoğunlukla yazı, yerleşim ve veriden oluşuyorsa diğerlerinden birini kullanın. İçinde kamera gezen bir dünyaysa bunu deneyin.</sub>

## Yapay zekâ ajanınızdan çizgi film isteyin

Senaryo düz veridir: bir [JSON şeması](docs/screenplay.schema.json) vardır ve hata mesajları yanlış olan adımı söyler.
Böylece bir kodlama ajanı senaryoyu yazabilir, kareler render edip bakabilir ve kadrajını kendi düzeltebilir. Nasıl yapacağını [AGENTS.md](AGENTS.md) anlatır.

> *"Make me a short cartoon: a robot finds a lonely balloon at night and makes a friend."*

<p align="center"><img src="docs/media/moonlight-stills.jpg" width="100%" alt="Bir yapay zekâ ajanının yazdığı Moonlight filminden kareler" /></p>

Bu istek, elinde bu depodan başka hiçbir şey olmayan Claude Code'a verildi ve [`films/moonlight.json`](films/moonlight.json) çıktı: 28 saniyelik bir film.
Ajan kendi karelerine dört tur baktıktan sonra render edildi. Dosya, ajanın bıraktığı hâliyle depoda duruyor.

### Claude Code becerisi olarak

vithree bir beceri (skill) olarak gelir; ajan hangi projede olursa olsun video yapmayı bilir:

```
/plugin install vithree --marketplace dogukanerguner/vithree
```

ya da `skills/vithree` klasörünü `~/.claude/skills/` altına kopyalayın. Sonra bir çizgi film ya da reklam isteyin; beceri bir
çalışma kopyası bulur ya da kurar, JSON'u yazar, karelere bakar ve render eder.

## Çizgi film mi, gerçekçi mi? Önce buna karar verin

Bu seçim hangi kiti kullanacağınızı belirler; sonradan değiştirmek baştan başlamak demektir. İstek bunu söylemiyorsa sorun ya da
hangisini seçtiğinizi söyleyin.

| | Çizgi film | Gerçekçi mekân | Fotogerçekçi ürün |
| --- | --- | --- | --- |
| Elinize geçen | yürüyen, konuşan, dudakları repliğe uyan cel gölgeli karakterler | orman, dağ gölü, okyanus, şehir, yörüngeden bir gezegen | ışık sahnesinde bir parfüm, kutu içecek, şişe, kutu ya da telefon |
| Yazdığınız | bir senaryo (`"cast"`, `"script"`) | kod: `createForest`, `createOcean`, `createLandscape`, `createCity`, `createPlanet` | `"stage": true` olan bir reklam ya da `premium` şablonu |
| Başlangıç | `films/catch.json` | `src/compositions/` içinde `deep-forest`, `open-water`, `first-light`, `after-dark`, `orbital-dawn` | `templates/premium.json`, `films/asli.json` |

İlk ikisi karışır: `"set": { "preset": "forest" }`, `"lake"`, `"home"` (döşeli bir oda) ya da `"street"` kadroyu gerçekçi bir mekâna koyar (`films/forest-friends.json`, `films/the-guest.json`). Orada
`"kind": "person"` kullanın: koddan üretilen, animasyon filmi tarzında, yüzü, saçı ve giysisi modellenmiş bir insan (`films/snowflake.json`).

**Mümkün olmayan:** koddan fotogerçekçi insan ya da hayvan. `person` stilizedir (fotoğraf değil, animasyon filmi gibi düşünün), öteki türler
her ışıkta çizgi filmdir. Fotogerçekçi bir karakter için rigli bir glTF dosyası getirin ([docs/models.md](docs/models.md)). Bunu render'dan sonra değil, başlamadan önce söyleyin.

**Döngü:** `info` (ne, ne zaman oluyor) → `still` (karelere bakın) → `sheet` (bütün film tek görselde) → `lint` (gözünüzden
kaçanlar) → `render`. Küçük bir düzeltmeden sonra `render --changed` yalnızca değişen kareleri çizer.

## Film bir senaryodur

En kısa yol: kadroyu ve senaryoyu tarif edin. Kit karakterleri, dekoru, kamera işini, dudak senkronlu sesleri,
altyazıları, ses efektlerini ve müziği kurar — elinize bir mp4 geçer.

```js
import { film } from 'vithree/kit';

export default film({
  id: 'first-hello',
  set: 'meadow',
  music: 'playful',
  cast: {
    pip:  { kind: 'critter', color: '#ff9ec2', at: [-5.2, 0.2] },
    bolt: { kind: 'robot',   color: '#2ec4b6', at: [1.5, 0] },
  },
  script: [
    { shot: 'wide', title: 'FIRST HELLO', for: 2.6 },
    { shot: 'full:pip', pip: ['walk', { to: [-0.6, 0.2] }] },
    { shot: 'two', pip: ['say', 'Um... hello?'] },
    { shot: 'close:bolt', bolt: 'surprise' },
    { bolt: ['say', 'Oh! A visitor!'] },
    { shot: 'wide', pip: 'cheer', bolt: 'jump' },
  ],
});
```

<p align="center"><img src="docs/media/first-hello.gif" width="62%" alt="First Hello — senaryodan derlenmiş bir film" /></p>
<p align="center"><img src="docs/media/first-hello-stills.jpg" width="100%" alt="Aynı senaryo 16:9 ve 9:16 olarak" /></p>

```bash
npm run new my-film -- --code     # bu şablondan src/compositions/my-film klasörünü oluşturur
npm run render my-film
```

Stüdyo (`npm run dev`) bir yönetmen zaman çizelgesidir: senaryonun her adımı, her çekimi ve her repliği tıklanabilir bir bloktur.
Kare hassasiyetinde tuşlar (`←/→`, `[ ]`, bir adımı döngüye almak için `L`, PNG kaydetmek için `S`), aranabilir bir film seçici ve
baktığınız karede kalan canlı yenileme vardır. Senaryodaki bir hata, boş bir tuval yerine adım numarasıyla gösterilir.

Tarayıcıda düzenlemek için `E` tuşuna basın: oynatıcının yanında, şemadan tamamlama yapan bir JSON düzenleyici açılır; adım düzeyinde
hatalar, tek tıkla adım ekleme / çoğaltma / taşıma, yeni film penceresi ve bulunduğunuz kareyi koruyan dosyaya kaydetme vardır.

Ya da JSON'u hiç okumayın. Senaryo filminde bir adımın sağ kenarını zaman çizelgesinde sürükleyerek süresini değiştirin,
adımı sürükleyerek yerini değiştirin, görüntüdeki bir karakteri de duracağı yere sürükleyin. Her sürükleme `films/<ad>.json`
dosyasında küçük tek bir düzenlemedir (dosyanın geri kalanı olduğu gibi kalır); `⌘Z` / `Ctrl+Z` geri alır.

<p align="center"><img src="docs/media/studio.jpg" width="86%" alt="Stüdyo: zeminde sürüklenen bir karakter, zaman çizelgesinde senaryonun adımları ve oynatıcının yanında filmin JSON'u" /></p>

Senaryo düz veridir; elle yazılabilir, üretilebilir ya da bir dil modeline yazdırılabilir.
`size: [1080, 1920]` yapmak her çekimi dikey video için yeniden kadrajlar. Senaryo yetmediğinde
bir kat aşağı inin: kullandığı her şey (`createCharacter`, `createSet`, `createBand`, `Stage`) dışa açıktır.

Aynı şey hiç kod yazmadan da olur: örneklerin yanına bir `films/my-film.json` bırakın (`npm run new my-film`).

<p align="center"><img src="docs/media/catch-stills.jpg" width="100%" alt="Bir JSON dosyasıyla tanımlanan Catch! filminden kareler" /></p>

Sesler ve müzik gerçek olabilir: `npm run voice my-film` diyalogları ElevenLabs ile kaydeder, filmi ve dudak senkronunu kayıtlara göre yeniden zamanlar; `music: { file }` ise `films/music/` klasöründen bir parça çalar.

**Ya da çizgi filmi tümüyle bırakın.** `first-light`, gün doğumunda prosedürel dağların, gerçek yansımalı bir gölün,
fiziksel bir gökyüzünün ve 70.000 ağacın üzerinde 24 saniyelik bir uçuştur — hazır dosya yok, her piksel kare numarasından hesaplanır
(`src/compositions/first-light.js`).

<p align="center"><img src="docs/media/first-light.jpg" width="100%" alt="First Light: gün doğumunda prosedürel bir dağ gölü" /></p>

**Alan derinliği** tek satırdır: kodda `stage.fx.dof = { focus, range, max }`, senaryoda `"dof": true` —
netlik oyuncuyu izler, başlıklar keskin kalır.

**45 beceri, tek alan.** `"skills": { "rain": 1, "planarReflection": 1, "lighting": "neon" }` düz bir seti gün batımında ıslak bir şehre
çevirir. Kürk, pencere ardı odalar, küresel aydınlatma, hacimsel bulutlar, ışın izlemeli cam ve 25 beceri daha her filmde, reklamda ve
kompozisyonda çalışır; her birinin şiddeti ve başlama anı ayrıdır ([docs/skills.md](docs/skills.md)). `skills-show` gri bir küple başlar ve hepsini sırayla kazanır.

<p align="center"><img src="docs/media/skills.jpg" width="100%" alt="Aynı sahne altı adımda: gri küpten, tüylü bir karakterin ve camların olduğu yağmurlu şehre" /></p>

**Ya da bir şehir.** `after-dark`, tek çizim çağrısında, yağmur altında, prosedürel olarak birbirinden farklı 4.433 binadır: yansımaları
uzatan ıslak sokaklar, pusun içinde ışık konileri, şimşek; hazır dosya yok. Parçalar kitte: `createCity`,
`createRain`, `createLightCones`, `createLightning`.

<p align="center"><img src="docs/media/after-dark.jpg" width="100%" alt="After Dark: gece, prosedürel bir şehir" /></p>

**Kendi modellerinizi getirin.** `loadModel()` glTF iskelet ve anahtar kare animasyonlarını kare numarasından oynatır; böylece rigli
karakterler ve animasyonlu sahneler de her şey gibi deterministik render edilir: göl kıyısında koşan bir tilki
(`fox-run`), animasyonlu bir diyorama (`littlest-tokyo`). Senaryoda `"kind": "model"`, rigli bir karakteri çizgi film karakterlerinin
yanına kadroya alır — kendi klipleriyle yürür, koşar, el sallar ve dans eder (`films/robot-and-fox.json`). `createLandscape()` her kompozisyona araziyi, gökyüzünü ve suyu verir.

<p align="center"><img src="docs/media/models.jpg" width="100%" alt="Prosedürel manzarada koşan rigli bir tilki, Littlest Tokyo glTF diyoraması ve bir senaryoda rigli bir robot" /></p>

**Her şey çizgi film gibi görünmek zorunda değil.** Tek bir sözcük — `"look"` — filmi baştan boyar: kıvrılan fırça darbeleri,
bir ağaç baskı, soyut geometri, altın varak ya da üç ayrı ışıkta bir gölet.

<p align="center"><img src="docs/media/looks.jpg" width="100%" alt="Beş görünüm: starry night, great wave, composition, gold leaf, water lilies" /></p>

<p align="center"><img src="docs/media/animals.jpg" width="100%" alt="Bir köpek, bir kedi ve tohumdan üretilmiş hayvanlar: tilki, tavşan, domuz, koyun, ayı, inek, fare, geyik" /></p>

Hayvanlar dört ayak üstünde yürür ve bir insanın yaptığı her eylemi yapar: `dog`, `cat` ve bir `species` (fox, bunny,
pig, sheep, bear, cow, mouse, deer) ya da yalnızca bir `seed` alan `animal` (`films/fetch.json`).

<p align="center"><img src="docs/media/storybook.jpg" width="100%" alt="Rex and Miso: bölüm kartları olan, anlatıcılı bir masal kitabı" /></p>

<p align="center"><img src="docs/media/accessories.jpg" width="70%" alt="Gözlük, atkı, fiyonk, kulaklık ve sırt çantasıyla birbirinden ayrılan çocuklar, robotlar ve hayvanlar" /></p>

Aksesuarlar (gözlük, atkı, fiyonk, kulaklık, sırt çantası) karakterleri birbirinden ayırır; yiyecekler ısırık ısırık yenir;
`carry` bir hediyeyi yürürken iki kolla taşır; hayvanlar ağızlarında ya da sırtlarında taşır.

Bir hikâye anlatın: `narrate` bir adıma anlatıcı sesi ve italik altyazı verir, `card` tam ekran bir bölüm kartıdır,
her sahnenin kendi `music` değeri olabilir (`playful`, `gentle`, `upbeat`, `sad`, `tense`, `cinematic`, `lofi`, `corporate`, `electronic`), hayvanlar `bark`, `meow`, `purr`,
`moo`… diye ses çıkarır, herkes `eat` ile yemek yiyebilir ve ruh hâlleri birden değişmek yerine yumuşakça geçer (`films/storybook.json`).

İki ayaklı altı tür çizgi karakter — robot, critter, blob, kid, bird ve tohumdan uydurulan creature — onları ayırt etmek için saç, şapka ve renklerle gelir;
kamera da omuz üstü çekimleri, çevresinde dönmeyi, yaklaşmayı ve sert inişlerdeki sarsıntıyı bilir (`films/new-friend.json`).

<p align="center"><img src="docs/media/new-friend-stills.jpg" width="100%" alt="A New Friend filminden kareler: iki çocuk ve bir kuş" /></p>

Filmler birkaç mekâna yayılabilir, karakterlerin alıp birbirine verdiği eşyalar kullanabilir — bkz.
`src/compositions/the-gift` (gündüz çayırdan geceye, bir hediye ve bir balon).

<p align="center"><img src="docs/media/the-gift-stills.jpg" width="100%" alt="The Gift filminden kareler" /></p>

→ **[Senaryo başvurusu](docs/screenplay.md)**

<p align="center"><img src="docs/media/beach-day.jpg" width="100%" alt="Beach Day: bir robot güneşte titrer, bir şemsiye alır ve dondurma tabelasının yanında devrilir" /></p>

`films/beach-day.json` on beş adımdır: bir `beach` seti, elden ele geçen bir şemsiye, üzerinde yazı olan bir tabela ve
`shiver`, `think`, `clap`, `laugh`, `fall`, `facepalm`, `shrug` eylemleri.

## Reklamlar ve sosyal medya videoları

Ürün reklamları, Instagram reel'leri, uygulama tanıtımları ve indirim gönderileri şablonlardan çıkar. Markayı, ürünü ve metni doldurun;
yerleşim 16:9, 1:1, 4:5 ve 9:16 için kendini yeniden kurar.

```bash
npm run new my-ad -- --template product-launch
npm run render my-ad
```

```json
{
  "template": "product-launch",
  "formats": ["wide", "reel", "square"],
  "brand": { "name": "FIZZ", "colors": { "bg": ["#ff6a13", "#ff9d0a"], "accent": "#fff1c9" } },
  "product": { "kind": "can", "label": "FIZZ", "sub": "Sparkling mango" },
  "headline": "MANGO FIZZ",
  "tagline": "Sparkling. Real fruit. Zero sugar.",
  "features": [{ "title": "Real mango", "body": "Pressed fruit, never flavouring." }],
  "cta": { "title": "Taste the sun", "button": "Shop now", "handle": "@drinkfizz" }
}
```

<p align="center"><img src="docs/media/promo-stills.jpg" width="100%" alt="Şablonlar: ürün lansmanı (yatay ve reel), uygulama tanıtımı, etkinlik, müşteri yorumu, indirim" /></p>

<p align="center"><img src="docs/media/ads-carousel-tour.jpg" width="100%" alt="Kesilmiş ürün fotoğraflı carousel ve telefon ekranında işaretli özellik turu" /></p>

<p align="center"><img src="docs/media/ads-unboxing-comparison-price.jpg" width="100%" alt="Konfetili kutu açılışı, karşılaştırma tablosu ve geri sayımlı fiyat indirimi" /></p>

**Kendi siteniz ya da uygulamanız.** Çalışan sitenizi gösterin. Ekran görüntülerini alır, renkleri ve metinleri okur,
düzenleyebileceğiniz bir film yazar (metinler yalnızca bir başlangıçtır):

```bash
npm run new launch -- --template website-launch --from http://localhost:3000   # ayrıca saas-demo, app-launch, changelog
```

<p align="center"><img src="docs/media/ads-launch.jpg" width="100%" alt="Uydurma ürünler için lansman videoları: tarayıcı penceresinde bir web sitesi, imleçle birlikte dizüstünde bir web uygulaması, masaüstü ekranında bir sürüm duyurusu, telefonda ve tablette bir uygulama" /></p>

`"template": "premium"` (ya da ürünü olan herhangi bir reklamda `"stage": true`) aynı JSON'u fotoğraf stüdyosu gibi bir
ışık sahnesinde çeker: içinde sıvı olan gerçek cam, fırçalı metal, ayna zemin, odak kaydırmalı makro ayrıntılar, sıçrama.

<p align="center"><img src="docs/media/ads-premium.jpg" width="100%" alt="Premium şablonundan yan yana iki parfüm reklamı: fırçalı altın kapaklı, kehribar renkli ASYA ve sıçraması; püskürtme başlığından ince bir sis çıkan, kesme camlı pembe ASLI" /></p>

<p align="center"><img src="docs/media/ads-products.jpg" width="100%" alt="Işık sahnesindeki ürünler: parfüm, kesme cam flakon, serum, ruj, kavanoz, buzlu bardak, şarap, kahve, kutu içecek, şişe, kulaklık ve saat" /></p>

Şablonlar: `product-launch`, `reel`, `app-promo`, `sale`, `testimonial`, `event`, `countdown`, `before-after`, `logo-sting`, `carousel`, `feature-tour`, `unboxing`, `comparison`, `price-drop`, `premium`, `website-launch`, `saas-demo`, `app-launch`, `changelog`. Ürünler: kendi ekranlarınızla tarayıcı, dizüstü, masaüstü ve tablet, kutu içecek, şişe, kutu, saat, hoparlör, parfüm, flakon, içki bardağı, kavanoz, ruj, serum, şarap, kahve, kulaklık, uygulama ekranları olan telefon (çizilmiş ekranlar, ekran görüntüleri ya da ekran kayıtları), kendi görseliniz (bir afiş ya da saydam arka planlı, dekupe duran bir ürün fotoğrafı), bir video ya da bir glTF modeli. Logoyu `brand.logo` ile ekleyin; tek bir markayı `films/brands/` altındaki bir kitle birkaç reklam arasında paylaşın.
Örneklerdeki markalar uydurmadır. → **[Reklamlar ve sosyal medya videoları](docs/promo.md)**

### Tek film, çok video

Filme `{{name}}` yazın, varsayılanını `"vars"` bölümüne koyun; tek komut bir tablonun her satırı için bir video üretir:
müşteri başına bir karşılama, ürün başına bir reklam, aynı film beş dilde.

```bash
npx vithree render welcome --set name=Ada          # tek sürüm
npx vithree render welcome --data people.csv       # out/welcome-ada.mp4, out/welcome-bo.mp4, …
```

→ [docs/getting-started.md](docs/getting-started.md#one-film-many-videos)

## Her seferinde başka bir görünüm

Filmler birbirine benzememeli. Tek bir alan bütün sanat yönetimini seçer: palet, desenli duvar ve zemin, başlık
yazı karakteri, bir mekân ve her karakter için yapı, renk ve kumaş.

```json
{ "design": "fiesta", "cast": { "mia": { "kind": "kid" }, "bolt": { "kind": "robot" } }, "script": [ … ] }
```

<p align="center"><img src="docs/media/designs.jpg" width="100%" alt="Yalnızca tasarım tohumu farklı olan on altı film" /></p>

Her sözcük ya da sayı bir tasarımdır ve her sahnenin kendi tasarımı olabilir. Hiçbir şey sabit bir hazır dosya değildir: karakterler
oranlarını, yüzlerini, kulaklarını, kuyruklarını ve aksesuarlarını tohumdan alır, odalar parça parça döşenir, açık hava
dünyaları kendi iklimini, ağaçlarını, ufkunu ve evlerini yetiştirir.

<p align="center"><img src="docs/media/cast.jpg" width="100%" alt="Tohumlardan üretilmiş karakterler" /></p>
<p align="center"><img src="docs/media/worlds.jpg" width="100%" alt="Üretilmiş açık hava dünyaları" /></p>
<p align="center"><img src="docs/media/rooms.jpg" width="100%" alt="Tohumlardan döşenmiş odalar" /></p>
 Altında, duvarlarda, zeminlerde, giysilerde, eşyalarda ve reklam arka planlarında parça parça da kullanabileceğiniz
bir desen kitaplığı var: tohumla çalışan 41 üreteç (kilim, seigaiha, truchet,
terrazzo, tartan, leopard…), 87 [Hero Patterns](https://heropatterns.com) deseni, [GeoPattern](https://github.com/btmills/geopattern),
1.500'den fazla [Phosphor](https://phosphoricons.com) ikonundan motif döşemeleri ve
[chromotome](https://github.com/kgolid/chromotome), [nice-color-palettes](https://github.com/Jam3/nice-color-palettes)
ile Sanzo Wada'nın renk kombinasyonlarından 1.500'den fazla palet.

<p align="center"><img src="docs/media/patterns-make.jpg" width="100%" alt="Yerleşik desen üreteçleri" /></p>

Reklamlar da tasarım alır (palet, arka plan deseni, süzülen şekillerin stili); hem filmler hem reklamlar
25 açık yazı karakteri arasından seçer.

→ **[Tasarımlar: desenler, paletler, karakterler ve mekânlar](docs/patterns.md)**

## Derin orman

<p align="center"><img src="docs/media/deep-forest.jpg" width="100%" alt="Deep Forest: uzun otların üstünde arkadan aydınlanan iğne yapraklılar, gövdelerin arasında ışık huzmeleri, yukarıdan sisli bir vadi" /></p>

`deep-forest`, şafakta bir ormanın on sekiz saniyesidir: prosedürel olarak kurulmuş 93.000 ağaç, rüzgârda sallanan eğreltiler ve otlar, sisin
içinden geçen ışık huzmeleri, polen ve bir nehir; hepsi kare numarasından hesaplanır, hazır dosya yok. Arkasındaki kit
`createForest`'tir (`npm run render deep-forest`, Apple M5'te yaklaşık yarım dakika).

### O ormanda bir çizgi film

<p align="center"><img src="docs/media/forest-friends.jpg" width="100%" alt="Forest Friends: bir çocuk, bir tilki ve bir robot şafakta sisli bir orman açıklığında buluşuyor" /></p>

Senaryo katmanı gerçekçi mekânlarda da çalışır. `films/forest-friends.json` tek bir JSON dosyasıdır; nerede geçtiğini
tek satır söyler:

```json
"set": { "preset": "forest", "seed": "moss", "time": "dawn" }
```

Karakterler engebeli zeminde yürür, ormanın ışığında ve sisinde durur, kamera gövdelerden uzak durur. Pozlama her çekim için
ölçülür. JavaScript'te `film({ world: (ctx) => … })` kendi dünyanızı, `cast: { x: { actor } }` kendi
karakterinizi alır. → [Gerçekçi dünyalar](docs/screenplay.md#realistic-worlds), [dünya sözleşmesi](docs/api.md#worlds)

`"preset": "lake"` bir dağ gölünün kıyısıdır. İkisinde de günün dört vakti ve dört mevsim vardır:

<p align="center"><img src="docs/media/lake.jpg" width="100%" alt="Göl seti: şafak sisinde bir kayık, bir sonbahar günü, alacakaranlıkta bir iskele, gece ay ışığı" /></p>

<p align="center"><img src="docs/media/forest-seasons.jpg" width="100%" alt="Orman seti ilkbaharda, yazın, sonbaharda ve kışın" /></p>

### Koddan insanlar

<p align="center"><img src="docs/media/snowflake.jpg" width="100%" alt="Snowflake: karlı ormanda konuşan örgü bereli bir kız çocuğu ve ninesi, ikisi de koddan üretildi" /></p>

`"kind": "person"` arkasında model dosyası olmayan bir insandır: beden, yüz, saç ve kumaş, hepsi hesaplanır. Tarzı modern bir animasyon
filmi gibidir, fotoğraf değil. Göz kırpar, dudakları repliğe uyar, birbirlerine bakarlar ve ormanda da çizgi film setinde de senaryonun her eylemini yaparlar.

```json
"omar": { "kind": "person", "seed": "omar" },
"ela":  { "kind": "person", "age": "child", "hair": { "style": "braids", "color": "#6b452a" }, "coat": "#b03a30", "hat": "beanie" }
```

<p align="center"><img src="docs/media/people.jpg" width="100%" alt="Koddan üretilmiş dokuz insan: yeni yürüyen bir çocuktan bastonlu bir yaşlıya, farklı yapılar, saçlar, tenler ve giysiler; biri tekerlekli sandalye kullanıyor" /></p>

`films/snowflake.json` bunlardan ikisiyle otuz saniyelik bir sahnedir (`npm run render snowflake`); `films/quality-control.json` ise bir
dede, bir pasta ve kayıp bir dilimdir.
→ [İnsanlar](docs/screenplay.md#people)

### Odalar ve sokak

<p align="center"><img src="docs/media/home-street.jpg" width="100%" alt="Koddan üretilen odalar ve bir sokak: günün farklı saatlerinde, yağmurda ve karda" /></p>

`"set": { "preset": "home", "room": "kitchen", "time": "morning" }` bir tohumdan döşeli bir oda kurar, `"preset": "street"` ise
küçük bir kasaba sokağı. Mutfaktan hastane koğuşuna on dört tür oda vardır. İnsanlar gerçek kanepeye oturur, yatakta uyur, masanın çevresinden dolaşır, kapıyı (`["door", "enter"]`, örnek `films/come-in.json`) ya da buzdolabını (`["open", "fridge"]`, örnek `films/midnight-snack.json`) açar; yağmur camdan süzülür ve parke taşlarını ıslatır.
`films/the-guest.json` ikisinde de geçer (`npm run render the-guest`).

Filmler kendiliğinden renklendirilir: derin gölgeler, dolgun renkler (`"grade": "rich"`). `"vivid"` daha da ileri gider, `"natural"` çizildiği gibi bırakır,
`"soft"` pasteldir. `--scale 2` her filmi 4K çıkarır. Hiçbir türün karşılamadığı bir eşya şekil betiği olarak yazılır:
`films/the-telescope.json` altı satırda pirinç bir teleskop kurar ve bir çocuğun eline verir.
→ [Odalar ve sokak](docs/screenplay.md#rooms-and-a-street)

### Onlara yakışan hayvanlar

<p align="center"><img src="docs/media/animals-real.jpg" width="100%" alt="Alacakaranlıkta ormanda bir genç; yanında bir ayı, bir geyik, bir inek, bir domuz, bir tilki, bir köpek, bir koyun, bir kedi, bir tavşan ve bir fare, hepsi kürklü" /></p>

Ormanda, göl kıyısında, bir odada ya da sokakta bir `person`'ın yanına bir köpek, bir kedi ya da herhangi bir `animal` koyun; kürkü, gerçek eklemleri ve konuşan bir ağzı olur, hepsi
hesaplanır. `films/apple-thief.json` bir kız, bir tilki, bir tavşan ve bir geyiktir (`npm run render apple-thief`). Karakterler birbirine eşlik de eder: `["follow", "mia"]` izleyenin kendi yürüyüşüyle birinin yanında yürür, `["pat", "rex"]` ele doğru yaslanan bir hayvanı okşar, `["drink", "water"]` halkalanan suyu dille içer (`films/walkies.json`, `films/thirsty.json`).
→ [Bir insanın yanındaki hayvanlar](docs/screenplay.md#animals-beside-a-person)

## İlk kar

<p align="center"><img src="docs/media/first-snow.jpg" width="100%" alt="First Snow: orman kenarında sonbaharın sonu, bir eğreltinin ve bir kayanın üstünde ilk taneler, şafakta karla yüklü ladinler, donan bir nehriyle beyaz bir vadi" /></p>

`first-snow`, aynı ormanın on sekiz saniyede sonbaharın sonundan derin kışa geçişidir: yapraklar birer birer dökülür,
ilk taneler eğreltilere ve taşlara konar, hızlandırılmış çekimde kar her dalda birikir, nehir kıyılarından başlayarak donar.
Mevsim, canlandırabileceğiniz bir sayı takımıdır: `createForest({ season: 'winter' })` ya da 0'dan 1'e `snow`, `leaves`, `autumn` ve `ice`.
`createPrecipitation()` kameranın çevresine kar, yağmur, yaprak, çiçek yaprağı ya da polen ekler
(`npm run render first-snow`).
→ [docs/api.md](docs/api.md#forest-seasons-hooks-and-precipitation)

## Kehribar ışık

<p align="center"><img src="docs/media/amber-light.jpg" width="100%" alt="Amber Light: ıslak siyah bir masada, kehribar renkli sıvısı ve fırçalı altın kapağı olan pahlı cam bir parfüm şişesi, yanında ASYA adı" /></p>

`amber-light`, var olmayan bir parfüm için on altı saniyelik bir ürün filmidir: pahlı camda çiy ve odak kaydırma,
fırçalı metalin üstünden geçen bir şerit ışık, düşen ve taç hâlindeyken duran bir damla, temiz bir kahraman karesi. Hazır dosya
ve simülasyon yok: cam, sıvı, damlacıklar ve sıçrama kare numarasının fonksiyonlarıdır. Arkasındaki stüdyo, cam, sıvı ve metal
malzemeleriyle `createLightStage()`'dir (`npm run render amber-light`, Apple M serisi bir dizüstünde yaklaşık
18 saniye).
→ [docs/api.md](docs/api.md#light-stage)

## Yörüngede şafak

<p align="center"><img src="docs/media/orbital-dawn.jpg" width="100%" alt="Orbital Dawn: parçalı bulutların üstünde alçak bir yörünge, güneşin okyanustaki parıltısı ve uzayın önünde atmosferin ince mavi çizgisi" /></p>

`orbital-dawn`, var olmayan bir gezegenin yörüngesinde on altı saniyedir: gece tarafında şehir ışıkları ve kutup ışığı,
ufkun üstüne çıkan güneş, bulutların ve okyanus parıltısının üstünden alçak bir geçiş, sonra gece tarafının arkasından
çıkan ayıyla birlikte bütün küre. Doku yok, veri yok: kıtalar, bulutlar, atmosfer, yıldızlar ve ayın kraterleri bir tohumdan
ve kare numarasından gelir. `createPlanet()` başka dünyaları da aynı yoldan kurar: çöl, buz ya da halkalı, kuşaklı bir gaz devi
(`npm run render orbital-dawn`, Apple M serisi bir dizüstünde yaklaşık 25 saniye).
→ [docs/api.md](docs/api.md#planet)

## Açık deniz

<p align="center"><img src="docs/media/open-water.jpg" width="100%" alt="Open Water: dalgalı bir denizde şafak, bir seyir şamandırası, güneşin ışıltı yolunda bir yelkenli" /></p>

`open-water`, hazır dosya kullanmadan denizde on beş saniyelik bir şafaktır: kapalı formda 44 Gerstner dalgası, gökyüzü yansıması,
güneş ışıltısı, köpük, dalgalarla birlikte inip kalkan bir şamandıra ve bir yelkenli. `createOcean()` size aynı suyu verir ve
yüzdürmek istediğiniz her şeyin altındaki dalga yüksekliğini söyler (`npm run render open-water`).
Ürününüzün model dosyası yok mu? Tarif edin: `"product": { "kind": "model", "shape": "body = cyl(0.03, 0.1) | mat(…)" }` birkaç satırlık
[Sculta](https://github.com/wrong-nebula/sculta) betiğinden katı bir model kurar (isteğe bağlı, `npm install sculta-3d`) ve onu öteki ürünler gibi aydınlatır. → [docs/promo.md](docs/promo.md#a-product-from-a-few-lines-of-text)

→ [docs/models.md](docs/models.md)

## Tek kural

**Kompozisyon, kare numarasından piksellere giden saf bir fonksiyondur.** Saat yok, `Math.random()` yok, kareler arasında
taşınan durum yok. `vithree lint` bunu denetler: birkaç kareyi, her birini ilk seferkinden başka bir karenin ardından ikinci kez çizer, pikseller farklıysa
`impure` hatası verir. Bu tek kısıt geri kalan her şeyi kazandırır:

- **İstediğiniz yere atlayın** — stüdyoda zaman çizelgesini sürükleyin ya da yalnızca `--frames 600-900` aralığını render edin.
- **Paralel render** — kareler aynı anda birkaç tarayıcı sekmesinde çizilir ve sırasıyla birleştirilir.
- **Yinelenebilir çıktı** — aynı kod aynı filmi render eder.

```js
import * as THREE from 'three';
import { defineComposition, interpolate, spring, Easing } from 'vithree';

export default defineComposition({
  id: 'hello', width: 1280, height: 720, fps: 30, durationInFrames: 90,

  setup({ renderer, width, height, fps }) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.z = 6;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshNormalMaterial());
    scene.add(cube);

    return {
      render({ frame }) {
        cube.scale.setScalar(spring({ frame, fps, stiffness: 120, damping: 9 }));
        cube.rotation.y = interpolate(frame, [0, 90], [0, Math.PI * 2], { easing: Easing.inOutCubic });
        renderer.render(scene, camera);
      },
    };
  },
});
```

Bunu `src/compositions/hello.js` olarak kaydedin — o klasördeki her kompozisyonu stüdyo ve CLI kendiliğinden görür.

## Çizgi filmi elle yapın

Tam denetim için filmi kod olarak yazın. `src/compositions/little-bot` 40 saniyelik bir kısa animasyondur: iki karakter, bir dünya, dokuz kamera çekimi,
dudak senkronlu diyalog, altyazılar, müzik ve ses efektleri — yaklaşık 1.000 satır, hazır dosya yok.

<p align="center"><img src="docs/media/little-bot-stills.jpg" width="100%" alt="Little Bot filminden kareler" /></p>

Yapıldığı araç takımı:

| İstediğiniz | Kullandığınız |
| --- | --- |
| Cel gölgeleme ve mürekkep konturları | `toon()`, `outline()`, `smoothNormals()` |
| Herhangi bir şeyi zaman içinde canlandırmak | `track()` anahtar kareleri, `steps()`, `pulseAt()`, `spring()`, `interpolate()` |
| Konuşan karakterler | `speech()` — dudak senkronu için `mouth(t)` de döndüren sentezlenmiş bir ses |
| Altyazı, başlık, jenerik | `createOverlay()`, `Subtitles`, `textLetters()` |
| Çekimler, kesmeler ve geçişler | `Stage` — tek dünya üzerinde birçok kamera ya da birçok dünya |
| Blender vb. araçlardan rigli modeller | `loadActor()` — kare hassasiyetinde arama ve yumuşak geçişle glTF klipleri |
| Aksiyonu izleyen bir müzik | `audio(ctx)` — bir WebAudio grafiği kurun; görselleri `ctx.beat` / `ctx.audio` sürer |

```js
// Bir replik: tek nesne sesi, ağzı ve altyazıyı sürer.
const line = speech('Whoa... a star!', { at: 8.4, pitch: 290 });
line.render(audioCtx, destination);          // audio() içinde
bot.apply({ face: { mouth: line.mouth(time) } }); // render() içinde

// Anahtar kareler: üçüncü öğe, o anahtara varan parçanın yumuşatmasıdır.
const jump = track([[0, 0], [20, 1.6, Easing.outCubic], [40, 0, Easing.inCubic]]);
bot.apply({ y: jump(frame) });

// Kareyle gezilen rigli bir glTF karakter.
const hero = await loadActor('/models/hero.glb');
hero.schedule([{ clip: 'Idle', from: 0 }, { clip: 'Run', from: 90, fade: 12 }]);
hero.seek(frame, fps);
```

→ **[Çizgi film kılavuzu](docs/cartoon-guide.md)** karakterleri, çekimleri, diyaloğu ve müziği adım adım anlatır.

## Hareketli grafik ve tanıtım filmleri

`src/compositions/showreel`, kendisi de kodla sentezlenen 120 BPM'lik bir parçaya göre kesilmiş 32 saniyelik bir kurgudur:
gürültüyle biçimlenen yanardöner bir kütle, müziğin kare kare FFT'siyle hareket eden 9.216 sütunluk bir şehir,
sonsuz bir tünel, yazı tipinin dış hatlarından çıkarılmış krom 3B yazı ve tek bir vertex shader'da 320.000 parçacık.

<p align="center"><img src="docs/media/showreel-stills.jpg" width="100%" alt="Showreel'den kareler" /></p>

## Nasıl çalışır

```
kompozisyon (three.js)
      │  render(frame)
      ▼
headless Chrome + GPU ───── paralel N sekme
      │  gl.readPixels → ikili WebSocket üzerinden ham pikseller (YUV 4:2:0, alfa için RGBA; kayıpsız, base64 yok)
      ▼
sıralı alıcı (kareleri sıraya dizer, geri basınç uygular)
      │  stdin
      ▼
ffmpeg → H.264 (bt709) + AAC → mp4
```

Ses de aynı yoldan gider: `audio(ctx)` bir WebAudio grafiği kurar, bir `OfflineAudioContext` onu render eder;
sonuç hem mp4'e eklenir hem de görseller için kare kare çözümlenir (düzey + 32 FFT bandı).

Apple M5'te 24 saniyelik 1080p30 bir çizgi film (`catch`, 731 kare) yaklaşık 10 saniyede, 16 saniyelik bir reklam
(`product-launch`, 479 kare) yaklaşık 8 saniyede render edilir, ısınma dahil; ormanda geçen bir film 30 ile 50 saniye sürer.
`--debug` sürenin nereye gittiğini yazar ([render hızı](docs/getting-started.md#render-speed)). Kurulum (insanlar, oda ışığı, kamera
yerleşimleri) filmin ilk çalıştırılmasından sonra diskte saklanır; ikinci `still` ya da `render` yaklaşık üçte bir sürede başlar.

## CLI

```bash
vithree dev                                 # stüdyo
vithree new    <name> [--template <name>] [--format reel]
vithree new    <name> --template website-launch --from <url>      # kendi sitenizden doldurulur
vithree new    <name> [--code | --blank]     # ikisi de yoksa JSON
vithree capture <url> [--device phone] [--scroll] [--click "text=New"] [--dark] [--palette]
vithree info   <composition> [--json] [--fix] # uzunluk ve, senaryolarda, her adımın zamanı ve kareleri
vithree tempo  <audio file>                 # BPM ve ilk vuruş; tanıtımları vuruşa göre kesmek için
vithree voice  <film> [--provider elevenlabs | say | import --from <dir>] [--script] [--force]
vithree render <composition> [--out out/x.mp4] [--scale 0.5] [--concurrency 4] [--loudness -14|off]
                             [--frames 600-900] [--crf 19] [--preset faster] [--encoder hardware] [--debug]
                             [--as mp4|webm|mov|gif] [--motion-blur 8] [--shutter 180]
vithree render <composition> --captions [srt|vtt|both]            # konuşmalar ayrıca out/x.srt olarak (vtt, both)
vithree render <composition> --data people.csv [--set name=value]  # satır başına bir video: filmdeki {{name}} yerleri
vithree still  <composition> [--frame 120] [--out frame.png]
vithree still  <composition> --frame 0,60,120 --out "out/frame-%d.png"
vithree lint   <composition…> [--json] [--every 1] [--strict] [--motion]   # görüntü, hareket, yazı ve zamanlama sorunları
vithree render <composition> --changed                            # yalnızca değişen kareleri çizer
vithree render <composition> --splice out/x.mp4 --frames 600-660   # adını verdiğiniz aralığı değiştirir
npm test                     # headless Chrome'da arama doğruluğu ve determinizm denetimleri
```

`"background": "transparent"` yazılan bir film (setsiz bir senaryo ya da bir reklam) ve `alpha: true` olan bir kompozisyon saydam arka planla çizilir; kendi görüntünüzün üstüne koyabilirsiniz: `render` webm (alfa kanallı VP9), `--as mov` ProRes 4444, `still` alfa kanallı PNG yazar ([kılavuz](docs/getting-started.md#a-transparent-background)).

Bu deponun içinde aynı komutlar `npm run dev`, `npm run new <name>`, `npm run render <composition> -- --scale 0.5` biçimindedir.

## Kendi klasörünüzde kullanın

Bu deponun içinde çalışmak zorunda değilsiniz. vithree'yi herhangi bir klasöre kurun ve filmlerinizi orada tutun:

Komutlar [İlk videonuz](#i̇lk-videonuz) bölümündedir. `package.json` olmayan bir klasörde önce `npm init -y` çalıştırın: yoksa npm,
`package.json` bulunan en yakın üst klasöre kurar.

Klasörünüzde `films/*.json` (`films/music`, `films/assets`, `films/voices` ile birlikte), isteğe bağlı olarak
`compositions/*.js` içinde kod kompozisyonları ve `out/` bulunur. Motor, şablonlar, yazı karakterleri ve hazır müzikler paketten gelir.

## Node'dan kullanın

```js
import { render } from 'vithree/node';

await render('welcome', { vars: { name: 'Ada' }, out: 'out/ada.mp4', captions: 'srt' });
```

Bir çağrı, bir video: sunucu, kuyruk ya da betik için. Seçenekler komut satırındakilerle aynıdır; `info`, `still` ve `lint`
de aynı yoldan gelir. → [docs/getting-started.md](docs/getting-started.md#from-node)

## TypeScript olmadan tipli

`film()`, `promo()` ve bütün API için editör tamamlaması ve denetimi `types/` klasöründe gelir. Bir kompozisyona `// @ts-check`
ekleyin; bilinmeyen bir eylem, çekim ya da şablon siz yazarken altı çizilir. JSON filmler tamamlamayı ve eylemler, çekimler,
türler, setler ve yanlış yazılmış anahtarlar için aynı denetimi `"$schema"` ile alır.

## Bulutta render

Elinizin altında Node, ffmpeg ya da Chrome yok mu? Depoyu fork'layın, tarayıcıda `films/<id>.json` dosyasını düzenleyin ya da ekleyin, sonra
**Actions → Render → Run workflow** yolunu açıp filmin kimliğini yazın. mp4 çalıştırmaya eklenir. Bir filmi değiştiren
pull request'ler de aynı yolla yarı boyutlu bir taslak alır. (GitHub'ın makinelerinde GPU yoktur; bu yüzden bir dizüstünden yavaştır.)

## Belgeler

- [Başlangıç](docs/getting-started.md) — ilk kompozisyonunuz, stüdyo, render
- [Senaryo başvurusu](docs/screenplay.md) — `film()`: kadro, eylemler, çekimler, setler, müzik
- [Reklamlar ve sosyal medya videoları](docs/promo.md) — `promo()`: şablonlar, formatlar, marka, ürünler
- [Desenler, paletler ve tasarımlar](docs/patterns.md) — `"design"`, desen aileleri, paletler
- [Çizgi film kılavuzu](docs/cartoon-guide.md) — karakterleri, çekimleri, diyaloğu ve müziği elle kurmak
- [Modeller ve manzaralar](docs/models.md) — glTF modelleri, `createLandscape`, `createOcean`, `createCity`
- [Yol haritası](ROADMAP.md) — nereye gidiyor
- [API başvurusu](docs/api.md) — `vithree`'den dışa aktarılan her şey
- [Katkıda bulunma](CONTRIBUTING.md)

Belgeler İngilizcedir.

## Durum ve sınırlar

vithree genç bir proje (v0.30). Bugün doğru olanlar:

- Yalnızca WebGL canvas'ı yakalanır. HTML/CSS katmanı yoktur; yazı ya bir canvas dokusudur ya da gerçek 3B geometridir.
- Henüz npm kayıt defterinde değil: bu depoyu klonlayın ya da GitHub'dan kendi klasörünüze kurun (yukarıya bakın).
- Düz JavaScript. Editörler için tip bildirimleri `types/` klasöründe gelir; hiçbir şey derlenmez.
- Piksel düzeyinde yinelenebilirlik aynı makinede ve aynı GPU sürücüsünde geçerlidir. İşletim sistemleri arasında, aynı yazılımsal çizici kullanılsa da geçerli değildir: CI'da Linux, Windows ve macOS'ten alınan aynı dört karenin piksellerinin %0,07 ile %3,4'ü farklıdır (PSNR 44-85 dB); farkların hepsi yazıların ve karakter yüzleri gibi küçük çizimlerin kenarlarındadır, görüntünün geri kalanı aynıdır.
- Durum biriktiren efektler (`AfterimagePass`, fizik simülasyonları) kare atlamaya dayanmaz. Onların yerine `frame`'in kapalı formdaki fonksiyonlarını kullanın.
- Render, GPU ile macOS'te (Apple Silicon), yazılımsal GL ile de her değişiklikte CI'da Linux ve Windows'ta doğrulanır (GPU'suz makineler için `VITHREE_GL=software`; çalışır, ama kare başına birkaç saniye sürer). Windows'ta ekran kartıyla denenmedi: [bildirimlerinizi bekliyoruz](https://github.com/dogukanerguner/vithree/issues/5).
- Kaynak koddaki yorumlar şimdilik Türkçedir.

Sırada ne olduğu için [yol haritasına](ROADMAP.md) bakın.

## Topluluk

- **Yaptığınızı gösterin:** [Discussions → Show and tell](https://github.com/dogukanerguner/vithree/discussions/categories/show-and-tell). İyi filmler galeriye eklenir.
- **İlk katkınızı mı arıyorsunuz?** [good first issue](https://github.com/dogukanerguner/vithree/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) etiketli işlere bakın — yeni karakterler, eşyalar, setler ve şablonlar küçük, kendi içinde tamamlanan parçalardır.
- vithree işinize yarıyorsa bir yıldız, başkalarının onu bulmasına yardım eder.

## Lisans

MIT. Desenler, paletler, ikonlar ve yazı tipleri başkalarının açık çalışmalarından gelir; bkz. [THIRD_PARTY.md](THIRD_PARTY.md).
`hero:` deseni kullanan videolar Steve Schoger'ın Hero Patterns çalışmasını anmalıdır (CC BY 4.0).
[three.js](https://threejs.org) üzerine kuruludur.
