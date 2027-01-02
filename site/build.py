"""Build the website into site/dist: static files only, no server needed.

    python site/build.py            build
    python site/build.py --serve    build and open on http://127.0.0.1:8787
"""
import base64
import contextlib
import functools
import glob
import hashlib
import html
import http.server
import io
import json
import os
import re
import shutil
import sys
import tomllib
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DIST = os.path.join(HERE, "dist")
sys.path[:0] = [HERE, ROOT]
ORDER = ["three", "monarch", "vase", "pressed", "moth", "sunprint", "candle"]
SHOWN = ["monarch", "candle", "sunprint", "three", "vase", "moth", "pressed"]                                # on the front page: first what differs most from the red tulip above
POSTER = {"monarch": 8.6}
CROP = {"three": .17, "monarch": .30, "vase": .35, "pressed": .16}         # which part of the poster the preview shows, 0 top .. 1 bottom
SITE = "https://asciiflora.com/"
DAY, TAG = "2026-12-26", "2027-01-01"                                # when the examples were published, and when they were in Turkish
# The menu of every page that has one: things to do first, then what is one's own. Links are (kind, address, words, the line under them on phones).
# "big" = a thing to do, "own" = the shelf (# = how many this device keeps), "more" = only in the opened menu on phones. A page about one day has no place here: it is in FOOT all year and in SEASON when its time has come
BAR = {
    "en": dict(home="", words=("Menu", "Close", "you are here"), links=[
        ("big", "digital-bouquet/", "Send flowers", "one sentence, an envelope, a link"), ("big", "editor/", "Editor", "build one by hand"), ("big", "video-to-ascii/", "Video to ASCII", "turn a film into letters"),
        ("own", "me/", "My pieces", "# on this device"),
        ("more", "mcp/", "For AI assistants", ""), ("more", "#examples", "Examples", ""), ("more", "privacy/", "What we store", "")]),
    "tr": dict(home="tr/", words=("Menü", "Kapat", "buradasın"), links=[
        ("big", "tr/", "Çiçek gönder", "bir cümle, bir zarf, bir link"), ("big", "tr/cicek-editoru/", "Editör", "kendin kur"), ("big", "tr/videodan-ascii/", "Videodan ASCII", "videonu harflere çevir"),
        ("own", "tr/ciceklerim/", "Çiçeklerim", "bu cihazda #"),
        ("more", "tr/yapay-zeka/", "Yapay zekâ ile", ""), ("more", "tr/#ornekler", "Örnekler", ""), ("more", "tr/gizlilik/", "Ne saklıyoruz", "")]),
}
SOURCE = "https://github.com/M1ralai/asciiflora"
FOOT = {                                                             # the end of the same pages: language -> heading, [address, words, their language if it is another one]
    "en": [("Make", [("digital-bouquet/", "Digital bouquet"), ("editor/", "Editor"), ("video-to-ascii/", "Video to ASCII"), ("ascii-flowers/", "Flowers to copy")]),
           ("Occasions", [("valentines-day/", "Valentine’s Day"), ("tr/sevgililer-gunu/", "14 Şubat", "tr")]),
           ("AI assistants", [("mcp/", "Connect an assistant"), ("mcp/#ask", "Things to ask for")]),
           ("About", [("privacy/", "What we store"), (SOURCE, "Source on GitHub")])],
    "tr": [("Yap", [("tr/", "Dijital çiçek"), ("tr/cicek-editoru/", "Editör"), ("tr/videodan-ascii/", "Videodan ASCII"), ("tr/ascii-cicekler/", "Çiçek kopyala")]),
           ("Özel günler", [("tr/sevgililer-gunu/", "14 Şubat"), ("valentines-day/", "Valentine’s Day", "en")]),
           ("Yapay zekâ", [("tr/yapay-zeka/", "Asistanını bağla"), ("tr/yapay-zeka/#ask", "Ne isteyebilirsin")]),
           ("Hakkında", [("tr/gizlilik/", "Ne saklıyoruz"), (SOURCE, "Kaynak kod GitHub’da")])],
}
KINDS = {                                                            # what a sentence can become, for every form that asks (<!-- kinds bouquet queen -->). Language -> the question, then piece: (its small film, how far down a phone cuts the tall one, its name, what one sees)
    "en": ("Which one?", {
        "bouquet": ("bouquet", 28, "Bouquet", "A bouquet of a rose, daisies, a peony and a tulip"),
        "heartbeat": ("heartbeat", 42, "Heartbeat", "A heartbeat line that becomes a red rose"),
        "two-tulips": ("two-tulips", 20, "Two tulips", "Two pink tulips leaning towards each other"),
        "queen": ("queen", 14, "Queen of hearts", "A queen of hearts playing card with a rose in front"),
        "same-moon": ("same-moon", 30, "The same moon", "A full moon above water")}),
    "tr": ("Hangisi olsun?", {
        "lale": ("lale", 11.5, "Lale", "Kırmızı bir lale"),
        "buket": ("bouquet", 28, "Buket", "Gül, papatya, şakayık ve laleden bir buket"),
        "kalbim": ("heartbeat", 42, "Kalp atışı", "Kırmızı bir güle dönüşen kalp atışı çizgisi"),
        "iki-lale": ("two-tulips", 20, "İki lale", "Birbirine yaklaşan iki pembe lale"),
        "kupa-kizi": ("queen", 14, "Kupa kızı", "Önünde gül olan bir kupa kızı kartı"),
        "ay": ("same-moon", 30, "Aynı ay", "Suyun üstünde bir dolunay")}),
}
PLAIN = {                                                            # the flowers to copy (site/plain/, drawn by plain.py): file -> their names. And the words around them: the question, the places with their width, the button, what it says afterwards
    "rose": ("rose", "gül"), "tulip": ("tulip", "lale"), "daisy": ("daisy", "papatya"), "butterfly": ("butterfly", "kelebek"), "sunflower": ("sunflower", "ayçiçeği"), "bouquet": ("bouquet", "buket"),
    "lily": ("lily", "zambak"), "monarch": ("monarch butterfly", "kral kelebeği"), "poppy": ("poppy", "gelincik"), "cosmos": ("cosmos", "kozmos"), "luna-moth": ("luna moth", "ay güvesi"), "anemone": ("anemone", "anemon")}
PLACES = {"en": ("Where will you paste it?", {24: "Message", 40: "Comment, README", 60: "Wide window"}, "# wide", "Copy", "Copied", "# is copied.", "larger"),
          "tr": ("Nereye yapıştıracaksın?", {24: "Mesaj", 40: "Yorum, README", 60: "Geniş pencere"}, "eni # harf", "Kopyala", "Kopyalandı", "Kopyalandı: #.", "büyüt")}
