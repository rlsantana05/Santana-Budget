import React from 'react';
import {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  DatePicker,
  DatePickerContent,
  DatePickerInput,
  DatePickerTrigger,
} from '@ui-sdk/react/date-picker';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';

interface DatePickerFieldProps {
  id?: string;
  value: string;
  onChange: (isoDate: string) => void;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
}

export const DatePickerField: React.FC<DatePickerFieldProps> = ({
  id,
  value,
  onChange,
  ariaLabel,
  placeholder,
  className = '',
}) => (
  <DatePicker
    value={value || null}
    onValueChange={(next) => {
      if (typeof next === 'string') {
        onChange(next);
      }
    }}
    showOutsideDays
    className={`relative w-full ${className}`}
  >
    <div className="flex items-center w-full rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] focus-within:ring-2 focus-within:ring-[var(--accent)]/40 apple-transition">
      <DatePickerInput
        id={id}
        aria-label={ariaLabel}
        placeholder={placeholder}
        className="w-full min-w-0 bg-transparent pl-3 pr-1 py-2 text-[13px] font-mono-num text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
      />
      <DatePickerTrigger
        type="button"
        aria-label="Open calendar"
        className="shrink-0 p-2 mr-0.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition focus:outline-none"
      >
        <CalendarIcon className="w-4 h-4" aria-hidden="true" />
      </DatePickerTrigger>
    </div>

    <DatePickerContent
      sideOffset={6}
      className="z-[60] w-[280px] rounded-[16px] bg-[var(--surface)] border border-[var(--border)] p-3 text-[var(--text-primary)] outline-none transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95"
      style={{ boxShadow: 'var(--shadow-popover)' }}
    >
      <div className="flex items-center justify-between gap-2 pb-2.5">
        <CalendarPrevious
          type="button"
          aria-label="Previous month"
          className="w-7 h-7 flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] data-disabled:opacity-35 apple-transition"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </CalendarPrevious>
        <CalendarHeading className="text-[13.5px] font-semibold text-[var(--text-primary)]" />
        <CalendarNext
          type="button"
          aria-label="Next month"
          className="w-7 h-7 flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] data-disabled:opacity-35 apple-transition"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </CalendarNext>
      </div>

      <CalendarGrid className="w-full table-fixed border-separate border-spacing-y-0.5">
        <CalendarWeekdays>
          {(index) => (
            <CalendarWeekday
              index={index}
              className="pb-1.5 text-[11px] font-medium text-[var(--text-tertiary)] text-center"
            />
          )}
        </CalendarWeekdays>
        <CalendarWeeks>
          {(cell) => (
            <CalendarDay
              value={cell.date}
              className="h-8 w-8 p-0 text-center align-middle rounded-full cursor-pointer select-none text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--control-bg)] data-outside:text-[var(--text-tertiary)]/50 data-today:ring-1 data-today:ring-inset data-today:ring-[var(--accent)]/60 data-selected:bg-[var(--accent)] data-selected:text-white data-selected:hover:bg-[var(--accent-hover)] data-disabled:opacity-35 apple-transition"
            />
          )}
        </CalendarWeeks>
      </CalendarGrid>
    </DatePickerContent>
  </DatePicker>
);
