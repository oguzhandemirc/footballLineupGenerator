import { forwardRef } from 'react';
import blackCard from '../assets/black.webp';
import blueCard from '../assets/blue.webp';
import bronzeCard from '../assets/bronze.webp';
import grayCard from '../assets/gray.webp';
import orangeCard from '../assets/orange.webp';
import pinkCard from '../assets/pink.webp';
import whiteCard from '../assets/white.webp';
import { BIB_BY_ID, ROLE_BY_ID } from '../lib/constants';
import { photoUrl } from '../lib/photo';

// Puan bantları Drag&Drop branch'indeki kartlarla aynı. Pembe kart: maçın oyuncusu.
const TIERS = [
  { min: 90, img: blueCard, ink: '#F6E7B4', sub: '#E9D38A' },
  { min: 85, img: whiteCard, ink: '#1B1B1B', sub: '#3A3A3A' },
  { min: 80, img: blackCard, ink: '#F4E3A1', sub: '#CDB97A' },
  { min: 75, img: orangeCard, ink: '#FFFFFF', sub: '#FFF1D6' },
  { min: 70, img: bronzeCard, ink: '#2A1A0C', sub: '#4A3220' },
  { min: 0, img: grayCard, ink: '#1E1E1E', sub: '#3C3C3C' },
];
const MVP = { img: pinkCard, ink: '#FFFFFF', sub: '#FFE3F1' };
// Puan gizliyken herkes aynı kartı görür: bant puanı ele vermesin.
const HIDDEN = { img: blackCard, ink: '#F4E3A1', sub: '#CDB97A' };

function tierFor(score, { mvp } = {}) {
  if (mvp) return MVP;
  if (score == null) return HIDDEN;
  return TIERS.find((t) => score >= t.min);
}

// Kart görsellerinin etrafında saydam boşluk var: kartın kendisi görselin
// ~%64 genişliğini ve ~%67 yüksekliğini kaplıyor. Bu ayarla boşluk kırpılır.
const CARD_CROP = { backgroundSize: '156% auto', backgroundPosition: '50% 47%' };

const SIZES = {
  xxs: { w: 48, name: 9, rating: 14, role: 7 },
  xs: { w: 58, name: 10, rating: 17, role: 8 },
  sm: { w: 70, name: 11, rating: 20, role: 9 },
  md: { w: 92, name: 13, rating: 26, role: 10 },
  lg: { w: 128, name: 17, rating: 36, role: 12 },
};

/**
 * FIFA tarzı oyuncu kartı.
 * @param {{ player, size?, teamColor?, offPosition?, mvp?, goals?, selected?, dimmed?, stats? }} props
 *   stats: lig tablosundaki satır (played, goals, mvps, winRate, avgRating, streak); verilirse kartın
 *   alt iki sütununda gösterilir (FIFA kartındaki altı özellik yerine halı saha karnesi).
 */
