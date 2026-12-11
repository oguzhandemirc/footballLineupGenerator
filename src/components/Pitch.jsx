import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { LayoutGroup, motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BIB_BY_ID, ROWS } from '../lib/constants';
import { isOffPosition, parseSlotId, slotId } from '../lib/lineup';
import { NO_STATS } from '../api/useGroupStats';
import { play } from '../lib/sound';
import { PlayerCard } from './PlayerCard';

// Saha iki yönde çizilir:
// - dikey (dar alan, telefon): A takımı üst yarı, B takımı alt yarı (ayna);
// - yatay (geniş alan, masaüstü): A takımı sol yarı, B sağ yarı; takım başlığıyla aynı yön.
// Konumlar yönden bağımsız tutulur: `depth` = A kalesinden uzaklık (%), `across` = satırdaki yer (%).
// Saha görünür alanın yüksekliğine sığacak kadar büyür; kart boyu ölçülen sahaya göre seçilir.
const ROW_DEPTH = { gk: 8.5, def: 25, att: 41.5 };
// Uzun kenar / kısa kenar. Yatay saha biraz daha tıknaz: satırdaki kartlar dikey dizildiği için yükseklik gerekir.
const RATIO = { dikey: 1.68, yatay: 1.5 };
const ratioOf = (horizontal) => (horizontal ? RATIO.yatay : RATIO.dikey);
const WIDE_FROM = 600; // kapsayıcı bu genişlikteyse yatay saha
const MAX_VERTICAL_W = 560;
// Sahanın yanında görünmesi gereken başlık, sekme ve düğmeler için bırakılan yükseklik (px).
const RESERVE_VERTICAL = 170;
const RESERVE_HORIZONTAL = 380; // masaüstünde başlık + takım satırı + alt menü; 1280×720 ilk bakışta tüm saha görünsün
// PlayerCard boyları: genişlik px, yükseklik = genişlik × 1.56.
const CARD_W = { md: 92, sm: 70, xs: 58, xxs: 48 };
const CARD_H = 1.56;

function slotPositions(lineup, horizontal) {
  const out = [];
  lineup.teams.forEach((team, t) => {
    for (const row of ROWS) {
      const ids = team.slots[row];
      ids.forEach((id, i) => {
        // Dikeyde kenarlara pay bırakılır; yatayda kısa kenar kartlara eşit bölünür.
        const across = horizontal ? ((i + 0.5) / ids.length) * 100 : ((i + 1) / (ids.length + 1)) * 100;
        const depth = t === 0 ? ROW_DEPTH[row] : 100 - ROW_DEPTH[row];
        out.push({
          ref: { team: t, row, index: i },
          id,
          across,
          ...(horizontal ? { x: depth, y: across } : { x: across, y: depth }),
        });
      });
    }
  });
  return out;
}

/** Ölçülen sahaya sığan en büyük kart: aynı satırdaki kartlar ve ardışık satırlar üst üste binmesin. */
function fitCardSize(lineup, box) {
  if (!box.w) return 'xs';
  const maxRow = Math.max(1, ...lineup.teams.flatMap((t) => ROWS.map((r) => t.slots[r].length)));
  const long = box.horizontal ? box.w : box.h; // kaleden kaleye
  const short = box.horizontal ? box.h : box.w; // kenar çizgisinden kenar çizgisine
  const rowGap = (long * (ROW_DEPTH.def - ROW_DEPTH.gk)) / 100;
  const edge = (long * ROW_DEPTH.gk) / 100; // kalecinin kale çizgisine uzaklığı
  const maxW = box.horizontal
    ? // satırlar dikey: kart yükseklikleri satıra, kart genişlikleri satır aralığına sığmalı
      Math.min(((short / maxRow) * 0.94) / CARD_H, rowGap * 0.9, edge * 1.9)
    : Math.min((short / (maxRow + 1)) * 0.9, (rowGap * 0.97) / CARD_H, (edge * 2.1) / CARD_H);
  return Object.keys(CARD_W).find((s) => CARD_W[s] <= maxW) ?? 'xxs';
}

