import { play, useSound } from '../lib/sound';
import { IconButton } from './ui';

/** Ses aç/kapat düğmesi. Açınca kısa bir tık çalar ki ses geldiği duyulsun. */
export function SoundToggle({ size = 44, className }) {
  const [on, setOn] = useSound();
  return (
    <IconButton
      icon={on ? 'volume' : 'volumeOff'}
      label={on ? 'Sesi kapat' : 'Sesi aç'}
      aria-pressed={on}
      size={size}
      className={className}
      onClick={() => {
        setOn(!on);
        if (!on) play('tap');
      }}
    />
  );
}