export const PlayerCard = forwardRef(function PlayerCard(
  { player, size = 'sm', teamColor, offPosition, mvp, goals = 0, selected, dimmed, stats, className = '', style, ...rest },
  ref,
) {
  const s = SIZES[size];
  const tier = tierFor(player?.score, { mvp });
  const bib = teamColor ? BIB_BY_ID[teamColor] : null;
  const role = ROLE_BY_ID[player?.role];
  const h = Math.round(s.w * 1.56);
  const shortName = shortenName(player?.name ?? '');
  const photo = player?.photoSrc ?? photoUrl(player?.photoId);
  const statRows =
    stats && size !== 'xxs' && !mvp && goals === 0
      ? size === 'sm' || size === 'xs'
        ? compactStats(stats)
        : cardStats(stats, size === 'lg' ? 3 : 2)
      : null;
  const compact = size === 'sm' || size === 'xs';

  return (
    <div
      ref={ref}
      className={`relative select-none ${className}`}
      style={{ width: s.w, height: h, opacity: dimmed ? 0.35 : 1, ...style }}
      {...rest}
    >
      {/* seçili / mevki dışı halkası */}
      {selected && (
        <span className="pointer-events-none absolute -inset-1.5 rounded-[14px] ring-2 ring-lime-400 shadow-[0_0_24px_rgba(210,255,60,.45)]" />
      )}
      <div
        className="absolute inset-0 drop-shadow-[0_6px_10px_rgba(0,0,0,.55)]"
        style={{ backgroundImage: `url(${tier.img})`, backgroundRepeat: 'no-repeat', ...CARD_CROP }}
      />
      {/* puan + mevki (sol üst) */}
      {/* z-10: geniş yüzlü fotoğraf puanı ve mevkiyi örtmesin */}
      <div
        className={`absolute left-[14%] z-10 flex flex-col items-center leading-none ${compact ? 'top-[12%]' : 'top-[15%]'}`}
        style={{ color: tier.ink }}
      >
        <span className="font-display font-extrabold" style={{ fontSize: s.rating }}>
          {player?.score ?? role?.short ?? ''}
        </span>
        {player?.score != null && (
          <span className="font-display font-bold" style={{ fontSize: s.role, color: tier.sub }}>
            {role?.short}
          </span>
        )}
        {/* fotoğraflı kartta takım forması mevkinin altında: FIFA'da puan, mevki, arma alt alta */}
        {bib && photo && (
          <Shirt
            hex={bib.hex}
            keeper={player?.role === 'kaleci'}
            size={s.w * (compact ? 0.14 : 0.16)}
            style={{ marginTop: compact ? 1 : 3 }}
          />
        )}
      </div>
      {/* fotoğraf: FIFA kartındaki gibi sağ üstte, alt kenarı ad çizgisine oturur */}
      {photo && (
        <img
          src={photo}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="pointer-events-none absolute left-[30%] top-[9%] h-[43%] w-[62%] object-contain object-bottom"
          style={{ WebkitMaskImage: FADE, maskImage: FADE }}
        />
      )}
      {/* fotoğrafsız kartta forma yüzün yerinde büyük durur */}
      {bib && !photo && (
        <Shirt
          hex={bib.hex}
          keeper={player?.role === 'kaleci'}
          size={s.w * 0.36}
          className="absolute right-[13%] top-[17%]"
        />
      )}
      {/* ad: kartın yatay çizgisinin hemen üstü */}
      <div
        className="absolute inset-x-[8%] top-[52%] truncate text-center font-display font-bold uppercase leading-none"
        style={{ color: tier.ink, fontSize: s.name }}
        title={player?.name}
      >
        {shortName}
      </div>
      {/* alt iki sütun: halı saha karnesi */}
      {statRows && (
        <div
          className={`absolute grid grid-cols-2 font-display leading-[1.2] ${compact ? 'left-[10%] right-[10%] top-[66%] gap-x-[6%]' : 'left-[14%] right-[14%] top-[64%] gap-x-[10%]'}`}
          style={{ color: tier.ink, fontSize: s.role }}
          aria-label={statRows.flat().map((x) => `${x.label} ${x.value}`).join(', ')}
        >
          {statRows.map((col, i) => (
            <div key={i}>
              {col.map((x) => (
                <div
                  key={x.label}
                  className={`flex items-baseline whitespace-nowrap ${compact ? 'justify-center gap-[0.3em]' : 'gap-[0.4em]'}`}
                >
                  <span className={`font-extrabold ${compact ? '' : 'min-w-[1.3em] text-right'}`}>{x.value}</span>
                  <span className="font-semibold" style={{ color: tier.sub }}>
                    {x.label}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {/* alt bant: gol / maçın oyuncusu */}
      <div className="absolute inset-x-0 top-[66%] flex justify-center gap-1" style={{ color: tier.sub }}>
        {mvp && <span className="font-display font-bold uppercase" style={{ fontSize: s.role }}>Maçın oyuncusu</span>}
        {!mvp && goals > 0 && (
          <span className="font-display font-bold" style={{ fontSize: s.role + 1 }}>
            {'⚽'.repeat(Math.min(goals, 3))}
            {goals > 3 ? `+${goals - 3}` : ''}
          </span>
        )}
      </div>
      {offPosition && (
        <span
          className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-live text-[11px] font-bold text-white"
          title="Mevkisi dışında oynuyor"
        >
          !
        </span>
      )}
    </div>
  );
});

/** Takım rengi forma (yelek). Kalecide çizgili. */
function Shirt({ hex, keeper, size, className = '', style }) {
  return (
    <svg viewBox="0 0 40 40" className={className} style={{ width: size, height: size, ...style }} aria-hidden>
      <path
        d="M13 4l-9 5 3.5 8 3.5-1.5V36h18V15.5L32.5 17 36 9l-9-5c-1 3-3.8 5-7 5s-6-2-7-5z"
        fill={hex}
        stroke="rgba(0,0,0,.4)"
        strokeWidth="1.6"
      />
      {keeper && <path d="M11 18h18M11 24h18M11 30h18" stroke="rgba(0,0,0,.28)" strokeWidth="2.4" />}
    </svg>
  );
}

// Fotoğrafın alt kenarı karta yumuşakça karışsın (arka planı silinemeyen fotoğraflarda kare kenar görünmesin).
const FADE = 'linear-gradient(to bottom, #000 78%, transparent 100%)';

/**
 * Kartın alt iki sütunu. Büyük kart: maç, gol, MVP | galibiyet yüzdesi, arkadaş puanı ortalaması, seri.
 * Orta kart (2 satır): maç, gol | ortalama, MVP. Galibiyet yüzdesi ("%100") orta kartın sütununa sığmıyor.
 */
function cardStats(st, rowsPerCol) {
  const pct = st.played ? `%${Math.round((st.winRate ?? 0) * 100)}` : '–';
  const left = [
    { label: 'MAÇ', value: st.played ?? 0 },
    { label: 'GOL', value: st.goals ?? 0 },
    { label: 'MVP', value: st.mvps ?? 0 },
  ];
  const right = [
    { label: 'GAL', value: pct },
    { label: 'ORT', value: st.avgRating != null ? st.avgRating.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) : '–' },
    { label: 'SERİ', value: st.streak ?? 0 },
  ];
  if (rowsPerCol === 2) return [left.slice(0, 2), [right[1], { label: 'MVP', value: st.mvps ?? 0 }]];
  return [left, right];
}

/** Sahadaki küçük kart: tek satır, en çok merak edilen iki rakam (gol, arkadaş puanı ortalaması). */
function compactStats(st) {
  const [left, right] = cardStats(st, 3);
  return [[left[1]], [right[1]]];
}

function shortenName(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  // "Ahmet Yılmaz" → "A. Yılmaz"
  return `${parts[0].charAt(0)}. ${parts[parts.length - 1]}`;
}