/** Kapsayıcı genişliği ve pencere yüksekliğinden saha kutusu: yön, genişlik, yükseklik. */
function usePitchBox(ref, reserve) {
  const [box, setBox] = useState({ w: 0, h: 0, horizontal: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const avail = el.clientWidth;
      const vh = window.innerHeight;
      const horizontal = avail >= WIDE_FROM;
      let w;
      let h;
      if (horizontal && reserve && typeof reserve === 'object') {
        // Ekrana sığdır: sahanın sayfadaki üst kenarından pencerenin altına (alt pay hariç) kalan yükseklik.
        // Yükseklik azsa saha yayvanlaşır (en çok maxRatio), kartlar fitCardSize ile küçülür.
        const top = el.getBoundingClientRect().top + window.scrollY;
        const availH = Math.max(260, vh - top - reserve.bottom);
        w = Math.round(Math.min(avail, availH * reserve.maxRatio));
        h = Math.round(Math.min(availH, w / RATIO.yatay));
      } else {
        w = Math.round(
          horizontal
            ? Math.min(avail, Math.max(300, vh - (reserve ?? RESERVE_HORIZONTAL)) * RATIO.yatay)
            : Math.min(avail, MAX_VERTICAL_W, Math.max(280, vh - RESERVE_VERTICAL) / RATIO.dikey),
        );
        h = Math.round(horizontal ? w / RATIO.yatay : w * RATIO.dikey);
      }
      setBox((b) => (b.w === w && b.h === h && b.horizontal === horizontal ? b : { w, h, horizontal }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ref, reserve]);
  return box;
}

/** Saha çizgileri: koyu zemin, ince gri çizgiler. Yatay sahada dikey çizim eksenleri değiştirilerek kullanılır. */
function PitchLines({ horizontal }) {
  const H = 100 * ratioOf(horizontal); // uzun kenarın viewBox uzunluğu
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox={horizontal ? `0 0 ${H} 100` : `0 0 100 ${H}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      <g transform={horizontal ? 'matrix(0 1 1 0 0 0)' : undefined}>
        <g fill="none" stroke="#34343A" strokeWidth="1" vectorEffect="non-scaling-stroke">
          <rect x="3" y="3" width="94" height={H - 6} rx="4" vectorEffect="non-scaling-stroke" />
          <line x1="3" y1={H / 2} x2="97" y2={H / 2} vectorEffect="non-scaling-stroke" />
          <ellipse cx="50" cy={H / 2} rx="13" ry="8" vectorEffect="non-scaling-stroke" />
          {/* ceza sahaları */}
          <path d="M27 3v20h46V3" vectorEffect="non-scaling-stroke" />
          <path d="M39 3v8h22V3" vectorEffect="non-scaling-stroke" />
          <path d={`M27 ${H - 3}v-20h46v20`} vectorEffect="non-scaling-stroke" />
          <path d={`M39 ${H - 3}v-8h22v8`} vectorEffect="non-scaling-stroke" />
        </g>
        <circle cx="50" cy={H / 2} r="0.9" fill="#45454C" />
      </g>
    </svg>
  );
}

/** Takım arkadaşlarını birleştiren kesikli taktik çizgileri. */
function TacticLines({ positions, lineup, drawKey, horizontal }) {
  const lines = [];
  lineup.teams.forEach((team, t) => {
    const color = BIB_BY_ID[team.color]?.hex ?? '#fff';
    const at = (row) => positions.filter((p) => p.ref.team === t && p.ref.row === row);
    const gk = at('gk')[0];
    const defs = at('def');
    const atts = at('att');
    if (gk) defs.forEach((d) => lines.push({ a: gk, b: d, color }));
    atts.forEach((a) => {
      const near = [...defs].sort((p, q) => Math.abs(p.across - a.across) - Math.abs(q.across - a.across))[0];
      if (near) lines.push({ a: near, b: a, color });
    });
  });
  // viewBox: kısa kenar 100 birim, uzun kenar orana göre; yüzdeler buna ölçeklenir.
  const long = 100 * ratioOf(horizontal);
  const vw = horizontal ? long : 100;
  const vh = horizontal ? 100 : long;
  return (
    <svg
      key={`${drawKey}-${horizontal ? 'yatay' : 'dikey'}`}
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox={`0 0 ${vw} ${vh}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {lines.map((l, i) => (
        <motion.line
          key={`${l.a.id}-${l.b.id}`}
          x1={(l.a.x / 100) * vw}
          y1={(l.a.y / 100) * vh}
          x2={(l.b.x / 100) * vw}
          y2={(l.b.y / 100) * vh}
          stroke={l.color}
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ delay: 0.5 + i * 0.04, duration: 0.6 }}
        />
      ))}
    </svg>
  );
}

