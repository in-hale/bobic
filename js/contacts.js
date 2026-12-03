// Контакты: сохранённые в приложении или по умолчанию из dog.js
import * as store from './store.js';
import { DEFAULT_CONTACTS } from './data/dog.js';

export const contacts = () => store.get().contacts || DEFAULT_CONTACTS;
export const contact = (key) => contacts().find((c) => c.key === key) || null;

export function telHref(phone) {
  const digits = String(phone || '').replace(/[^\d+]/g, '');
  if (!digits) return null;
  return 'tel:' + (digits.startsWith('+') ? digits : digits.length === 9 ? '+48' + digits : digits);
}

// Ветклиники, в которые можно записаться
export const clinics = () => contacts().filter((c) => ['vet2', 'vet', 'clinic24'].includes(c.key) && (c.value || c.phone));