SEASON = [                                                           # a line on the front pages while its time lasts, by the clock of whoever looks: (month, day) of the first and the last day, language -> address, words
    ((1, 15), (2, 14), {"en": ("valentines-day/", "For Valentine’s Day: a heartbeat that becomes a rose"), "tr": ("tr/sevgililer-gunu/", "14 Şubat için: güle dönüşen bir kalp atışı")}),
]
NARROW = 360                                                         # the smaller width of the pictures in a row, in pixels. The large one is 540
ABOUT = {                                                            # headline, one line for search results, the paragraphs of the page, and the sentence in its empty field
    "three": ("Animated ASCII tulips written with your own sentence", "Three red ASCII art tulips rise from below. Every petal repeats one sentence. Watch the video, or put in your own words.",
              ["Three tulips come up one after another. From a distance they are flowers, up close every line of the petals reads: one for you, one for me, one for the table.",
               "To make it yours, write another sentence in the field. All three tulips follow."], "one for you, one for me, one for the table"),
    "monarch": ("ASCII butterfly animation: a monarch visits a vase", "A monarch butterfly made of text characters flies in, lands on a daisy, beats its wings and leaves again. Free to change and download.",
                ["A vase surfaces, three daisies grow, and a monarch flies in and sits down on the tallest. It beats its wings twice, one daisy loses petals, and it leaves.",
                 "Each of these is an event on the timeline. In the editor you can choose another butterfly and decide how fast and how far it beats its wings."], "you stayed a little longer"),
    "vase": ("ASCII bouquet: a vase of flowers made of characters", "A bouquet with a peony, a lily, a poppy and daisies in a vase, drawn and animated with text characters in a quiet green.",
             ["Six flowers of different kinds share one vase. Their stems cross in its neck, like in a bouquet tied by hand.", "Move the point where the stems meet and the whole bouquet follows."], "there was room for one more"),
    "pressed": ("A text art tulip on paper, like a pressed flower", "One red tulip made of a repeated sentence opens on warm paper. Animated text art you can fill with your own letter.",
                ["One tulip opens on the colour of old paper, with a small line above it: kept between two pages. Its petals say: some days stay open long after the light has gone.",
                 "It is the simplest example, and the best one to turn into a letter to someone."], "some days stay open long after the light has gone"),
    "moth": ("Animated ASCII moth above a poppy at night", "A pale moth made of characters opens its wings above a poppy. A dark, slow ASCII art animation, free to change.",
             ["A moth opens its wings in moonlight above a single poppy. The veins of the wings are made of very small characters that follow their direction.", "It breathes slowly. In the editor you can make it restless, or let it fly somewhere else."], "leave the light on"),
    "sunprint": ("ASCII cosmos and fern as a blue cyanotype", "White cosmos flowers and a fern grow on Prussian blue, like a sun print, drawn with text characters.",
                 ["Cosmos flowers and a fern grow on the blue of a cyanotype, the old way of printing plants with sunlight.", "The fern uncurls from the bottom while the flowers open above it."], "we had no plans that summer"),
    "candle": ("ASCII flower close-up in candlelight", "A dark red flower too large for the frame opens in warm light and drops a few petals. ASCII art animation as an MP4.",
               ["One ranunculus, too large for the picture, opens in the light of a candle and lets a few petals go.", "Nothing here is a photo: the folds and shadows are only the choice and colour of letters."], "stay a little"),
}
ORNEK = {                                                            # the same for the Turkish page of each example, its name in the address first. The words in the pictures are those of the Turkish editor (in_turkish)
    "three": ("uc-lale", "Kendi cümlenle yazılan ASCII laleler", "Üç kırmızı ASCII lale alttan yükseliyor. Her yaprak bir cümleyi tekrar ediyor. Videoyu izle ya da kendi sözlerini koy.",
              ["Üç lale birbiri ardına yükseliyor. Uzaktan bakınca çiçek, yakından bakınca her satırında şu yazıyor: biri sana, biri bana, biri masaya.",
               "Senin olsun istersen alana başka bir cümle yaz. Üç lale de onu söyler."], "biri sana, biri bana, biri masaya"),
    "monarch": ("kral-kelebegi", "ASCII kelebek animasyonu: vazoya gelen kral kelebeği", "Harflerden oluşan bir kral kelebeği uçup geliyor, bir papatyaya konuyor, kanat çırpıyor ve gidiyor. Değiştirmesi de indirmesi de ücretsiz.",
                ["Önce bir vazo beliriyor, içinde üç papatya büyüyor. Sonra bir kral kelebeği gelip en uzununa konuyor. İki kez kanat çırpıyor, papatyalardan biri yaprak döküyor, kelebek de uçup gidiyor.",
                 "Bunların her biri zaman çizelgesinde ayrı bir olay. Editörde başka bir kelebek seçebilir, ne hızla ve ne kadar kanat çırpacağına karar verebilirsin."], "biraz daha kaldın"),
    "vase": ("vazo", "Harflerden bir vazo dolusu çiçek: ASCII buket", "Vazoda şakayık, zambak, gelincik ve papatyalardan bir buket. Hepsi harflerden çizildi, sakin bir yeşilin önünde hareket ediyor.",
             ["Altı ayrı çiçek aynı vazoda. Sapları, elde bağlanmış bir buketteki gibi vazonun boynunda kesişiyor.", "Sapların buluştuğu noktayı oynatırsan bütün buket peşinden gelir."], "bir kişilik daha yer vardı"),
    "pressed": ("kurutulmus-lale", "Kâğıtta harflerden bir lale, kurutulmuş çiçek gibi", "Tekrar eden bir cümleden oluşan kırmızı bir lale, eski bir kâğıdın üstünde açıyor. İçine kendi mektubunu yazabilirsin.",
                ["Eski kâğıt renginde tek bir lale açıyor, üstünde küçük bir satır var: iki sayfanın arasında saklandı. Yapraklarında şu yazıyor: bazı günler ışık gittikten sonra da açık kalır.",
                 "En sade örnek bu. Birine mektup yazmak için de en uygunu."], "bazı günler ışık gittikten sonra da açık kalır"),
    "moth": ("guve", "Gece vakti bir gelinciğin üstünde ASCII güve", "Harflerden oluşan soluk bir güve, bir gelinciğin üstünde kanatlarını açıyor. Karanlık ve yavaş bir ASCII animasyon, değiştirmesi ücretsiz.",
             ["Bir güve, ay ışığında tek bir gelinciğin üstünde kanatlarını açıyor. Kanatlarındaki damarlar, damarın yönünü izleyen çok küçük karakterlerden oluşuyor.", "Yavaş yavaş nefes alıyor. Editörde onu huzursuz yapabilir ya da başka bir yere uçurabilirsin."], "ışığı açık bırak"),
    "sunprint": ("mavi-baski", "Mavi baskı gibi ASCII kozmos ve eğrelti otu", "Beyaz kozmos çiçekleri ve bir eğrelti otu, güneş baskısındaki gibi koyu mavinin üstünde büyüyor. Hepsi harflerden çizildi.",
                 ["Kozmos çiçekleri ve bir eğrelti otu, siyanotipin mavisi üstünde büyüyor. Siyanotip, bitkilerin izini güneş ışığıyla kâğıda çıkarmanın eski bir yolu.", "Eğrelti otu alttan kıvrıla kıvrıla açılırken çiçekler de üstünde açıyor."], "o yaz hiç planımız yoktu"),
    "candle": ("mum-isigi", "Mum ışığında yakından bir ASCII çiçek", "Kareye sığmayan koyu kırmızı bir çiçek sıcak ışıkta açıyor ve birkaç yaprak döküyor. MP4 olarak inen bir ASCII animasyon.",
               ["Resme sığmayacak kadar büyük bir düğün çiçeği, mum ışığında açıyor ve birkaç yaprağını bırakıyor.", "Burada fotoğraf yok: kıvrımlar da gölgeler de sadece harflerin seçiminden ve renginden oluşuyor."], "biraz daha kal"),
}
TWIN = {"": "tr/", "editor/": "tr/cicek-editoru/", "video-to-ascii/": "tr/videodan-ascii/", "ascii-flowers/": "tr/ascii-cicekler/", "me/": "tr/ciceklerim/", "valentines-day/": "tr/sevgililer-gunu/", "mcp/": "tr/yapay-zeka/",
        "privacy/": "tr/gizlilik/", **{f"examples/{n}/": f"tr/ornekler/{ORNEK[n][0]}/" for n in ORDER}}      # the same page in English and in Turkish. Digital bouquet is only English: in Turkish the front page is the gift page. The Turkish ones stood in the root at first, their old addresses lead on (src/_redirects)
TWIN |= {tr: en for en, tr in TWIN.items()}
LISTED = ["", "tr/", "digital-bouquet/", *(p for en in ("valentines-day/", "video-to-ascii/", "ascii-flowers/", "editor/", "mcp/", "privacy/") for p in (en, TWIN[en])), *(f"examples/{n}/" for n in ORDER), *(TWIN[f"examples/{n}/"] for n in ORDER)]      # what search engines are told about: not the shelf and not the pages behind a link


def card(path, state, name):
    """The picture that messengers show next to a link: the piece on its own ground, 1200 x 630. name: of the example."""
    from PIL import Image

    from asciiflora.looks import LOOKS
    ground = state.get("look", {}).get("ground") or LOOKS[state["look"]["name"]]["ground"]
    img, poster = Image.new("RGB", (1200, 630), ground), Image.open(path + ".webp").convert("RGB")
    crop = poster.resize((760, round(760 * poster.height / poster.width)), Image.LANCZOS)
    top = round((crop.height - 630) * CROP.get(name, .3))
    img.paste(crop.crop((0, top, 760, top + 630)), (440 if name == "candle" else 220, 0))
    img.save(path + ".jpg", quality=86)


@functools.cache
def sentences():
    """What the Turkish editor says, by the English sentence (site/src/assets/*-tr.js)."""
    plain, out = lambda x: x.replace("\\'", "'").replace("\\n", "\n"), {}
    for name in ("palettes-tr", "editor-tr"):
        with open(os.path.join(HERE, "src", "assets", name + ".js"), encoding="utf-8") as f:
            out |= {plain(quoted or bare): plain(tr) for quoted, bare, tr in re.findall(r"(?:'((?:[^'\\\n]|\\.)*)'|\b(\w+)): '((?:[^'\\\n]|\\.)*)'", f.read())}
    return out


def in_turkish(piece, key=""):
    """-> an example as the Turkish editor shows it: its title, its lines, and the words in its petals (the first lines of editor.js)"""
    if isinstance(piece, dict):
        return {k: in_turkish(v, k) for k, v in piece.items()}
    if isinstance(piece, list):
        return [in_turkish(v, key) for v in piece]
    if isinstance(piece, str) and piece.startswith("text:"):
        return f"text:{sentences().get(piece[5:].strip(), piece[5:].strip())} "
    return sentences().get(piece, piece) if isinstance(piece, str) and key in ("title", "text") else piece


def speaks(piece):
    """-> whether words can be read in the picture of an example. Then it has another film and another picture in Turkish."""
    return in_turkish(piece) != piece | {"piece": in_turkish(piece["piece"])}