function Slot({ pos, player, team, size, editable, selected, onTap, order, drawKey, reveal, horizontal, mvp, goals, stats, activeId }) {
  const id = slotId(pos.ref);
  const drag = useDraggable({ id, disabled: !editable });
  const drop = useDroppable({ id, disabled: !editable });
  const isActive = activeId === id;
  const isTarget = drop.isOver && activeId && !isActive;
  // Yeni kurada kartlar orta sahadan kendi yarılarına dağılır.
  const fromCenter = pos.ref.team === 0 ? 160 : -160;

  return (
    <div
      ref={drop.setNodeRef}
      className="absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${pos.x}%`, top: `${pos.y}%`, zIndex: selected ? 5 : 1 }}
    >
      <motion.div
        // Aynı kura içinde yer değiştiren kart eski yerinden yeni yerine kayar.
        layoutId={`card-${drawKey}-${pos.id}`}
        key={`${drawKey}-${pos.id}`}
        initial={
          reveal ? { opacity: 0, scale: 0.3, x: horizontal ? fromCenter : 0, y: horizontal ? 0 : fromCenter } : false
        }
        animate={{ opacity: 1, scale: isTarget ? 1.08 : 1, x: 0, y: 0 }}
        transition={{
          layout: { type: 'spring', stiffness: 380, damping: 32 },
          default: { type: 'spring', stiffness: 300, damping: 24, delay: order * 0.045 },
        }}
      >
        <button
          type="button"
          ref={drag.setNodeRef}
          {...drag.listeners}
          {...drag.attributes}
          onClick={() => editable && onTap(pos.ref)}
          aria-label={`${player?.name ?? 'Boş'}${editable ? ', yer değiştirmek için seç' : ''}`}
          aria-pressed={editable ? selected : undefined}
          className={`block touch-none rounded-xl ${editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
          style={{ opacity: isActive ? 0.25 : 1 }}
        >
          <PlayerCard
            player={player}
            size={size}
            teamColor={team.color}
            offPosition={isOffPosition(player, pos.ref.row)}
            selected={selected || isTarget}
            mvp={mvp}
            goals={goals}
            stats={stats}
          />
        </button>
      </motion.div>
    </div>
  );
}

/**
 * @param {{ lineup, playersById, editable?, onSwap?(a,b), mvpId?, goals?, drawKey?, reserve? }} props
 *   reserve: yatay sahada pencere yüksekliğinden düşülecek px (pencere içinde başlık/skor daha uzunsa büyüt),
 *   ya da { bottom, maxRatio }: sahanın üstü ölçülür, altta `bottom` px kalacak şekilde ekrana sığdırılır.
 */
export function Pitch({ lineup, playersById, editable = false, onSwap, mvpId, goals = {}, statsById, drawKey = 'x', reserve }) {
  const wrapRef = useRef(null);
  const box = usePitchBox(wrapRef, reserve);
  const { horizontal } = box;
  const size = fitCardSize(lineup, box);
  const positions = useMemo(() => slotPositions(lineup, horizontal), [lineup, horizontal]);
  const [selected, setSelected] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const lastDraw = useRef(null);
  const reveal = lastDraw.current !== drawKey;
  useEffect(() => {
    // Kartlar saha ölçülüp ilk kez çizildikten sonra "görüldü" say; yoksa açılış dağılımı kaybolur.
    if (box.w) lastDraw.current = drawKey;
  });

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  useEffect(() => setSelected(null), [drawKey]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setSelected(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tap = (ref) => {
    if (!selected) {
      play('tap');
      return setSelected(ref);
    }
    if (slotId(selected) === slotId(ref)) return setSelected(null);
    play('swap');
    onSwap?.(selected, ref);
    setSelected(null);
  };

  const activePos = activeId ? positions.find((p) => slotId(p.ref) === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => {
        setActiveId(e.active.id);
        setSelected(null);
        navigator.vibrate?.(12);
      }}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={(e) => {
        setActiveId(null);
        if (e.over && e.over.id !== e.active.id) {
          play('swap');
          onSwap?.(parseSlotId(e.active.id), parseSlotId(e.over.id));
          navigator.vibrate?.(8);
        }
      }}
    >
      <div ref={wrapRef} className="w-full">
        {box.w > 0 && (
          <div
            data-pitch={horizontal ? 'yatay' : 'dikey'}
            className="relative mx-auto overflow-hidden rounded-4xl bg-ink-900"
            style={{ width: box.w, height: box.h }}
          >
            <PitchLines horizontal={horizontal} />
            <TacticLines positions={positions} lineup={lineup} drawKey={drawKey} horizontal={horizontal} />
            <LayoutGroup id="pitch">
              {positions.map((pos, i) => (
                <Slot
                  key={slotId(pos.ref)}
                  pos={pos}
                  order={i}
                  drawKey={drawKey}
                  reveal={reveal}
                  horizontal={horizontal}
                  player={playersById[pos.id]}
                  team={lineup.teams[pos.ref.team]}
                  size={size}
                  editable={editable}
                  selected={selected && slotId(selected) === slotId(pos.ref)}
                  onTap={tap}
                  mvp={mvpId === pos.id}
                  goals={goals[pos.id] ?? 0}
                  stats={statsById ? (statsById[pos.id] ?? NO_STATS) : undefined}
                  activeId={activeId}
                />
              ))}
            </LayoutGroup>
          </div>
        )}
      </div>
      <DragOverlay dropAnimation={{ duration: 180 }}>
        {activePos ? (
          <div style={{ transform: 'rotate(-4deg) scale(1.12)' }}>
            <PlayerCard
              player={playersById[activePos.id]}
              size={size}
              teamColor={lineup.teams[activePos.ref.team].color}
              selected
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
