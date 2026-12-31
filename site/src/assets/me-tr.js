// Çiçeklerim: the shelf in Turkish. The words for everything that me.js says, by their English sentence. What it shares with the editor is in account-tr.js.
import { speak } from './account.js';
import './account-tr.js';

speak({
  'On this device': 'Bu cihazda', 'In your account': 'Hesabında', 'In your account, with changes only on this device': 'Hesabında, değişiklikler sadece bu cihazda', 'just now': 'az önce', Untitled: 'İsimsiz',
  'Open it in the editor': 'Editörde aç', 'Its link is open.': 'Linki açık.', 'Take it back': 'Geri al', 'Copy link': 'Linki kopyala', Copied: 'Kopyalandı', 'Your link': 'Linkin', Delete: 'Sil',
  'Drop the changes': 'Değişiklikleri at', 'Drop the changes?': 'Değişiklikler atılsın mı?', 'What is in your account stays as it is.': 'Hesabındaki hali olduğu gibi kalır.', 'Drop them': 'At', 'Keep them': 'Kalsın',
  'Delete “#”?': '“#” silinsin mi?', 'It is gone for good, and so is its link.': 'Linkiyle birlikte silinir, geri gelmez.', 'It is only on this device and cannot be brought back.': 'Sadece bu cihazda duruyor, silinirse geri gelmez.', 'Delete it': 'Sil', 'Keep it': 'Kalsın',
  'That did not work': 'Olmadı', Close: 'Kapat', Cancel: 'Vazgeç',

  Account: 'Hesap', 'Log out': 'Çıkış yap', 'Change password': 'Şifreyi değiştir', 'Change the password': 'Şifreyi değiştir', 'Other devices are logged out.': 'Öbür cihazlarda oturum kapanır.', 'Old password': 'Eski şifre', 'New password': 'Yeni şifre', 'Change it': 'Değiştir',
  'Delete account': 'Hesabı sil', 'Delete the account?': 'Hesap silinsin mi?', 'Your name, all saved pieces and their short links are deleted at once and cannot be brought back.': 'İsmin, hesabındaki her şey ve bütün linkleri hemen silinir, geri gelmez.', 'Delete everything': 'Hepsini sil',
});
await import('./me.js');