MENU = ["flowers", "butterflies", "figures", "cards", "symbols", "sky", "water", "weather"]         # the order on the page
FAR = {"a cloud of butterflies": (-1, .72), "luna moth": (.1, .9), "birdwing": (-1.2, 1), "blue morpho": (-1.2, 1), "monarch": (-1, 1), "swallowtail": (-.7, 1), "peacock": (-1, 1), "admiral": (-1, 1),
       "cabbage white": (-1, 1.15), "glasswing": (-1, 1), "owl butterfly": (-1, 1), "atlas moth": (-1, 1), "death's-head moth": (-1, 1), "a butterfly that roams": (-1, 1.6), "angel": (-0.3, 0.6), "praying angel": (-0.2, 0.6), "angel with open arms": (-0.6, 0.86), "angel in flight": (-0.4, 0.84), "falling angel": (0.2, 0.8), "fallen angel": (0.4, 0.8),
       "hooded figure": (0.3, 0.66), "falling feathers": (-3, 1), "full moon": (-3, 1.6), "crescent": (-3, 1.8), "sun": (-3, 1.6), "plain sun": (-3, 1.8),
       "yin yang": (-1, 1.6), "hourglass": (-.5, 1.25), "compass": (-1, 1.3), "paper boat": (2.6, 1.5), "boat with a name": (2.4, 1.3), "white swan": (2.2, 1.5), "black swan": (2.2, 1.5),
       "black and white swans": (2.2, 1.15), "a hand of cards": (.4, .95), "ring of cards": (-.5, .95), "a deck of tarot": (0, 1), "one firefly": (-1, 1.2), "heartbeat": (0, 1), "water": (1.5, 1), "still water": (1.5, 1),
       "wall of tarot": (0, .8), "wall of playing cards": (0, .8)}


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


FAQ = {                                                              # shown on the page and given to search engines in the same words
    "home": [
        ("How do I make an ASCII art flower animation?", "Write a sentence at the top of this page and press “Make it bloom”. A tulip opens whose petals are set in it, and you can send it as a link or save it as an MP4. In the editor you choose the flowers, the colours and what happens to them."),
        ("Is asciiflora free?", "Yes. You need no account, there is no watermark and no limit on the number of videos."),
        ("Can I save my work?", "Yes. The editor keeps your last drafts in your browser. With a free account, a name and a password without an e-mail address, you can save pieces, open them on any device and send a short link."),
        ("What can it draw?", "Ten kinds of flowers, ferns and leaves, fourteen butterflies and moths, angels, tarot and playing cards, a card with your own words, the moon and the sun, swans, boats, an hourglass, rain and snow. Any of them can turn into any other."),
        ("Can it turn a photo or video into ASCII?", "Yes, on the page Video to ASCII: https://asciiflora.com/video-to-ascii/. The editor itself draws its own things from a description."),
        ("Can I copy an ASCII flower as text?", "Yes: https://asciiflora.com/ascii-flowers/. Twelve flowers and butterflies in three sizes, for a message, a comment or a README."),
        ("Can I post the videos on Instagram or TikTok?", "Yes. The usual format is 1080 by 1920 at 30 frames per second, which Reels, TikTok and Shorts take as it is. Square and wide formats exist too."),
        ("Can ChatGPT or Claude make one for me?", "Yes. asciiflora has an MCP server at https://asciiflora.com/mcp. Add it to an assistant that supports MCP, describe what you want, and you get a link that plays the piece."),
    ],
    "digital-bouquet": [
        ("What is a digital bouquet?", "Flowers that arrive as a link or a video instead of in paper. Here every petal is written with a sentence of yours, and the flowers open when the link is opened."),
        ("Is it free?", "Yes. No account, no watermark, no limit."),
        ("Does the other person need an app?", "No. The link opens in the browser of any current phone or computer."),
        ("Can I change it after sending?", "The ordinary link contains the bouquet itself, so a change needs a new link. With a free account you get a short link that always shows what you saved last."),
        ("Does the link expire?", "No. It works for as long as asciiflora.com is online. If you want to be sure to keep it, download the video."),
        ("Can I add music or photos?", "No. It draws flowers with text characters and has no sound. You can add music to the video in Instagram or TikTok."),
    ],
    "tr": [
        ("ASCII çiçek nedir?", "Harflerden ve işaretlerden çizilen çiçek. Burada çiçekler üç boyutlu hesaplanır, açar ve rüzgârda sallanır, ama her şey yazıdan oluşur."),
        ("Ücretli mi?", "Hayır. Üyelik, filigran ya da video sınırı yok."),
        ("Karşıdakinin uygulama indirmesi gerekiyor mu?", "Hayır. Link telefonun tarayıcısında açılır."),
        ("Instagram’da paylaşabilir miyim?", "Evet. Video 1080 × 1920 boyutunda iner, Reels, hikâye ve TikTok için hazırdır. Müziği orada eklersin."),
        ("Fotoğrafımı ya da videomu ASCII’ye çevirir mi?", "Evet, ayrı bir sayfada: https://asciiflora.com/tr/videodan-ascii/. Video cihazından çıkmaz. Editör ise kendi çiçeklerini, kelebeklerini ve kartlarını çizer."),
        ("Kopyalayıp yapıştıracağım düz yazı çiçek var mı?", "Evet: https://asciiflora.com/tr/ascii-cicekler/. On iki çizim, üç boy: mesaj, yorum ya da README için."),
        ("Yazdıklarımı başkası görür mü?", "Yalnızca linki verdiğin kişiler. Cümlen linkin içindedir. Hesap açıp kaydedersen eser bizde saklanır, ama sen link vermedikçe gizli kalır."),
    ],
    "valentines-day": [
        ("Is it free?", "Yes. No account, no watermark, no limit."),
        ("Does the other person need an app?", "No. The link opens in the browser of any current phone or computer. The flower is drawn there, which takes a moment the first time."),
        ("Can I make it now and send it on the 14th?", "Yes. Keep the link and send it when you like. It does not expire, and nobody sees it before you send it."),
        ("Can I print it?", "Yes. When you send it, there is a QR code beside the link. It opens the envelope, so it works on a card or next to real flowers."),
        ("Can other people read my note?", "Everyone who has the link can. The words are inside the link and are not uploaded to us. Only a short link, made with an account, stores the piece on our server."),
    ],
    "tr/sevgililer-gunu": [
        ("Ücretli mi?", "Hayır. Üyelik, filigran ya da sınır yok."),
        ("Sevgilimin uygulama indirmesi gerekiyor mu?", "Hayır. Link telefonun tarayıcısında açılır. Çiçek orada çizildiği için ilk açılış biraz sürebilir."),
        ("Şimdi yapıp 14 Şubat’ta gönderebilir miyim?", "Evet. Linki sakla, istediğin zaman gönder. Süresi dolmaz, sen göndermeden kimse görmez."),
        ("Yazdırabilir miyim?", "Evet. “Gönder” düğmesi linkin yanında bir QR kod da verir. Kod zarfı açar, karta ya da gerçek çiçeğin yanına koyabilirsin."),
        ("Notumu başkası okuyabilir mi?", "Linki bilen herkes okuyabilir. Yazdıkların linkin içindedir, bize yüklenmez. Yalnızca hesapla yapılan kısa linkte eser bizim sunucuda saklanır."),
    ],
    "video-to-ascii": [
        ("Is my video uploaded?", "No. It is read, converted and written by your own browser. Neither the film nor the result reaches us."),
        ("What does it cost?", "Nothing. No account, no watermark."),
        ("How long may the video be?", "Up to 60 seconds of it at a time. Choose where it starts and how long it runs."),
        ("Can it write the picture with my own words?", "Yes. Open Letters and write them. The sentence runs through the picture line by line; large letters are easier to read."),
        ("Can I keep the original colours?", "Yes. The first of the colours is the film as it is. With a palette, everything in the film moves to a few colours that were calculated to go together."),
        ("Does it keep the sound?", "Yes, if your browser can write sound: current Chrome, Edge and Safari can. Otherwise the MP4 is silent and the page says so. Untick “keep the sound” under Frame to leave it out."),
        ("Which files can it open?", "Whatever your browser plays: MP4 and MOV from phones nearly always, WebM mostly. Photos as JPEG, PNG or WebP."),
        ("What size is the result?", "1080 pixels on the short side: 1080 by 1920 for a video held upright, which fits Reels, TikTok and Shorts."),
    ],
    "tr/videodan-ascii": [
        ("Videom bir yere yükleniyor mu?", "Hayır. Videoyu kendi tarayıcın okur, çevirir ve yazar. Ne video ne de sonucu bize ulaşır."),
        ("Ücretli mi?", "Hayır. Üyelik de yok, filigran da."),
        ("Video ne kadar uzun olabilir?", "Bir seferde en fazla 60 saniyesi çevrilir. Nereden başlayacağını ve ne kadar süreceğini sen seçersin."),
        ("Görüntüyü kendi sözlerimle yazabilir mi?", "Evet. “Harfler”i aç ve sözlerini yaz. Cümlen görüntünün içinde satır satır akar. Harfler büyük olunca daha kolay okunur."),
        ("Kendi renkleri kalabilir mi?", "Evet. Renklerin ilki videonun çekildiği hâlidir. Bir palet seçersen videodaki her şey, birbirine yakışsın diye hesaplanmış birkaç renge geçer."),
        ("Sesi kalıyor mu?", "Tarayıcın ses yazabiliyorsa evet: güncel Chrome, Edge ve Safari yazabiliyor. Yazamıyorsa MP4 sessiz iner, sayfa da bunu söyler. Sesi istemiyorsan “Çerçeve”nin altındaki “sesi kalsın” işaretini kaldır."),
        ("Hangi dosyaları açar?", "Tarayıcın neyi oynatıyorsa onu: telefonların MP4 ve MOV dosyalarını neredeyse her zaman, WebM’i çoğu zaman. Fotoğraflarda JPEG, PNG ya da WebP."),
        ("Hangi boyutta iniyor?", "Kısa kenarı 1080 piksel. Dik çekilmiş bir video 1080’e 1920 iner, bu da Reels, TikTok ve Shorts’a uyar."),
    ],
    "ascii-flowers": [
        ("How do I paste one into WhatsApp or Discord?", "Choose “Message”, press “Copy” and paste. The flower then stands between two rows of three backticks. They tell WhatsApp, Discord, Telegram and Slack to use letters of equal width."),
        ("Why does my flower look crooked?", "It needs letters that are all equally wide. Paste it into a code block, or choose a typewriter font such as Courier or Consolas. Where there are no such letters, only the flowers in one line stay in shape."),
        ("Is it free?", "Yes. No account, and nothing to download."),
        ("How are they drawn?", "By rules, as with a pen. For every spot the engine knows which way an edge runs, where it crosses the letter and how dark the place is. An upright edge becomes a bracket, a slanting one a slash, the heart of a flower a mass of @."),
        ("Can I have one made of my own words?", "Yes, moving and in colour: https://asciiflora.com/digital-bouquet/. Every petal is set in your sentence, and you can send it as a link or save it as a video."),
        ("Can it turn my photo into text?", "Into a picture or a video made of letters, yes: https://asciiflora.com/video-to-ascii/. It saves an image or an MP4, not text to copy."),
    ],
    "tr/ascii-cicekler": [
        ("WhatsApp’a ya da Discord’a nasıl yapıştırırım?", "“Mesaj”ı seç, “Kopyala”ya bas ve yapıştır. Çiçeğin üstüne ve altına üçer ters tırnak eklenir. WhatsApp, Discord, Telegram ve Slack bunu görünce bütün harfleri eşit genişlikte gösterir."),
        ("Çiçeğim neden yamuk duruyor?", "Bütün harflerin eşit genişlikte olması gerekiyor. Kod bloğuna yapıştır ya da Courier, Consolas gibi bir daktilo yazı tipi seç. Böyle bir yazı tipi olmayan yerde yalnızca tek satırlık çiçekler düzgün durur."),
        ("Ücretli mi?", "Hayır. Üyelik yok, indirecek bir şey de yok."),
        ("Nasıl çiziliyorlar?", "Kalemle çizer gibi, kurallarla. Motor her noktada kenarın hangi yöne gittiğini, harfin neresinden geçtiğini ve oranın ne kadar koyu olduğunu bilir. Dik bir kenar parantez olur, eğik bir kenar bölü işareti, çiçeğin göbeği de @."),
        ("Kendi cümlemden de olur mu?", "Olur, hem renkli hem hareketli: https://asciiflora.com/tr/. Her yaprağı senin cümlenden oluşur, link olarak gönderir ya da video olarak indirirsin."),
        ("Fotoğrafımı yazıya çevirir mi?", "Harflerden oluşan bir resme ya da videoya çevirir: https://asciiflora.com/tr/videodan-ascii/. Sonucu resim ya da MP4 olarak iner, kopyalanacak yazı olarak değil."),
    ],
    "mcp": [
        ("What is the MCP address of asciiflora?", "https://asciiflora.com/mcp. It uses Streamable HTTP and needs no key and no sign-in."),
        ("What does it cost?", "Nothing. Your assistant may have its own plan and limits."),
        ("Where does the drawing happen?", "In the browser of whoever opens the link. The assistant writes a recipe of about a page, the server checks it, and the link contains the whole recipe."),
        ("What happens to my words?", "They pass through your assistant and through the asciiflora server, which checks the recipe and keeps none of it. It only notes that a piece was made, and when. The recipe then lives in the link, so everyone who has the link can read it."),
        ("Can the assistant see the result?", "Not yet. It gets measurements back, such as how much of the picture a flower fills, but no image. Watch the piece before you send it on, and tell the assistant what to change."),
        ("How do I change a piece I already have?", "Give its link to the assistant and say what should be different. Or press “Make your own” below the piece and change it by hand in the editor."),
        ("Does it make videos or images from photos?", "No. It draws its own flowers, butterflies, figures and cards with text characters, and has no sound."),
    ],
    "tr/yapay-zeka": [
        ("asciiflora’nın MCP adresi ne?", "https://asciiflora.com/mcp. Streamable HTTP kullanır, anahtar da giriş de istemez."),
        ("Ücretli mi?", "Hayır. Yalnız asistanının kendi planı ve sınırları olabilir."),
        ("Çizim nerede yapılıyor?", "Linki açan kişinin tarayıcısında. Asistan bir sayfa kadar bir tarif yazar, sunucu onu denetler, tarifin tamamı da linkin içinde durur."),
        ("Yazdıklarıma ne oluyor?", "Asistanından ve asciiflora sunucusundan geçer. Sunucu tarifi denetler ve saklamaz. Yalnızca bir çizim yapıldığını ve saatini not eder. Tarif bundan sonra linkin içindedir, yani linki bilen herkes okuyabilir."),
        ("Asistan sonucu görebiliyor mu?", "Henüz değil. Ona ölçümler döner, çiçeğin resmin ne kadarını doldurduğu gibi, ama resmin kendisi dönmez. Göndermeden önce bir de sen izle ve neyin değişeceğini asistana söyle."),
        ("Elimdeki bir çizimi nasıl değiştiririm?", "Linkini asistana ver ve neyin farklı olmasını istediğini söyle. Ya da çizimin altındaki “Sen de yap” düğmesine bas, editörde elinle değiştir."),
        ("Fotoğraftan video ya da resim yapıyor mu?", "Hayır. Kendi çiçeklerini, kelebeklerini, figürlerini ve kartlarını harflerle çizer. Sesi yoktur."),
    ],
}


