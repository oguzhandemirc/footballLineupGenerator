import { CONTACT_EMAIL } from '../lib/constants';

const LINK = 'underline underline-offset-4 hover:text-ink-200';

/** Gizlilik, kullanım koşulları ve destek adresi: giriş, Gruplarım ve Grup sekmesinin altında. */
export function LegalLinks({ className = '' }) {
  return (
    <p className={`flex flex-wrap gap-x-4 gap-y-2 text-sm text-ink-400 ${className}`}>
      <a href="#/gizlilik" className={LINK}>
        Gizlilik politikası
      </a>
      <a href="#/kosullar" className={LINK}>
        Kullanım koşulları
      </a>
      <span>
        İletişim:{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>
          {CONTACT_EMAIL}
        </a>
      </span>
    </p>
  );
}
