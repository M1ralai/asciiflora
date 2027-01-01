// Videodan ASCII: the page for films in Turkish. The words for everything that video.js and its threads say, by their English sentence.
import { speak } from './account.js';
import './palettes-tr.js';

speak({
  // what is going on
  'opening it': 'açılıyor', 'looking at the film': 'videoya bakılıyor', 'One moment …': 'Bir saniye …', 'Six pictures first, then the whole film.': 'Önce altı kare, sonra videonun tamamı.', 'Making the whole film, #. You can go on.': 'Video hazırlanıyor, #. Devam edebilirsin.',
  'The whole film is ready, # MB.': 'Videonun tamamı hazır, # MB.', 'The whole film is ready, # MB with its sound.': 'Videonun tamamı sesiyle hazır, # MB.', 'The whole film is ready, # MB, but silent: #.': 'Videonun tamamı hazır, # MB, ama sessiz: #.',
  'the file is too large for its sound': 'dosya, sesi okunamayacak kadar büyük', 'this browser cannot write sound': 'bu tarayıcı ses yazamıyor',
  'Download picture': 'Resmi indir', 'Download video': 'Videoyu indir', 'Coming, #': 'Geliyor, #', 'picture # of #': '#. kare, toplam #', '# %': '%#', '# s': '# sn',

  // what went wrong
  'This browser could not start the converter. A recent Chrome, Edge, Firefox or Safari can.': 'Bu tarayıcı dönüştürücüyü başlatamadı. Güncel bir Chrome, Edge, Firefox ya da Safari başlatabilir.',
  'This browser can show the pictures but cannot write a video. A recent Chrome, Edge or Safari can.': 'Bu tarayıcı kareleri gösterebiliyor ama video yazamıyor. Güncel bir Chrome, Edge ya da Safari yazabilir.',
  'This browser cannot write video. A recent Chrome, Edge or Safari can.': 'Bu tarayıcı video yazamıyor. Güncel bir Chrome, Edge ya da Safari yazabilir.', 'This browser did not finish the video. Reload the page and try again, or use Chrome.': 'Bu tarayıcı videoyu bitiremedi. Sayfayı yenileyip tekrar dene ya da Chrome kullan.',
  'This browser stopped writing the video. Reload the page and try again, or use Chrome.': 'Bu tarayıcı videoyu yazmayı bıraktı. Sayfayı yenileyip tekrar dene ya da Chrome kullan.', 'The browser delivered the video out of order.': 'Tarayıcı videoyu karışık sırada verdi. Sayfayı yenileyip tekrar dene.', 'The letters could not be loaded. Reload the page to try again.': 'Harfler yüklenemedi. Sayfayı yenileyip tekrar dene.',
  'This film cannot be read picture by picture.': 'Bu video kare kare okunamıyor.', 'This browser cannot open this kind of picture. Try a JPEG or PNG.': 'Bu tarayıcı bu tür resimleri açamıyor. JPEG ya da PNG dene.', 'This browser cannot open this film. MP4 and MOV from a phone usually work.': 'Bu tarayıcı bu videoyu açamıyor. Telefondan gelen MP4 ve MOV genelde açılır.',
  'This film takes too long to open. Try a shorter one.': 'Bu videonun açılması çok uzun sürüyor. Daha kısa bir tane dene.', 'No connection. Try again in a moment.': 'Bağlantı yok. Birazdan tekrar dene.',

  // colours
  'as filmed': 'çekildiği gibi', more: 'daha fazla', fewer: 'daha az', 'a surprise': 'sürpriz',

  // letters, light, frame
  'Your own words': 'Kendi sözlerin', 'your words': 'senin sözlerin', 'for you and only you': 'sana, yalnızca sana', 'drawn with': 'neyle çizili', 'all characters': 'bütün karakterler', 'your own words': 'kendi sözlerin', letters: 'harfler', numbers: 'rakamlar', code: 'kod', 'thin strokes': 'ince çizgiler',
  'classic ASCII': 'klasik ASCII', blocks: 'bloklar', 'braille dots': 'kabartma noktalar', 'letter size': 'harf boyu', small: 'küçük', fine: 'orta', large: 'büyük', huge: 'kocaman',
  detail: 'ayrıntı', brightness: 'parlaklık', 'empty ground': 'boş zemin', 'swap light and dark': 'açıkla koyuyu değiştir',
  format: 'ölçü', 'as it was filmed': 'çekildiği gibi', 'tall 9:16': 'dikey 9:16', 'portrait 4:5': 'portre 4:5', 'square 1:1': 'kare 1:1', 'wide 16:9': 'yatay 16:9', 'starts at': 'başlangıcı', length: 'süresi', movement: 'hareket', 'like drawn by hand': 'elle çizilmiş gibi', 'as smooth as filmed': 'çekildiği kadar akıcı', 'keep the sound': 'sesi kalsın',
});
await import('./video.js');
