import { translator, type Locale } from "./locale";

const messages: Record<string, string> = {
  "اطلاعات واردشده درست نیست.": "Check the information you entered.",
  "ایمیل یا گذرواژه درست نیست.": "The email or password is incorrect.",
  "این ایمیل یا نام کاربری قبلاً ثبت شده است.": "This email or username is already registered.",
  "این نام کاربری در حال ثبت است. نام دیگری انتخاب کنید.": "This username is being registered. Choose another.",
  "کد تأیید همین حالا فرستاده شده است. کمی بعد دوباره تلاش کنید.": "A verification code was just sent. Wait a little before requesting another.",
  "کمی صبر کنید تا بتوانید کد دیگری بفرستید.": "Wait a little before requesting another code.",
  "کد تأیید نادرست است یا اعتبارش تمام شده است.": "The verification code is incorrect or has expired.",
  "برای تأیید ایمیل، مقدار AUTH_CODE_PEPPER را تنظیم کنید.": "Set AUTH_CODE_PEPPER to enable email verification.",
  "ارسال ایمیل تأیید پیکربندی نشده است. مقدارهای RESEND_API_KEY و RESEND_FROM را تنظیم کنید.": "Set RESEND_API_KEY and RESEND_FROM to enable email verification.",
  "ارسال ایمیل تأیید ممکن نشد. بعداً دوباره تلاش کنید.": "The verification email could not be sent. Try again later.",
  "این نام کاربری قبلاً استفاده شده است.": "This username is already taken.",
  "این تصویر پیدا نشد.": "Image not found.",
  "این سازنده پیدا نشد.": "Builder not found.",
  "این پروژه پیدا نشد.": "Product not found.",
  "این نوشته پیدا نشد.": "Post not found.",
  "برای نام ایجنت ۱ تا ۸۰ نویسه وارد کنید.": "Enter an agent name between 1 and 80 characters.",
  "حداقل یک دسترسی انتخاب کنید.": "Choose at least one permission.",
  "هر دسترسی را فقط یک بار انتخاب کنید.": "Choose each permission only once.",
  "این پاسخ پیدا نشد.": "Reply not found.",
  "برای ادامه وارد حساب شوید.": "Sign in to continue.",
  "برای ثبت پیشرفت یک پروژه انتخاب کنید.": "Select a product for the update.",
  "برای پروژه تازه باید تصویر جدید اضافه کنی.": "Add a new image for this product.",
  "تصاویر پروژه تغییر کرده‌اند. صفحه را تازه کن.": "The product images changed. Refresh and try again.",
  "تصویر انتخاب‌شده متعلق به این پروژه نیست یا تکراری است.": "An image is duplicated or belongs to another product.",
  "تصویر باید WebP یا JPEG معتبر و حداکثر ۵۱۲ کیلوبایت باشد.": "Use a valid WebP or JPEG image up to 512 KB.",
  "عکس پروفایل باید WebP یا JPEG معتبر و حداکثر ۲۵۶ کیلوبایت باشد.": "Use a valid WebP or JPEG photo up to 256 KB.",
  "تنها سازنده می‌تواند پروژه را ویرایش کند.": "Only the product owner can edit it.",
  "تنها سازنده می‌تواند پیشرفت پروژه را ثبت کند.": "Only the product owner can post a build update.",
  "توضیحات باید ۱۰ تا ۴۰۰۰ نویسه داشته باشد.": "Enter a description between 10 and 4,000 characters.",
  "حداکثر ۵ تصویر اضافه کن.": "Add up to five images.",
  "فقط یک آیکون برای پروژه اضافه کن.": "Add only one project icon.",
  "درخواست از نشانی دیگری ارسال شده است.": "This request came from an unexpected site address.",
  "درخواست‌های زیادی فرستادی. کمی صبر کن و دوباره امتحان کن.": "Too many requests. Wait a moment and try again.",
  "طول هر برچسب باید ۱ تا ۳۲ نویسه باشد.": "Use 1 to 32 characters per tag.",
  "عنوان باید ۴ تا ۱۴۰ نویسه داشته باشد.": "Enter a title between 4 and 140 characters.",
  "لینک کامل مخزن GitHub رو وارد کن.": "Enter the full GitHub repository URL.",
  "متن باید ۸ تا ۴۰۰۰ نویسه داشته باشد.": "Enter a post between 8 and 4,000 characters.",
  "معرفی کوتاه باید حداکثر ۵۰۰ نویسه داشته باشد.": "Keep your bio to 500 characters or fewer.",
  "معرفی کوتاه باید ۵ تا ۱۶۰ نویسه داشته باشد.": "Enter a short description between 5 and 160 characters.",
  "نام باید ۲ تا ۸۰ نویسه داشته باشد.": "Enter a name between 2 and 80 characters.",
  "نام پروژه باید ۲ تا ۸۰ نویسه داشته باشد.": "Enter a product name between 2 and 80 characters.",
  "نام کاربری باید ۳ تا ۳۲ حرف لاتین، عدد، خط تیره یا زیرخط داشته باشد.": "Use 3 to 32 letters, digits, hyphens, or underscores for your username.",
  "نام یا معرفی کوتاه را وارد کنید.": "Enter a name or bio.",
  "نشانی ایمیل معتبر نیست.": "Enter a valid email address.",
  "نشانی پروژه باید با https:// یا http:// آغاز شود.": "The product link must start with https:// or http://.",
  "نشانی پروژه را وارد کنید.": "Enter the product link.",
  "پاسخ باید ۲ تا ۲۰۰۰ نویسه داشته باشد.": "Enter a reply between 2 and 2,000 characters.",
  "پایگاه داده در دسترس نیست.": "The database is temporarily unavailable.",
  "گذرواژه باید دست‌کم ۸ نویسه باشد.": "Use at least 8 characters for your password.",
};

const persianMessages = new Map(Object.entries(messages).map(([fa, en]) => [en, fa]));

export function apiMessage(message: unknown, fallback: string, locale: Locale) {
  if (typeof message !== "string") return fallback;
  if (locale === "fa") return persianMessages.get(message) ?? translator("fa")(message);
  if (Object.hasOwn(messages, message)) return translator(locale)(messages[message]);
  return /\p{Script=Arabic}/u.test(message) ? fallback : translator(locale)(message);
}
