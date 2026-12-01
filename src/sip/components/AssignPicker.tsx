import React, { useState } from 'react';
import { Button } from '../../components/ui/Button';
import type { MemberAccount } from '../../types';
import { comparePeopleByLastName } from '../utils/sortPeople';

const GROUPS = [
  ['strategie', 'Strategieführung'],
  ['mitglied', 'Mitglieder'],
  ['gast', 'Gäste'],
] as const;

/** Auswahl nach Rolle sortiert. Für Personen ohne Konto kann man einen Namen eingeben. */
export const AssigneeOptions: React.FC<{ people: MemberAccount[] }> = ({ people }) => (
  <>
    {GROUPS.map(([role, label]) => {
      const names = [
        ...new Set(people.filter((p) => p.role === role).map((p) => p.name.trim())),
      ]
        .filter(Boolean)
        .sort(comparePeopleByLastName);
      return names.length === 0 ? null : (
        <optgroup key={role} label={label}>
          {names.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </optgroup>
      );
    })}
  </>
);

const OTHER = '__other__';
const fieldClass =
  'min-h-11 min-w-0 flex-1 basis-48 rounded-lg border border-control bg-page px-3 py-2 text-base text-fg';

interface AssignPickerProps {
  id: string;
  people: MemberAccount[];
  current?: string | null;
  onAssign: (name: string) => void;
}

export const AssignPicker: React.FC<AssignPickerProps> = ({ id, people, current, onAssign }) => {
  const [selected, setSelected] = useState('');
  const [otherName, setOtherName] = useState('');
  const name = (selected === OTHER ? otherName : selected).trim();

  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name || name === current) return;
        onAssign(name);
        setSelected('');
        setOtherName('');
      }}
    >
      <label htmlFor={id} className="text-[15px] text-muted">
        {current ? 'Neu zuweisen an' : 'Zuweisen an'}
      </label>
      <div className="flex flex-wrap gap-2">
        <select
          id={id}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className={fieldClass}
        >
          <option value="">Bitte auswählen</option>
          <AssigneeOptions people={people} />
          <option value={OTHER}>Anderer Name …</option>
        </select>
        {selected === OTHER && (
          <input
            type="text"
            value={otherName}
            onChange={(e) => setOtherName(e.target.value)}
            aria-label="Name der Person"
            placeholder="Name eingeben"
            className={fieldClass}
            autoFocus
          />
        )}
        <Button type="submit" disabled={!name || name === current}>
          Zuweisen
        </Button>
      </div>
    </form>
  );
};
