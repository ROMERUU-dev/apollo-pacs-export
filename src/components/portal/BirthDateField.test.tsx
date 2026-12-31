import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BirthDateField, isoBirthDate } from './BirthDateField';

const texts = { day: 'Día', month: 'Mes', year: 'Año', birthExample: 'Por ejemplo: 05 09 1985', badDate: 'Esa fecha no existe.' };
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('BirthDateField', () => {
  it('is written with the number pad and moves on by itself', () => {
    const onChange = vi.fn();
    render(<BirthDateField label="Fecha de nacimiento" texts={texts} onChange={onChange} />);
    type('Día', '5');
    expect(screen.getByLabelText('Mes')).toHaveFocus();
    type('Mes', '09');
    expect(screen.getByLabelText('Año')).toHaveFocus();
    type('Año', '1985');
    expect(onChange).toHaveBeenLastCalledWith('1985-09-05');
    expect(document.querySelector('input[type="date"]')).toBeNull();
  });

  it('takes the whole date pasted in the first box', () => {
    const onChange = vi.fn();
    render(<BirthDateField label="Fecha" texts={texts} onChange={onChange} />);
    type('Día', '05/09/1985');
    expect(onChange).toHaveBeenLastCalledWith('1985-09-05');
  });

  it('says so when the date does not exist', () => {
    const onChange = vi.fn();
    render(<BirthDateField label="Fecha" texts={texts} onChange={onChange} />);
    type('Día', '31'); type('Mes', '02'); type('Año', '1985');
    expect(screen.getByRole('alert')).toHaveTextContent('Esa fecha no existe.');
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('asks for the month first in English and rejects days that do not exist', () => {
    render(<BirthDateField label="Date" texts={{ ...texts, day: 'Day', month: 'Month', year: 'Year' }} monthFirst onChange={vi.fn()} />);
    expect(screen.getAllByRole('textbox')[0]).toBe(screen.getByLabelText('Month'));
    expect(isoBirthDate({ day: '30', month: '02', year: '1985' })).toBe('');
    expect(isoBirthDate({ day: '29', month: '2', year: '1984' })).toBe('1984-02-29');
    expect(isoBirthDate({ day: '1', month: '1', year: '85' })).toBe('');
  });
});