def questions(name):
    """-> the questions as HTML, each closed until someone wants its answer, and as data"""
    def way(m):                                                      # an address of ours leads there, except on its own page and on the same page in the other language
        to = m[1].strip("/")
        return m[0] if name in (to, TWIN.get(to + "/", "").strip("/")) else f'<a href="{up}{to}/">{m[0]}</a>'
    up = "" if name == "home" else "../" * (name.count("/") + 1)
    rows = "".join(f"<details><summary>{html.escape(q)}</summary><div><p>{re.sub(re.escape(SITE) + '([a-z/-]+)', way, html.escape(a))}</p></div></details>" for q, a in FAQ[name])
    return f'<div class="ways">{rows}</div>', {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in FAQ[name]]}


def tongue(to):
    """-> the language of the page at this address. All that is Turkish stands below tr/, except what a sent link opens: those two are short"""
    return "tr" if to.startswith(("tr/", "hediye/", "cicek/")) else "en"


def link(page, up, to, words, lang="", kind=""):
    """A link on the page at this address. up = the way from there to the front page: "", "../", or "/". lang: the words are in another language than the page.
    A page in another language is announced. A page that is only there in English leads whoever reads the site in Turkish back to the Turkish pages (data-tr, account.js)."""
    (path, _, place), there = to.partition("#"), "" if "//" in to or tongue(to) == tongue(page) else tongue(to)
    back = "" if page in TWIN or path not in TWIN or "tr" in (tongue(page), tongue(to)) else TWIN[path] + (place and "#" + {"examples": "ornekler"}.get(place, place))
    return ("<a" + (f' class="{kind}"' if kind else "") + f' href="{to if "//" in to else up + to or "./"}"' + (f' data-tr="{up}{back}"' if back else "") + (' aria-current="page"' if to == page else "")
            + (f' hreflang="{there}"' if there else "") + (f' lang="{lang}"' if lang else "") + f">{words}</a>")


def twin(page, lang):
    """-> address, name and code of the other language, for the page at this address"""
    other, name = ("tr", "Türkçe") if lang == "en" else ("en", "English")
    return TWIN.get(page, BAR[other]["home"]), name, other


def menu(page, lang, up):
    """The menu for the page at this address: one line, and on phones a word that opens it. The browser does that by itself; the script only adds the number."""
    bar, at = BAR[lang], functools.partial(link, page, up)
    show, shut, here = bar["words"]

    def under(kind, to, line):
        line = here if to == page else line
        if kind == "more" or not line:
            return ""
        return f' <small id="kept" data-say="{line}"></small>' if kind == "own" and to != page else f" <small>{line}</small>"
    return (f'<nav>{at(bar["home"], "asciiflora", kind="mark")}<button type="button" popovertarget="menu"><span>{show}</span><span>{shut}</span></button>'
            + '<div id="menu" popover>' + "".join(at(to, words + under(kind, to, line), kind=kind) for kind, to, words, line in bar["links"]) + at(*twin(page, lang), kind="tongue")
            + f'</div></nav>\n  <script type="module" src="{up}assets/menu.js"></script>')


