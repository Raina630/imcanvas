import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];

function dayKey(day) {
  const pad = value => String(value).padStart(2, '0');
  return day.getFullYear() + '-' + pad(day.getMonth() + 1) + '-' + pad(day.getDate());
}

function shiftMonth(day, offset) {
  const last = new Date(day.getFullYear(), day.getMonth() + offset + 1, 0, 12);
  last.setDate(Math.min(day.getDate(), last.getDate()));
  return last;
}

export function ScheduleCalendar({ date, onChange, today, minDate = today, label = '选择执行日期', quickNavigation = false }) {
  const selectedCursor = date && (!minDate || date >= minDate) ? date : minDate || today;
  const [cursor, setCursor] = useState(selectedCursor);
  const [view, setView] = useState('days');
  const activeButton = useRef(null);
  const moveFocus = useRef(true);
  const day = new Date(cursor + 'T12:00:00');
  const year = day.getFullYear();
  const month = day.getMonth();
  const monthLabel = year + '年' + (month + 1) + '月';
  const firstWeekday = (new Date(year, month, 1, 12).getDay() + 6) % 7;
  const dayCount = new Date(year, month + 1, 0, 12).getDate();
  const weeks = Math.ceil((firstWeekday + dayCount) / 7);
  const firstYear = Math.floor(year / 10) * 10 - 1;
  const navigationStep = view === 'years' ? 120 : view === 'months' ? 12 : 1;
  const navigationUnit = view === 'years' ? '十年' : view === 'months' ? '一年' : '个月';

  useEffect(() => {
    setCursor(selectedCursor);
  }, [selectedCursor]);

  useLayoutEffect(() => {
    if (moveFocus.current) {
      activeButton.current?.focus({ preventScroll: true });
      moveFocus.current = false;
    }
  }, [cursor, view]);

  function showView(next) {
    moveFocus.current = true;
    setView(next);
  }

  function move(nextDay, keyboard = false) {
    const next = dayKey(nextDay);
    const bounded = minDate && next < minDate ? minDate : next;
    if (bounded !== cursor) {
      moveFocus.current = keyboard;
      setCursor(bounded);
    }
  }

  function navigate(event) {
    let next = new Date(day);
    const weekday = (day.getDay() + 6) % 7;
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    if (Object.hasOwn(offsets, event.key)) {
      next.setDate(day.getDate() + offsets[event.key]);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      next = shiftMonth(day, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1));
    } else {
      return;
    }
    event.preventDefault();
    move(next, true);
  }

  return <div className="im-schedule-calendar">
    <div className="im-schedule-month">
      {quickNavigation ? <div className="im-schedule-period-heading" aria-live="polite" aria-atomic="true">
        {view === 'years' ? <strong>{firstYear}–{firstYear + 11}年</strong> : <>
          <button type="button" className="im-schedule-period-title" aria-label={'选择年份，当前' + year + '年'}
            onClick={() => showView('years')}>{year}年</button>
          {view === 'days' && <button type="button" className="im-schedule-period-title" aria-label={'选择月份，当前' + (month + 1) + '月'}
            onClick={() => showView('months')}>{month + 1}月</button>}
        </>}
      </div> : <strong aria-live="polite" aria-atomic="true">{monthLabel}</strong>}
      <button type="button" aria-label={'上' + navigationUnit} disabled={!!minDate && cursor.slice(0, 7) <= minDate.slice(0, 7)}
        onClick={() => move(shiftMonth(day, -navigationStep))}><ChevronLeft size={16} aria-hidden="true" /></button>
      <button type="button" aria-label={'下' + navigationUnit} onClick={() => move(shiftMonth(day, navigationStep))}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
    {view !== 'days' ? <div className="im-schedule-period-grid" role="group" aria-label={view === 'years' ? '选择年份' : '选择月份'}>
      {Array.from({ length: 12 }, (_, index) => {
        const value = view === 'years' ? firstYear + index : index;
        const active = view === 'years' ? value === year : value === month;
        const current = view === 'years' ? String(value) === today.slice(0, 4)
          : year === Number(today.slice(0, 4)) && value === Number(today.slice(5, 7)) - 1;
        return <button key={value} type="button" className={'im-schedule-period-option' + (active ? ' selected' : '')}
          aria-label={view === 'years' ? value + '年' : year + '年' + (value + 1) + '月'}
          aria-pressed={active} aria-current={current ? 'true' : undefined} ref={active ? activeButton : undefined}
          onClick={() => {
            move(shiftMonth(day, view === 'years' ? (value - year) * 12 : value - month));
            showView(view === 'years' ? 'months' : 'days');
          }}>{view === 'years' ? value : value + 1 + '月'}</button>;
      })}
    </div> : <table role="grid" aria-label={monthLabel + '，' + label}>
      <thead><tr>{weekdays.map(label => <th key={label} scope="col" abbr={'星期' + label}>{label}</th>)}</tr></thead>
      <tbody>{Array.from({ length: weeks }, (_, week) => <tr key={week}>
        {weekdays.map((weekday, column) => {
          const number = week * 7 + column - firstWeekday + 1;
          if (number < 1 || number > dayCount) return <td key={weekday} />;
          const key = dayKey(new Date(year, month, number, 12));
          const selected = key === date;
          const current = key === today;
          return <td key={weekday} aria-selected={selected}>
            <button type="button" className={'im-schedule-day' + (selected ? ' selected' : '')}
              aria-label={monthLabel + number + '日，星期' + weekday} aria-current={current ? 'date' : undefined}
              disabled={!!minDate && key < minDate} tabIndex={key === cursor ? 0 : -1} ref={key === cursor ? activeButton : undefined}
              onFocus={() => setCursor(key)} onKeyDown={navigate} onClick={() => onChange(key)}>{number}</button>
          </td>;
        })}
      </tr>)}</tbody>
    </table>}
  </div>;
}
