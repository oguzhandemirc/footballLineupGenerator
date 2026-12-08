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
import { useEffect, useMemo, useRef, useState } from 'react';
import { BIB_BY_ID, ROWS } from '../lib/constants';
import { isOffPosition, parseSlotId, slotId } from '../lib/lineup';
import { PlayerCard } from './PlayerCard';

// Saha koordinatları (yüzde). A takımı üst yarı, B takımı alt yarı (ayna).
// Satır aralığı (%16.5) kart yüksekliğinden büyük tutulur ki kartlar üst üste binmesin:
// telefonda saha ~343×576 px, xs kart 58×90 px; masaüstünde 560×940 px, md kart 92×143 px.
const ROW_Y = { gk: 8.5, def: 25, att: 41.5 };
const PITCH_RATIO = 1.68; // yükseklik / genişlik
const H = 100 * PITCH_RATIO;

function rowX(count, i) {
  return ((i + 1) / (count + 1)) * 100;
}

function slotPositions(lineup) {
  const out = [];
  lineup.teams.forEach((team, t) => {
    for (const row of ROWS) {
      const ids = team.slots[row];
      ids.forEach((id, i) => {
        const y = t === 0 ? ROW_Y[row] : 100 - ROW_Y[row];
        out.push({ ref: { team: t, row, index: i }, id, x: rowX(ids.length, i), y });
      });
    }
  });
  return out;
}

function cardSize(lineup, wide) {
  const maxRow = Math.max(...lineup.teams.flatMap((t) => ROWS.map((r) => t.slots[r].length)));
  if (wide) return maxRow <= 4 ? 'md' : maxRow <= 5 ? 'sm' : 'xs';
  return maxRow <= 4 ? 'xs' : 'xxs';
}

function useWide() {
  const q = '(min-width: 640px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Saha çizgileri: koyu zemin, ince gri çizgiler (referanstaki gibi). */
function PitchLines() {
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox={`0 0 100 ${H}`}
      preserveAspectRatio="none"
      aria-hidden
    >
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
    </svg>
  );
}

/** Takım arkadaşlarını birleştiren kesikli taktik çizgileri. */
function TacticLines({ positions, lineup, drawKey }) {
  const lines = [];
  lineup.teams.forEach((team, t) => {
    const color = BIB_BY_ID[team.color]?.hex ?? '#fff';
    const at = (row) => positions.filter((p) => p.ref.team === t && p.ref.row === row);
    const gk = at('gk')[0];
    const defs = at('def');
    const atts = at('att');
    if (gk) defs.forEach((d) => lines.push({ a: gk, b: d, color }));
    atts.forEach((a) => {
      const near = [...defs].sort((p, q) => Math.abs(p.x - a.x) - Math.abs(q.x - a.x))[0];
      if (near) lines.push({ a: near, b: a, color });
    });
  });
  // viewBox yüksekliği = H, y yüzdesi buna ölçeklenir.
  return (
    <svg
      key={drawKey}
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox={`0 0 100 ${H}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {lines.map((l, i) => (
        <motion.line
          key={`${l.a.id}-${l.b.id}`}
          x1={l.a.x}
          y1={(l.a.y / 100) * H}
          x2={l.b.x}
          y2={(l.b.y / 100) * H}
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

function Slot({ pos, player, team, size, editable, selected, onTap, order, drawKey, reveal, mvp, goals, activeId }) {
  const id = slotId(pos.ref);
  const drag = useDraggable({ id, disabled: !editable });
  const drop = useDroppable({ id, disabled: !editable });
  const isActive = activeId === id;
  const isTarget = drop.isOver && activeId && !isActive;

  return (
    <div
      ref={drop.setNodeRef}
      className="absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${pos.x}%`, top: `${pos.y}%`, zIndex: selected ? 5 : 1 }}
    >
      <motion.div
        // Aynı kura içinde yer değiştiren kart eski yerinden yeni yerine kayar;
        // yeni kurada kartlar orta sahadan dağıtılır.
        layoutId={`card-${drawKey}-${pos.id}`}
        key={`${drawKey}-${pos.id}`}
        initial={reveal ? { opacity: 0, scale: 0.3, y: pos.ref.team === 0 ? 160 : -160 } : false}
        animate={{ opacity: 1, scale: isTarget ? 1.08 : 1, y: 0 }}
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
          />
        </button>
      </motion.div>
    </div>
  );
}

/**
 * @param {{ lineup, playersById, editable?, onSwap?(a,b), mvpId?, goals?, drawKey? }} props
 */
export function Pitch({ lineup, playersById, editable = false, onSwap, mvpId, goals = {}, drawKey = 'x' }) {
  const wide = useWide();
  const size = cardSize(lineup, wide);
  const positions = useMemo(() => slotPositions(lineup), [lineup]);
  const [selected, setSelected] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const lastDraw = useRef(null);
  const reveal = lastDraw.current !== drawKey;
  useEffect(() => {
    lastDraw.current = drawKey;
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
    if (!selected) return setSelected(ref);
    if (slotId(selected) === slotId(ref)) return setSelected(null);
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
          onSwap?.(parseSlotId(e.active.id), parseSlotId(e.over.id));
          navigator.vibrate?.(8);
        }
      }}
    >
      <div
        className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-4xl bg-ink-900"
        style={{ aspectRatio: `1 / ${PITCH_RATIO}` }}
      >
        <PitchLines />
        <TacticLines positions={positions} lineup={lineup} drawKey={drawKey} />
        <LayoutGroup id="pitch">
          {positions.map((pos, i) => (
            <Slot
              key={slotId(pos.ref)}
              pos={pos}
              order={i}
              drawKey={drawKey}
              reveal={reveal}
              player={playersById[pos.id]}
              team={lineup.teams[pos.ref.team]}
              size={size}
              editable={editable}
              selected={selected && slotId(selected) === slotId(pos.ref)}
              onTap={tap}
              mvp={mvpId === pos.id}
              goals={goals[pos.id] ?? 0}
              activeId={activeId}
            />
          ))}
        </LayoutGroup>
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