def foot(page, lang, up):
    """What stands at the end of the page at this address. The other language is the last link."""
    *first, (about, links) = FOOT[lang]
    parts = [f"<section><h2>{head}</h2>" + "".join(link(page, up, *x) for x in rows) + "</section>" for head, rows in (*first, (about, [*links, twin(page, lang)]))]
    return f'<footer class="foot"><div>{"".join(parts[:2])}</div><div>{"".join(parts[2:])}</div></footer>'


def kinds(lang, up, names, later=False):
    """What one can choose from in a form, the first one chosen. Their small films come after the page (words.js). later: inside something closed, where films and pictures wait until it is opened."""
    ask, all_ = KINDS[lang]
    rows, wait, quiet = [], *(("data-", ' class="unseen"') if later else ("", ""))
    for n in names:
        small, cut, name, sight = all_[n]
        with open(os.path.join(HERE, "pieces", n + ".json"), encoding="utf-8") as f:
            say = json.load(f)["glyphs"]["materials"]["petal"].removeprefix("text:").strip()
        poster = f"clips/{n}.webp" if os.path.exists(os.path.join(HERE, "src", "clips", n + ".webp")) else f"media/{n}.webp"
        rows.append(f'<label title="{sight}"><input type="radio" name="kind" value="{n}" data-piece="{{piece:{n}}}" data-say="{html.escape(say)}" data-film="{up}clips/{n}.mp4" data-poster="{up}{poster}" data-cut="{cut}%"{" checked" * (not rows)}>'
                    f'<video data-src="{up}clips/{small}-small.mp4" {wait}poster="{up}clips/{small}-small.webp" width="300" height="400" autoplay muted loop playsinline aria-hidden="true"></video><span>{name}</span></label>')
    return f'<fieldset class="kinds"><legend{quiet}>{ask}</legend>{"".join(rows)}</fieldset>'


def plain(lang):
    """The gallery of the flowers that can be copied. Every size stands in the page as text, the style shows the one that is chosen (app.css), and the script only copies."""
    ask, places, wide, press, done, said, larger = PLACES[lang]
    chosen = lambda n: " checked" if n == 40 else ""
    sizes = "".join(f'<label><input type="radio" name="size" value="{n}"{chosen(n)}><span>{place}</span><small>{wide.replace("#", str(n))}</small></label>' for n, place in places.items())
    rows = []
    for name, names in PLAIN.items():
        word, art, size = names[lang == "tr"], "", ""
        for n in places:
            with open(os.path.join(HERE, "plain", f"{name}-{n}.txt"), encoding="utf-8") as f:
                text = f.read().rstrip("\n")
            lines = text.split("\n")
            most = max(map(len, lines))
            art += f'<pre data-n="{n}" style="--w:{most};--h:{len(lines)}">{html.escape(text, quote=False)}</pre>'
            size += f'<small data-n="{n}">{most} × {len(lines)}</small>'
        rows.append(f'<li id="{name}"><div class="art">{art}<button class="grow" aria-expanded="false" aria-label="ASCII {word}, {larger}"></button></div><h2>ASCII {word}</h2>{size}<button class="b copy">{press}</button></li>')
    return (f'<fieldset class="sizes"><legend>{ask}</legend>{sizes}</fieldset>\n    <script>if (matchMedia("(pointer: coarse)").matches) document.querySelector("[name=size]").checked = true;</script>'
            f'\n    <ul class="plain" data-copied="{done}" data-said="{said}">{"".join(rows)}</ul>\n    <p class="unseen" id="said" role="status"></p>')


def season(lang, up):
    """The lines for days that are near. The browser of whoever looks decides, so nobody has to deploy on the first and on the last day."""
    return "".join(f'<p class="season" hidden><a href="{up}{to[lang][0]}">{to[lang][1]}</a></p><script>{{ const d = new Date(), day = 100 * d.getMonth() + d.getDate(); document.currentScript.previousElementSibling.hidden = day < {100 * (a[0] - 1) + a[1]} || day > {100 * (z[0] - 1) + z[1]}; }}</script>'
                   for a, z, to in SEASON)


def narrow(text):
    """Pictures that stand small in a row are offered in a second width, so that phones fetch less. The sizes are those of .wall and .mine in app.css."""
    def both(m):
        sizes = "(max-width: 480px) 37vw, (max-width: 760px) 27vw, 18vw" if m[1] == "<figure>" else "(max-width: 560px) 46vw, 300px"
        return f'{m[1]}<img src="{m[2]}.webp" srcset="{m[2]}-{NARROW}.webp {NARROW}w, {m[2]}.webp 540w" sizes="{sizes}"'
    return re.sub(r'(<figure>|<a class="face tall"[^>]*>)<img src="([^"]*media/[\w-]+)\.webp"', both, text)


def first(text):
    """The large film of a page begins with a picture, which is the first thing to see. The browser hears of it before everything else. Small films are aria-hidden."""
    film = next((v for v in re.findall("<video[^>]*>", text) if 'aria-hidden="true"' not in v and " poster=" in v), None)
    if not film:
        return text
    poster = re.search(' poster="([^"]*)"', film)[1]
    return text.replace('<link rel="stylesheet"', f'<link rel="preload" as="image" fetchpriority="high" href="{poster}">\n<link rel="stylesheet"', 1)


def pair(page, text):
    """A page that is there in both languages names the other one for search engines, below its own address. Some say it themselves."""
    if page not in TWIN or "hreflang" in text.partition("<body")[0]:
        return text
    en, tr = (page, TWIN[page]) if tongue(page) == "en" else (TWIN[page], page)
    return re.sub('<link rel="canonical"[^>]*>\n', lambda m: m[0] + "".join(f'<link rel="alternate" hreflang="{code}" href="{SITE}{to}">\n' for code, to in (("en", en), ("tr", tr), ("x-default", en))), text, count=1)


def menus():
    """Menu and end for every page that asks for them with <!-- nav --> and <!-- foot -->, and what is near for <!-- season -->."""
    for path in glob.glob(os.path.join(DIST, "**", "*.html"), recursive=True):
        with open(path, encoding="utf-8") as f:
            text = f.read()
        if "<!-- nav -->" not in text:
            continue
        page = os.path.relpath(path, DIST).replace(os.sep, "/").removesuffix("index.html")
        up = "/" if page.endswith("404.html") else "../" * page.count("/")               # the page for wrong addresses is shown at any depth
        lang = re.search(r'<html lang="(\w+)"', text)[1]
        with open(path, "w", encoding="utf-8") as f:
            f.write(pair(page, first(narrow(text))).replace("<!-- nav -->", menu(page, lang, up)).replace("<!-- foot -->", foot(page, lang, up)).replace("<!-- season -->", season(lang, up)))


