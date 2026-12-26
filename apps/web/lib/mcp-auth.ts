import { translator, type Locale, type Translate } from './locale';

// Match the exact same-origin interaction path; do not interpret arbitrary next URLs as an MCP request.
export function isMcpInteractionDestination(value: unknown): value is string {
  return typeof value === 'string' && /^\/api\/oauth\/interaction\/[A-Za-z0-9_-]{1,128}$/.test(value);
}

const authCopy: Record<string, [string, string]> = {
  'Connect your AI to V-House': ['دستیار هوش مصنوعی‌تان را به وی‌هاوس متصل کنید', 'Подключите ИИ к V-House'],
  'Choose a sign-in method. If you are new to V-House, GitHub or Google can create your account. Next, review access and return to your AI.': ['روش ورود را انتخاب کنید. اگر تازه‌وارد هستید، گیت‌هاب یا گوگل می‌توانند حساب شما را بسازند. سپس دسترسی را بررسی کنید و به دستیار خود برگردید.', 'Выберите способ входа. Если вы впервые в V-House, GitHub или Google создадут ваш аккаунт. Затем проверьте разрешения и вернитесь к своему ИИ.'],
  'Sign in securely here, not in your AI chat.': ['اینجا به‌صورت امن وارد شوید، نه در گفت‌وگوی هوش مصنوعی.', 'Войдите безопасно здесь, а не в чате с ИИ.'],
  'Checking available sign-in methods…': ['در حال بررسی روش‌های ورود…', 'Проверяем доступные способы входа…'],
  'Could not check social sign-in. You can continue with email or try again.': ['بررسی ورود اجتماعی ممکن نشد. با ایمیل ادامه دهید یا دوباره تلاش کنید.', 'Не удалось проверить способы входа через сервисы. Войдите по email или попробуйте снова.'],
};
export function mcpAuthTranslator(locale: Locale): Translate {
  const fallback = translator(locale);
  return (message, values) => {
    const copy = authCopy[message];
    const localized = locale === 'ru' ? copy?.[1] : locale === 'fa' ? copy?.[0] : undefined;
    if (localized === undefined) return fallback(message, values);
    return values ? localized.replace(/\{(\w+)\}/g, (token, key: string) => String(values[key] ?? token)) : localized;
  };
}
