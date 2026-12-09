// A customer stopping promotions: what counts as asking, and the one line
// the bot answers with. Normal conversations never stop; only broadcasts and
// Marketing templates skip a customer who asked.

// On a message the runner answers this way, so the bot's history shows it.
export const MARKETING_OPT_OUT_METADATA_KEY = 'marketingOptOut';

const normalise = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s.!¡?¿,;:"'“”*_~-]+/g, ' ')
    .trim();

// The whole message, written alone. "No más" is left out: it is an everyday
// answer to the bot ("¿algo más?").
const STOP_WORDS = new Set(['stop', 'baja', 'unsubscribe']);
// The stop quick reply's text in each language, which a tap on it sends.
const STOP_BUTTONS = new Set([
  'stop promotions',
  'no recibir mas',
  'nao receber mais'
]);
const START_WORDS = new Set(['start', 'alta']);

/** 'stop' or 'start' when the whole message asks for it; null otherwise. */
export const marketingOptOutWord = (
  text: string | null | undefined
): 'stop' | 'start' | null => {
  const word = normalise(text ?? '');
  if (STOP_WORDS.has(word) || STOP_BUTTONS.has(word)) return 'stop';
  if (START_WORDS.has(word)) return 'start';
  return null;
};

/**
 * Whether the message is a template's stop button. A bare "stop" is also a
 * normal answer in a chat, so the caller takes it as an opt-out only from a
 * customer who was sent promotions; the button always is one.
 */
export const isMarketingStopButton = (
  text: string | null | undefined
): boolean => STOP_BUTTONS.has(normalise(text ?? ''));

type Language = 'en' | 'es' | 'pt';

// The language a word gives away; "STOP" and "START" say nothing.
const WORD_LANGUAGE: Record<string, Language> = {
  baja: 'es',
  'no recibir mas': 'es',
  alta: 'es',
  'nao receber mais': 'pt'
};

/** The language the opt-out word was written in, when it tells. */
export const marketingOptOutLanguage = (
  text: string | null | undefined
): Language | null => WORD_LANGUAGE[normalise(text ?? '')] ?? null;

const OPTED_OUT: Record<Language, string> = {
  en: "Done: you won't get promotions from us anymore. You can still write to us anytime. To get them again, send START.",
  es: 'Listo: ya no te enviaremos promociones. Puedes seguir escribiéndonos cuando quieras. Para volver a recibirlas, envía ALTA.',
  pt: 'Pronto: você não vai mais receber promoções. Pode continuar falando com a gente quando quiser. Para voltar a recebê-las, envie START.'
};

const OPTED_IN: Record<Language, string> = {
  en: "Done: you'll get our promotions again. Send STOP anytime to stop them.",
  es: 'Listo: volverás a recibir nuestras promociones. Envía BAJA cuando quieras dejar de recibirlas.',
  pt: 'Pronto: você voltará a receber nossas promoções. Envie STOP quando quiser parar.'
};

const languageOf = (locale?: string | null): Language => {
  const language = (locale || '').toLowerCase().split(/[-_]/)[0];
  return language === 'es' || language === 'pt' ? language : 'en';
};

export const marketingOptOutNotice = (
  word: 'stop' | 'start',
  locale?: string | null
): string => (word === 'stop' ? OPTED_OUT : OPTED_IN)[languageOf(locale)];