def pages(presets, bridge):
    """Pages that can be read without JavaScript, and what search engines ask for."""
    from PIL import Image

    def ld(d):
        return json.dumps({"@context": "https://schema.org", **d}, ensure_ascii=False).replace("<", "\\u003c")

    def packed(piece):
        """-> the piece as it stands in a link (site/src/assets/share.js)"""
        return "1" + base64.urlsafe_b64encode(zlib.compress(json.dumps(piece, ensure_ascii=False, separators=(",", ":")).encode(), 9, -15)).decode().rstrip("=")

    made = {}                                                         # (language, example) -> its address, its words, the piece, its film and its picture
    for p in presets:
        n, state = p["name"], p["state"]
        made["en", n] = f"examples/{n}/", ABOUT[n], state, f"media/{n}.mp4", n
        there, *about = ORNEK[n]
        made["tr", n] = (TWIN[f"examples/{n}/"], about, in_turkish(state), *((f"clips/{there}.mp4", there) if speaks(state) else (f"media/{n}.mp4", n)))

    def wall(lang, up, names):
        return "".join(f'<a href="{up}{to}" data-film="{up}{film}"><figure><img src="{up}media/{picture}.webp" alt="{html.escape(about[0])}" loading="lazy" width="540" height="960"></figure><span>{html.escape(state["piece"]["title"])}</span></a>'
                       for to, about, state, film, picture in (made[lang, n] for n in names))
    sheets = {}
    for lang, name in (("en", "example"), ("tr", "ornek")):
        with open(os.path.join(HERE, name + ".html"), encoding="utf-8") as f:
            sheets[lang] = f.read()
    for (lang, n), (to, (headline, summary, body, say), state, film, picture) in made.items():
        data = ld({"@type": "VideoObject", "name": headline, "description": summary, "inLanguage": lang, "uploadDate": (DAY if lang == "en" else TAG) + "T12:00:00+03:00", "duration": f"PT{int(state['piece']['seconds'])}S",
                   "thumbnailUrl": f"{SITE}media/{picture}.jpg", "contentUrl": SITE + film})
        values = dict(name=n, url=SITE + to, site=SITE, film=film, picture=picture, headline=html.escape(headline), summary=html.escape(summary), data=data, body="".join(f"<p>{html.escape(x)}</p>" for x in body),
                      open=f"{POSTER.get(n, state['piece']['seconds'] * .72):.1f}", say=html.escape(say), piece=packed(state), recipe=html.escape(bridge.toml(json.dumps(state))), others=wall(lang, "../" * to.count("/"), [x for x in ORDER if x != n]))
        os.makedirs(os.path.join(DIST, to))
        with open(os.path.join(DIST, to, "index.html"), "w", encoding="utf-8") as f:
            f.write(re.sub(r"\{(\w+)\}", lambda m: values[m[1]], sheets[lang]))
    with open(os.path.join(DIST, "sitemap.xml"), "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                + "".join(f"<url><loc>{SITE}{u}</loc></url>\n" for u in LISTED) + "</urlset>\n")
    with open(os.path.join(HERE, "mcp", "example.json"), encoding="utf-8") as f:                   # made by an assistant with the MCP server
        assistant_ = json.load(f)
    pixels, w, h = bridge.draw(json.dumps(assistant_), 9, 1080)
    poster = Image.fromarray(pixels.reshape(h, w, 4)).convert("RGB")
    poster.resize((540, 960), Image.LANCZOS).save(os.path.join(DIST, "media", "assistant.webp"), quality=84)
    share = Image.new("RGB", (1200, 630), poster.getpixel((2, 2)))
    share.paste(poster.resize((760, 1351), Image.LANCZOS).crop((0, 330, 760, 960)), (220, 0))
    share.save(os.path.join(DIST, "media", "assistant.jpg"), quality=86)
    for name, what in (("mcp", "Remote MCP server that lets AI assistants make animated ASCII art from a description and returns a link that plays it."),
                       ("tr/yapay-zeka", "Yapay zekâ asistanlarının bir tariften hareketli ASCII çizimler yapmasını sağlayan ve onu oynatan bir link veren uzak MCP sunucusu.")):
        page, (ask, asked) = os.path.join(DIST, name, "index.html"), questions(name)
        data = [{"@type": "SoftwareApplication", "name": "asciiflora MCP server", "url": f"{SITE}{name}/", "applicationCategory": "MultimediaApplication", "operatingSystem": "Any", "description": what,
                 "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}}, {**asked, "inLanguage": tongue(name + "/")}]
        with open(page, encoding="utf-8") as f:
            text = f.read()
        text = text.replace("<!-- faq -->", ask).replace("<!-- data -->", "\n".join(f'<script type="application/ld+json">{ld(d)}</script>' for d in data)).replace("{piece}", packed(assistant_))
        with open(page, "w", encoding="utf-8") as f:
            f.write(text)
    codes = {}
    for path in sorted(glob.glob(os.path.join(HERE, "pieces", "*.json"))):                          # the pieces on the landing pages
        n = os.path.basename(path)[:-5]
        with open(path, encoding="utf-8") as f:
            piece = json.load(f)
        codes[n] = packed(piece)
        pixels, w, h = bridge.draw(json.dumps(piece), piece["piece"]["seconds"] - 2.4, 1080)
        poster = Image.fromarray(pixels.reshape(h, w, 4)).convert("RGB")
        poster.resize((540, 960), Image.LANCZOS).save(os.path.join(DIST, "media", n + ".webp"), quality=84)
        share = Image.new("RGB", (1200, 630), poster.getpixel((2, 2)))
        share.paste(poster.resize((620, 1102), Image.LANCZOS).crop((0, 40, 620, 670)), (290, 0))
        share.save(os.path.join(DIST, "media", n + ".jpg"), quality=86)
    about = "Free generator for animated ASCII art: flowers, butterflies, angels and cards. Draws with text characters or your own words and exports MP4."
    app = {"@type": "SoftwareApplication", "name": "asciiflora", "url": SITE, "description": about, "applicationCategory": "MultimediaApplication", "operatingSystem": "Any, in the browser",
           "image": SITE + "media/card.jpg", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}}
    for name in ("home", "tr", "digital-bouquet", "valentines-day", "tr/sevgililer-gunu", "video-to-ascii", "tr/videodan-ascii", "ascii-flowers", "tr/ascii-cicekler"):
        (ask, asked), lang, up = questions(name), tongue(name + "/"), "" if name == "home" else "../" * (name.count("/") + 1)
        page = os.path.join(DIST, "" if name == "home" else name, "index.html")
        with open(page, encoding="utf-8") as f:
            text = f.read()
        data = [app] * (name == "home") + [{**asked, "inLanguage": lang}]
        text = text.replace("<!-- faq -->", ask).replace("<!-- plain -->", plain(lang)).replace("<!-- wall -->", wall(lang, up, SHOWN)).replace("<!-- data -->", "\n".join(f'<script type="application/ld+json">{ld(d)}</script>' for d in data))
        text = re.sub(r"(</summary>)?<!-- kinds ([\w -]+) -->", lambda m: (m[1] or "") + kinds(lang, up, m[2].split(), bool(m[1])), text)
        text = re.sub(r"\{piece:([\w-]+)\}", lambda m: codes[m[1]], text)
        with open(page, "w", encoding="utf-8") as f:
            f.write(text)
    for page in (os.path.join(DIST, name) for name in ("404.html", "tr/404.html")):
        with open(page, encoding="utf-8") as f:
            text = f.read()
        with open(page, "w", encoding="utf-8") as f:
            f.write(re.sub(r"\{piece:([\w-]+)\}", lambda m: codes[m[1]], text))
    with open(os.path.join(DIST, "v", "index.html"), encoding="utf-8") as f:                         # the same page as an envelope and in Turkish, for the preview in messengers (doorOf in gift.js)
        text = f.read()
    for name, lang, title, line, picture in (("gift", "en", "Something for you", "Tap to open.", "envelope.jpg"), ("hediye", "tr", "Sana bir şey var", "Açmak için dokun.", "envelope.jpg"),
                                             ("cicek", "tr", "Biri sana harflerden bir çiçek yaptı", "Aç da büyüsün.", "media/card-tr.jpg")):
        page = text.replace("Someone made you a flower out of letters", title).replace("Open it to watch it grow.", line).replace("media/card.jpg", picture).replace('<html lang="en">', f'<html lang="{lang}">')
        if "envelope" in picture:
            page = page.replace("<title>asciiflora</title>", f"<title>{title} · asciiflora</title>")
        os.makedirs(os.path.join(DIST, name))
        with open(os.path.join(DIST, name, "index.html"), "w", encoding="utf-8") as f:
            f.write(page)
    wide = {"piece": {"width": 1920, "height": 1080, "seconds": 11}, "look": {"name": "risograph"}, "glyphs": {"cell": [8, 14], "font": "mono-bold", "materials": {"petal": "text:one for you, one for me, one for the table . "}},
            "camera": {"zoom": [.62, .62]}, "opening": {"mode": "none"},
            "actor": [{"type": "flower", "species": "tulip", "face": [-.2, .93, .32], "leaf_shape": "lance", "leaf_size": 4, "seed": 2, "size": 2.3, "enter": [0, 3], "places": [[.6, 1.3], [-3.4, -.2], [4.4, -1.4]]}]}
    plain_card(os.path.join(DIST, "media", "plain.jpg"))
    for name, piece in (("card", wide), ("card-tr", in_turkish(wide))):
        pixels, w, h = bridge.draw(json.dumps(piece), 7, 1920)
        Image.fromarray(pixels.reshape(h, w, 4)).convert("RGB").resize((1200, 675), Image.LANCZOS).crop((0, 22, 1200, 652)).save(os.path.join(DIST, "media", name + ".jpg"), quality=88)


def plain_card(path):
    """The picture that messengers show for the flowers to copy: three of them as they are, 1200 x 630."""
    from PIL import Image, ImageDraw, ImageFont
    img, font = Image.new("RGB", (1200, 630), "#efeeea"), ImageFont.truetype(os.path.join(HERE, "fonts", "DejaVuSansMono.ttf"), 15)
    draw, x = ImageDraw.Draw(img), 28
    for name in ("rose", "butterfly", "bouquet"):
        with open(os.path.join(HERE, "plain", f"{name}-40.txt"), encoding="utf-8") as f:
            lines = f.read().rstrip("\n").split("\n")
        for k, line in enumerate(lines):
            draw.text((x, 315 - len(lines) * 9 + k * 18), line, font=font, fill="#1f1f21")
        x += 392
    img.save(path, quality=90)


def assistant(ref, extent, examples):
    """What the MCP server (site/mcp, runs on Cloudflare) has to know about the engine."""
    import cut
    from asciiflora import fonts
    from asciiflora.actors import ACTORS, REPEAT, describe
    from asciiflora.actors.flora import SHAPE
    keys = lambda spec: {k: dict(default=d, help=h, low=lo, high=hi, whole=type(d) is int) for k, (d, h, lo, hi) in spec.items()}
    actors = {}
    for name, cls in ACTORS.items():
        actors[name] = {k: {**{n: x for n, x in d.items() if n != "vary"}, **({"keys": keys(d["keys"])} if d.get("keys") else {})} for k, d in describe(cls).items()}
    letters = {}                                                                                   # which characters a font can draw, as [first, last, first, last, ...]
    for role, options in fonts.ROLES.items():
        with open(options[0][0], "rb") as f:
            letters[role] = [int(x, 16) for r in cut.ranges(cut.characters(f.read())).split(", ") for x in (r[2:].split("-") * 2)[:2]]
    data = dict(version=ref["version"], examples=examples, letters=letters, actors=actors, repeat={k: dict(default=d, help=h) for k, (d, h) in REPEAT.items()}, shape=keys(SHAPE), species=list(ref["species"]), reach=extent, blossom=blossoms(ref["species"], ref["paints"]["flower"]),
                **{k: ref[k] for k in ("sections", "caption", "looks", "glyph_sets", "fonts", "materials", "paints", "common", "collections")})
    with open(os.path.join(HERE, "mcp", "guide.md"), encoding="utf-8") as f:
        guide = f.read()
    # ~ marks what an event can change
    text = lambda k, d: f"- {k} = {json.dumps(d['default'])}" + (f" ({' | '.join(d['choices'])})" if d.get("choices") else "") + f": {d['help']}" + ("" if d.get("whole") or isinstance(d["default"], (str, bool)) or k == "enter" else " ~")
    own = actors["flower"]
    with open(os.path.join(HERE, "mcp", "scenes.json"), encoding="utf-8") as f:                    # every one has been looked at: draw them again after a change
        guide = guide.replace("{scenes}", "\n\n".join(f"{s['name']}: {s['for']}. {s['story']}.\n{json.dumps(s['recipe'], ensure_ascii=False)}" for s in json.load(f)))
    guide = guide.replace("{things}", "\n".join(f"- {c['title']}: {', '.join(t['label'] for t in c['things'])}" for c in ref["collections"]))
    guide = guide.replace("{looks}", "\n".join(f"- {k} ({v['ground']}): {v['note']}" for k, v in ref["looks"].items()))
    guide = guide.replace("{common}", "\n".join(text(k, own[k]) + "".join(f"\n  - {n} [{x['low']} to {x['high']}]: {x['help']}" for n, x in own[k].get("keys", {}).items()) for k in ref["common"]))
    with open(os.path.join(DIST, "guide.md"), "w", encoding="utf-8") as f:
        f.write(guide + "\n## The things in full\n\nWhat each name stands for, for links that are built without the MCP server.\n\n"
                + "".join(f"- {t['label']}: {json.dumps(t['make'])}\n" for c in ref["collections"] for t in c["things"]))
    for name, value in (("data", data), ("guide", guide)):
        with open(os.path.join(HERE, "mcp", name + ".js"), "w", encoding="utf-8") as f:
            f.write("// Written by site/build.py\nexport default " + json.dumps(value, ensure_ascii=False, separators=(",", ":")) + ";\n")


def blossoms(names, paints):
    """Every blossom as rings along the way it looks, in units of its size: [how far in front of its place, radius]. Seen from the side and filled completely."""
    import bridge
    import numpy as np
    out, size = {}, 2.6
    for name in names:
        s = dict(camera=dict(tilt=[0, 0]), piece=dict(width=1080, height=1080, seconds=6, wind=0), look=dict(name="graphite", finish=dict(vignette=0.0, grain=0.0), materials={k: ["#000000"] for k in paints}),
                 glyphs=dict(cell=[8, 14], set="█"), opening=dict(mode="none"), actor=[dict(type="flower", species=name, size=size, stem="none", leaves=0, entrance="still", alive=False, face=[1, 0, 0])])
        pixels, w, h = bridge.draw(json.dumps(s), 3, 540)
        p = pixels.reshape(h, w, 4)[..., :3].astype(int)
        y, x = np.nonzero(np.abs(p - p[2, 2]).sum(-1) > 200)
        deep, wide = (x / w * 10 - 5) / size, np.abs(5 - y / h * 10) / size
        edges = np.linspace(deep.min(), deep.max(), 8)
        out[name] = [[round(float((a + b) / 2), 2), round(float(np.percentile(wide[(deep >= a) & (deep <= b)], 98)), 2)] for a, b in zip(edges, edges[1:])]
    return out


def measure(pixels, w, h, a, far):
    """[left, bottom, right, top] of a thing around its position, in units of its size. None = it fills the picture."""
    import numpy as np
    p = pixels.reshape(h, w, 4)[..., :3].astype(int)
    y, x = np.nonzero(np.abs(p - p[2, 2]).sum(-1) > 40)
    if not len(x) or x.max() - x.min() > .97 * w or y.max() - y.min() > .97 * h:
        return None
    unit, at, size = w * far / 10, [*a.get("at", [0, 0]), 0][:2], a.get("size", 2)
    box = [x.min() / unit - 5 / far - at[0], 5 / far - y.max() / unit - at[1], x.max() / unit - 5 / far - at[0], 5 / far - y.min() / unit - at[1]]
    return [round(float(v) / size, 2) for v in box]


def reference():
    """Everything the engine has a name for, the shared plugins included. The editor offers it, and the MCP server knows it."""
    import bridge

    from asciiflora.actors import ACTORS, COLLECTIONS, Actor, describe
    from asciiflora.cli import _reference
    from asciiflora.scene import LIKE
    bridge.start(os.path.join(HERE, "fonts"), os.path.join(ROOT, "plugins"))
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        _reference(True)
    ref = json.loads(out.getvalue())
    ref["actors"] = {k: {**describe(v), "habit": dict(default=v.habit, help="")} for k, v in ACTORS.items()}
    ref["paints"], ref["like"] = {k: list(v.paints) for k, v in ACTORS.items()}, LIKE
    ref["common"] = list(describe(Actor))
    ref["collections"] = [dict(name=k, title=COLLECTIONS[k]["title"], note=COLLECTIONS[k]["note"], things=[dict(label=n, file=slug(n), make=t) for n, t in COLLECTIONS[k]["things"].items()])
                          for k in sorted(COLLECTIONS, key=lambda k: MENU.index(k) if k in MENU else 99)]
    return ref


def build():
    import bridge
    from PIL import Image

    from asciiflora import __version__
    from asciiflora.actors import COLLECTIONS
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree(os.path.join(HERE, "src"), DIST, ignore=shutil.ignore_patterns(".DS_Store"))
    shutil.copytree(os.path.join(HERE, "fonts"), os.path.join(DIST, "fonts"))
    letters()
    os.makedirs(os.path.join(DIST, "media"))
    open(os.path.join(DIST, ".nojekyll"), "w").close()

    ref = reference()
    flower = lambda **k: dict(dict(type="flower", at=[0, .3, 0], size=3.6, stem="none", entrance="still", face=[-.25, .55, .8]), **k)
    things = {name: flower(species=name) for name in ref["species"]}
    things["tulip"].update(face=[-.2, .93, .32], at=[0, -2.4, 0], size=4)
    things.update(
        butterfly=dict(type="butterfly", size=3.6, rest=.2), moth=dict(type="butterfly", kind_of="moth", size=3.6, rest=.2),
        fern=dict(type="fern", at=[-1.5, -4.4, 0], size=8.5, lean=2.4), leaf=dict(type="leaf", at=[-2, -3, 0], size=7.5, toward=[.5, .7, .4]),
        branch=dict(type="branch", at=[-.6, -4.4, 0], size=3), vase=dict(type="vase", at=[0, -.2, 0], size=3),
        **{"falling petals": dict(type="petals", at=[0, 1, 0], size=1.5, count=6, spread=[3, 3]), "floating specks": dict(type="motes", size=.12, count=16, spread=[4, 4]),
           "heartbeat": dict(COLLECTIONS["symbols"]["things"]["heartbeat"], size=3.4, width=9)})
    for box in COLLECTIONS.values():
        for name, table in box["things"].items():
            things.setdefault(name, table)
    os.makedirs(os.path.join(DIST, "media", "things"))
    extent = {}
    for name, a in things.items():
        far = .86 if a["type"] == "card" else 1.0
        if name in FAR:                                                              # moved to the middle, and as close as it fits
            lift, far = FAR[name]
            a = {k: v for k, v in a.items() if k != "enter"}
            if "each" in a:
                a["each"] = [{**e, "at": [e["at"][0], e["at"][1] + lift, *e["at"][2:]]} for e in a["each"]]
            elif "places" in a:
                a["places"] = [[p[0], p[1] + lift, *p[2:]] for p in a["places"]]
            else:
                a["at"] = [a["at"][0], a["at"][1] + lift, *a["at"][2:]]
        s = dict(camera=dict(zoom=[far, far]), piece=dict(width=1080, height=1080, seconds=6), look=dict(name="graphite", finish=dict(vignette=0.0, grain=0.0)), glyphs=dict(cell=[8, 14]),
                 opening=dict(mode="none"), actor=[{"entrance": "still", **a} if name != "falling petals" else {**a, "enter": [0, 6]}])
        pixels, w, h = bridge.draw(json.dumps(s), 3, 540)
        box = None if "each" in a or "places" in a or a["type"] in ("motes", "petals", "stars", "fireflies", "feathers") else measure(pixels, w, h, a, far)
        if box:
            for key in (a["type"], ":".join(filter(None, [a["type"], a.get("species") or a.get("kind_of") or a.get("stance") or a.get("arcana") and "card"]))):
                extent.setdefault(key, box)
        Image.fromarray(pixels.reshape(h, w, 4)).convert("RGB").resize((160, 160), Image.LANCZOS).save(os.path.join(DIST, "media", "things", slug(name) + ".webp"), quality=80)
    presets = []
    for name in ORDER:
        with open(os.path.join(ROOT, "examples", name, "piece.toml"), "rb") as f:
            state = bridge.clean(tomllib.load(f))
        state["piece"].pop("fps", None)
        for file, piece in ((name, state), *([(ORNEK[name][0], in_turkish(state))] if speaks(state) else [])):
            pixels, w, h = bridge.draw(json.dumps(piece), POSTER.get(name, state["piece"]["seconds"] * .72), 1080)
            Image.fromarray(pixels.reshape(h, w, 4)).convert("RGB").resize((540, 960), Image.LANCZOS).save(os.path.join(DIST, "media", file + ".webp"), quality=84)
            card(os.path.join(DIST, "media", file), piece, name)
        shutil.copy(os.path.join(ROOT, "examples", name, name + ".mp4"), os.path.join(DIST, "media", name + ".mp4"))
        presets.append(dict(name=name, title=state["piece"]["title"], state=state))
    given = []                                                                                       # what the pieces of the forms bring along. In the editor their title and line go when the sentence changes, as they do in the form
    for path in sorted(glob.glob(os.path.join(HERE, "pieces", "*.json"))):
        with open(path, encoding="utf-8") as f:
            made = json.load(f)
        given.append(dict(title=made["piece"]["title"], caption=made.get("caption", []), says=made["glyphs"]["materials"]["petal"]))
    with open(os.path.join(DIST, "assets", "data.js"), "w", encoding="utf-8") as f:
        f.write("// Written by site/build.py from the engine itself.\nexport default " + json.dumps(dict(version=__version__, presets=presets, given=given, **ref), ensure_ascii=False) + ";\n")
    assistant(dict(version=__version__, **ref), extent, presets)
    pages(presets, bridge)
    for path in glob.glob(os.path.join(DIST, "media", "*.webp")):
        with Image.open(path) as big:
            big.resize((NARROW, NARROW * 16 // 9), Image.LANCZOS).save(path.removesuffix(".webp") + f"-{NARROW}.webp", quality=80)
    menus()
    sys.path.insert(0, os.path.join(HERE, "js"))
    import compile as compiler
    compiler.build(os.path.join(DIST, "assets", "engine"))                                          # the engine as JavaScript: the website runs no Python
    early()
    stamp()
    size = sum(os.path.getsize(p) for p in glob.glob(os.path.join(DIST, "**"), recursive=True) if os.path.isfile(p))
    print(f"site/dist: {size / 1e6:.1f} MB")


def letters():
    """The two typewriter fonts hold 3300 characters each, most of what a page weighs. Nearly everybody reads and writes with the 400 that COMMON in site/js/font.js lists. They get files of their own, and the
    style sheet says which file has what: a browser fetches the whole font only where a text goes beyond them."""
    import cut
    with open(os.path.join(HERE, "js", "font.js"), encoding="utf-8") as f:
        common = re.compile(re.search(r"COMMON = /\^(\[.+?\])\*\$/", f.read())[1])
    sheet = os.path.join(DIST, "assets", "app.css")
    with open(sheet, encoding="utf-8") as f:
        css = f.read()
    for name in ("DejaVuSansMono", "DejaVuSansMono-Bold"):
        with open(os.path.join(HERE, "fonts", name + ".ttf"), "rb") as f:
            whole = f.read()
        few = [c for c in cut.characters(whole) if common.match(chr(c))]
        with open(os.path.join(DIST, "fonts", name + "-latin.ttf"), "wb") as f:
            f.write(cut.cut(whole, few))
        rule = re.search(rf"@font-face {{[^}}]*/{name}\.ttf[^}}]*}}", css)[0]
        rest = [c for c in cut.characters(whole) if c not in few and not 0xFE00 <= c <= 0xFE0F]                # the last ones only say how the character before them is meant
        css = css.replace(rule, "\n".join((rule.replace(" }", f"; unicode-range: {cut.ranges(rest, 64)} }}"), rule.replace(".ttf", "-latin.ttf").replace(" }", f"; unicode-range: {cut.ranges(few)} }}"))))     # where both have a character, the later rule wins
    with open(sheet, "w", encoding="utf-8") as f:
        f.write(css)


def early():
    """A page names a script, that one names others, and the thread of the engine still others. Found one after the other they are up to six ways to the server and back. So every page says at once what it is going to
    need, in this order: its own scripts, the letters it is set in, the engine."""
    def behind(now, how):                                             # the scripts behind these, near ones first
        found = []
        while now:
            asks = []
            for path in now:
                with open(path, encoding="utf-8") as f:
                    asks += [os.path.normpath(os.path.join(os.path.dirname(path), to)) for to in re.findall(how + r"['\"](\./[^'\"]+)['\"]", f.read(), re.M)]
            now = [p for p in dict.fromkeys(asks) if p not in found]
            found += now
        return found

    imports, thread = r"^(?:(?:import|export)\b[^'\"]*?|await import\()", r"new Worker\(new URL\("
    for path in glob.glob(os.path.join(DIST, "**", "*.html"), recursive=True):
        with open(path, encoding="utf-8") as f:
            text = f.read()
        sheet = re.search(r'<link rel="stylesheet" href="([^"]*)assets/app\.css">\n', text)
        if not sheet:
            continue
        own = [os.path.join(DIST, "assets", n) for n in re.findall(r'<script[^>]* src="[^"]*assets/([\w-]+\.js)"', text)]
        own += behind(own, imports)
        picture = ' as="image"' in text                               # a page that begins with a picture draws nothing by itself. Its engine can wait, and its own scripts come after the picture
        engine = [] if picture else behind(own, thread)
        engine += behind(engine, imports)
        fonts = ["InstrumentSerif-Italic"] * bool(re.search(r'<body class="(?:view|editor)"|class="motto"', text)) + ["DejaVuSansMono-latin", "DejaVuSansMono-Bold-latin"]
        module = lambda p, how="": f'<link rel="modulepreload" href="{sheet[1]}{os.path.relpath(p, DIST).replace(os.sep, "/")}"{how}>\n'
        low = ' fetchpriority="low"'                                   # Cloudflare turns links without such a word into headers, and those come before all others
        lines = [*(module(p, low if picture else "") for p in own), *(f'<link rel="preload" href="{sheet[1]}fonts/{n}.ttf" as="font" type="font/ttf" crossorigin>\n' for n in fonts),
                 *(module(p, low) for p in engine if p not in own)]
        with open(path, "w", encoding="utf-8") as f:
            f.write(text.replace(sheet[0], sheet[0] + "".join(lines), 1))


def stamp():
    """Puts what is in the files into their addresses. A browser may then keep them for good (src/_headers) and still never mixes a new page with files from the last one. The engine, the pictures, the films and
    the fonts have marks of their own: whoever comes back after a word has changed on one page fetches that page and nothing else."""
    def mark(*folder):
        sum_ = hashlib.sha256()
        for path in sorted(glob.glob(os.path.join(DIST, *folder, "**"), recursive=True)):
            if os.path.isfile(path):
                with open(path, "rb") as f:
                    sum_.update(os.path.relpath(path, DIST).encode() + b"\0" + f.read())
        return sum_.hexdigest()[:10]

    def change(old, new, *kinds):
        for path in (p for k in kinds for p in glob.glob(os.path.join(DIST, "**", "*." + k), recursive=True)):
            with open(path, encoding="utf-8") as f:
                text = f.read()
            with open(path, "w", encoding="utf-8") as f:
                f.write(re.sub(old, new, text))

    marks = {k: mark(k) for k in ("media", "clips", "fonts")}
    change(r"(?<!\.com/)\b(media|clips|fonts)/[^\"'`\s)]+\.(?:webp|mp4|jpg|ttf)\b", lambda m: f"{m[0]}?v={marks[m[1]]}", "html", "js", "css")      # links from other sites keep their address
    engine = f"engine-{mark('assets', 'engine')}"
    os.rename(os.path.join(DIST, "assets", "engine"), os.path.join(DIST, engine))
    change(r"(?<=['\"])\./engine/", f"../{engine}/", "js")
    change(r"\bassets/engine/", f"{engine}/", "html")
    assets = f"assets-{mark('assets')}"
    os.rename(os.path.join(DIST, "assets"), os.path.join(DIST, assets))
    change(r"\bassets/(?=[\w-]+\.(?:js|css))", f"{assets}/", "html")
    change(r"\s*\Z", "\n</body>\n</html>\n", "html")                                                # Cloudflare looks for </body> to add its visit counter


class Quiet(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    build()
    if "--serve" in sys.argv:
        print("http://127.0.0.1:8787/editor/", flush=True)
        http.server.ThreadingHTTPServer(("127.0.0.1", 8787), functools.partial(Quiet, directory=DIST)).serve_forever()
