import React, { useEffect, useState } from 'react';
import { round2 } from '../../engine/paycheckPlanEngine';

interface DollarInputProps {
  id?: string;
  ariaLabel?: string;
  value: number;
  onChangeValue: (next: number) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}

export const DollarInput: React.FC<DollarInputProps> = ({
  id,
  ariaLabel,
  value,
  onChangeValue,
  disabled = false,
  className = '',
  placeholder = '0.00',
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => round2(value).toFixed(2));

  useEffect(() => {
    if (!focused) {
      setDraft(round2(value).toFixed(2));
    }
  }, [value, focused]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    const clean = round2(value);
    setDraft(clean === 0 ? '' : String(clean));
    e.currentTarget.select();
  };

  const handleBlur = () => {
    setFocused(false);
    const cleaned = draft.replace(/[$,\s]/g, '').trim();
    if (!cleaned) {
      onChangeValue(0);
      setDraft('0.00');
      return;
    }
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed >= 0) {
      const rounded = round2(parsed);
      onChangeValue(rounded);
      setDraft(rounded.toFixed(2));
    } else {
      setDraft(round2(value).toFixed(2));
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    const cleaned = raw.replace(/[$,\s]/g, '').trim();
    if (!cleaned) {
      onChangeValue(0);
      return;
    }
    if (/^\d*\.?\d{0,2}$/.test(cleaned)) {
      const parsed = Number.parseFloat(cleaned);
      if (Number.isFinite(parsed) && parsed >= 0) {
        onChangeValue(round2(parsed));
      }
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      disabled={disabled}
      placeholder={placeholder}
      value={focused ? draft : round2(value).toFixed(2)}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      className={className}
    />
  );
};
