import { useState } from 'react';
import { Button, Field, Icon, IconButton, Sheet, useToast } from '../../components/ui';
import { WEEKDAYS, fmtMinute, fmtSchedule, parseMinute } from '../../lib/format';
import { Stepper } from './MatchTab';

// Pazartesiden başlayan hafta (Türkiye'de alışılan sıra); değerler JS getDay (0 = pazar).
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** "Her perşembe 22:00" gibi düzenli maçlar. Herkes görür, yalnız yönetici değiştirir. */
export function Schedules({ group, run }) {
  const toast = useToast();
  const isAdmin = group.me.isAdmin;
  const schedules = group.schedules ?? [];
  const [editing, setEditing] = useState(null); // null | 'new' | schedule

  if (!isAdmin && !schedules.length) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl font-extrabold uppercase leading-none">Düzenli maçlar</h2>
          <p className="mt-1 text-sm text-ink-400">Her hafta aynı gün ve saatte oynanan maçlar kendiliğinden açılır.</p>
        </div>
        {isAdmin && <IconButton icon="plus" label="Düzenli maç ekle" variant="lime" onClick={() => setEditing('new')} />}
      </div>

      {schedules.length ? (
        <ul className="space-y-2">
          {schedules.map((s) => (
            <li
              key={s.id}
              className={`flex items-center gap-3 rounded-4xl bg-ink-900 p-3 pr-4 ${s.active ? '' : 'opacity-60'}`}
            >
              <span
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-full font-display text-lg font-extrabold uppercase ${
                  s.active ? 'bg-lime-400 text-ink-950' : 'bg-ink-700 text-ink-300'
                }`}
                aria-hidden
              >
                {WEEKDAYS[s.weekday].slice(0, 3)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{fmtSchedule(s)}</span>
                <span className="block truncate text-sm text-ink-400">
                  {[s.place || 'Saha belirtilmedi', `${s.capacity} kişi`, s.active ? null : 'duraklatıldı']
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </span>
              {isAdmin && (
                <IconButton icon="edit" label={`${fmtSchedule(s)} düzenle`} size={40} onClick={() => setEditing(s)} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="flex w-full items-center gap-3 rounded-4xl border border-dashed border-ink-600 p-4 text-left text-sm text-ink-300 hover:border-lime-400"
        >
          <Icon name="repeat" className="shrink-0 text-lime-400" />
          Her hafta aynı gün mü oynuyorsunuz? Bir kez kur, her haftanın maçı kendiliğinden açılsın.
        </button>
      )}

      {isAdmin && (
        <ScheduleSheet
          key={editing === 'new' ? 'new' : editing?.id ?? 'none'}
          open={Boolean(editing)}
          schedule={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (body) => {
            if (editing === 'new') {
              await run('POST', '/schedules', body);
              toast(`${fmtSchedule(body)} kuruldu. Bu haftanın maçı açıldı.`);
            } else {
              await run('PATCH', `/schedules/${editing.id}`, body);
              toast('Düzenli maç güncellendi');
            }
          }}
          onToggle={
            editing && editing !== 'new'
              ? async () => {
                  await run('PATCH', `/schedules/${editing.id}`, { active: !editing.active });
                  toast(editing.active ? 'Duraklatıldı: yeni hafta açılmayacak' : 'Yeniden başladı');
                }
              : undefined
          }
          onDelete={
            editing && editing !== 'new'
              ? async () => {
                  await run('DELETE', `/schedules/${editing.id}`);
                  toast('Düzenli maç kaldırıldı');
                }
              : undefined
          }
        />
      )}
    </section>
  );
}

function ScheduleSheet({ open, schedule, onClose, onSave, onToggle, onDelete }) {
  const [form, setForm] = useState({
    weekday: schedule?.weekday ?? 4,
    time: fmtMinute(schedule?.minute ?? 21 * 60),
    place: schedule?.place ?? '',
    capacity: schedule?.capacity ?? 14,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function act(fn) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    const minute = parseMinute(form.time);
    if (minute == null) {
      setError('Saati 22:00 biçiminde gir.');
      return;
    }
    act(() => onSave({ weekday: form.weekday, minute, place: form.place, capacity: Number(form.capacity) }));
  }

  return (
    <Sheet open={open} onClose={onClose} kicker={schedule ? 'Düzenle' : 'Yeni'} title="Düzenli maç">
      <form onSubmit={submit} className="space-y-5">
        <div>
          <span className="label">Gün</span>
          <div className="grid grid-cols-7 gap-1.5">
            {WEEK_ORDER.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={form.weekday === d}
                aria-label={WEEKDAYS[d]}
                onClick={() => set('weekday', d)}
                className={`h-11 rounded-full text-sm font-semibold ${
                  form.weekday === d ? 'bg-lime-400 text-ink-950' : 'bg-ink-800 text-ink-200'
                }`}
              >
                {WEEKDAYS[d].slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
        <Field label="Saat" hint="İstanbul saatiyle.">
          <input type="time" className="field" value={form.time} onChange={(e) => set('time', e.target.value)} required />
        </Field>
        <Field label="Saha">
          <input
            className="field"
            value={form.place}
            onChange={(e) => set('place', e.target.value)}
            placeholder="ornek: Yıldız Halı Saha, 2 numara"
            maxLength={60}
          />
        </Field>
        <Field label="Kontenjan" hint="Bundan fazlası yedek listesine düşer.">
          <Stepper value={Number(form.capacity)} min={4} max={30} step={2} onChange={(v) => set('capacity', v)} suffix="kişi" />
        </Field>
        <p className="text-xs text-ink-400">
          Her haftanın maçı bir önceki maç saati geçince açılır. Gruptakiler her maça ayrıca “geliyorum” der; gruba üye olmak
          her maça gelmek demek değil.
        </p>
        {error && <p className="text-sm text-live">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {schedule ? 'Kaydet' : 'Düzenli maçı kur'}
        </Button>
        {onToggle && (
          <Button variant="ghost" className="w-full" disabled={busy} onClick={() => act(onToggle)}>
            {schedule.active ? 'Duraklat' : 'Yeniden başlat'}
          </Button>
        )}
        {onDelete && (
          <Button
            variant="danger"
            className="w-full"
            icon="trash"
            disabled={busy}
            onClick={() => {
              if (!window.confirm('Düzenli maç kaldırılsın mı? Kimsenin cevap vermediği gelecek maç da silinir.')) return;
              act(onDelete);
            }}
          >
            Kaldır
          </Button>
        )}
      </form>
    </Sheet>
  );
}
