import { useRef, useState, type KeyboardEvent } from 'react';

type Part = 'day' | 'month' | 'year';
interface Texts { day: string; month: string; year: string; birthExample: string; badDate: string }

const digitsOf = (value: string) => value.replace(/\D/g, '');
/** ¿Ya quedó escrita esta casilla, para pasar sola a la siguiente? */
const isFull = (part: Part, value: string) => part !== 'year' && (value.length === 2 || (value.length === 1 && Number(value) > (part === 'day' ? 3 : 1)));

/** `aaaa-mm-dd`, o vacío mientras falte algo o la fecha no exista. */
export function isoBirthDate({ day, month, year }: Record<Part, string>, today = new Date()): string {
  if (!day || !month || year.length !== 4 || Number(year) < 1900) return '';
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getMonth() !== Number(month) - 1 || date.getDate() !== Number(day) || date > today) return '';
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** Fecha de nacimiento con el teclado de números: en varios celulares el calendario obliga a pasar año por año. */
export function BirthDateField({ label, texts, monthFirst, onChange }: { label: string; texts: Texts; monthFirst?: boolean; onChange: (iso: string) => void }) {
  const [parts, setParts] = useState<Record<Part, string>>({ day: '', month: '', year: '' });
  const boxes = useRef<Partial<Record<Part, HTMLInputElement | null>>>({});
  const order: Part[] = monthFirst ? ['month', 'day', 'year'] : ['day', 'month', 'year'];

  const wrong = Boolean(parts.day && parts.month) && parts.year.length === 4 && !isoBirthDate(parts);

  function write(index: number, raw: string) {
    const part = order[index];
    const following = order[index + 1] as Part | undefined;
    const typed = digitsOf(raw);
    const next = { ...parts };
    let focus: Part | undefined;
    if (index === 0 && typed.length === 8) {
      // La fecha completa en la primera casilla (pegada o sugerida por el teclado).
      next[order[0]] = typed.slice(0, 2); next[order[1]] = typed.slice(2, 4); next.year = typed.slice(4);
      focus = 'year';
    } else {
      const limit = part === 'year' ? 4 : 2;
      next[part] = typed.slice(0, limit);
      const extra = typed.slice(limit);
      if (following && extra && !next[following]) next[following] = extra;
      if (following && (extra || isFull(part, next[part]) || (typed !== '' && /\D$/.test(raw)))) focus = following;
    }
    setParts(next);
    onChange(isoBirthDate(next));
    if (focus) boxes.current[focus]?.focus();
  }

  function goBack(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === 'Backspace' && !event.currentTarget.value && index > 0) boxes.current[order[index - 1]]?.focus();
  }

  return (
    <div className="portal-field" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="portal-date">
        {order.map((part, index) => (
          <label key={part} className={part === 'year' ? 'is-year' : undefined}>
            <small>{texts[part]}</small>
            <input type="tel" inputMode="numeric" autoComplete="off" maxLength={10} value={parts[part]} autoFocus={index === 0}
              ref={(element) => { boxes.current[part] = element; }}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => write(index, event.target.value)} onKeyDown={(event) => goBack(event, index)} />
          </label>
        ))}
      </div>
      <small className="portal-date-example" role={wrong ? 'alert' : undefined}>{wrong ? texts.badDate : texts.birthExample}</small>
    </div>
  );
}
