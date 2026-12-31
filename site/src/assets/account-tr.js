// What account.js, the server and a damaged link say, in Turkish, by their English sentence. The shelf (me-tr.js) and the editor (editor-tr.js) both need it.
import { speak } from './account.js';

speak({
  'Make an account': 'Hesap aç', 'Keep your pieces and open them on any device.': 'Yaptıkların hesabında durur, hangi cihazdan istersen oradan açarsın.', 'Create account': 'Hesabı aç', 'I have one': 'Hesabım var', 'Not now': 'Şimdi değil',
  Name: 'İsim', '3 to 20 letters, digits or underscores': '3 ile 20 arası harf, rakam ya da alt çizgi', '3 to 20 letters, digits or underscores. Only you see it.': '3 ile 20 arası harf, rakam ya da alt çizgi. Türkçe harf olmaz. Başkalarına gösterilmez.',
  Password: 'Şifre', 'At least 8 characters.': 'En az 8 karakter.', 'Log in': 'Giriş yap', 'New here': 'Hesabım yok', 'Forgot it': 'Unuttum',
  'Choose a new password': 'Yeni bir şifre seç', 'With the recovery code you got when you made the account. You will get a new one.': 'Hesabı açarken aldığın kurtarma koduyla. Sonunda yeni bir kod alırsın.', 'Recovery code': 'Kurtarma kodu', 'Set password': 'Şifreyi değiştir', Back: 'Geri',
  'Keep this code': 'Bu kodu sakla', 'It is the only way back in if you forget your password. We have no e-mail address of yours and cannot help without it.': 'Şifreni unutursan geri girmenin tek yolu bu. E-posta adresin bizde yok, bu kod olmadan yardım edemeyiz.',
  Copy: 'Kopyala', 'Copied.': 'Kopyalandı.', 'Select it to copy.': 'Kopyalamak için seç.', 'I have kept it': 'Sakladım',

  'No connection. Your work is still here, try again in a moment.': 'Bağlantı yok. Yaptıkların yerinde duruyor, birazdan tekrar dene.', 'The server did not answer properly. Try again in a moment.': 'Sunucu düzgün cevap vermedi. Birazdan tekrar dene.',
  'Something went wrong on our side. Try again in a moment.': 'Bizim tarafta bir şey ters gitti. Birazdan tekrar dene.', 'Too many tries. Wait a while and try again.': 'Çok fazla deneme oldu. Biraz bekleyip tekrar dene.', 'Log in first.': 'Önce giriş yap.',
  'A name has 3 to 20 letters, digits or underscores.': 'İsim 3 ile 20 arası harf, rakam ya da alt çizgiden oluşur. Türkçe harf olmaz.', 'The password is missing.': 'Şifre eksik.', 'This name is taken.': 'Bu isim alınmış.', 'Name or password is wrong.': 'İsim ya da şifre yanlış.',
  'Name or recovery code is wrong.': 'İsim ya da kurtarma kodu yanlış.', 'The password is wrong.': 'Şifre yanlış.', 'This piece does not exist any more.': 'Bu artık yok.', 'There is nothing at this address.': 'Bu adreste bir şey yok.', 'That did not work.': 'Olmadı.',
  'This piece is too large to be saved.': 'Bu, kaydedilemeyecek kadar büyük.', 'This is too large.': 'Bu fazla büyük.', 'This link is too large.': 'Bu link çok büyük.', 'This link is incomplete. Ask for it again, it may have been cut off.': 'Bu link eksik. Yeniden iste, yarıda kesilmiş olabilir.', 'This link is damaged. Ask for it again, it may have been cut off.': 'Bu link bozulmuş. Yeniden iste, yarıda kesilmiş olabilir.',
});
