import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays } from 'lucide-react';
import { ScheduleCalendar } from './im-canvas-schedule-calendar.jsx';

const pad = value => String(value).padStart(2, '0');
const wheelRowHeight = 32;

function localDate(date) {
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function localScheduleValue(date) {
  return localDate(date) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

export function scheduleTimestamp(value) {
  if (!value) throw Error('请选择日期和时间。');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || localScheduleValue(date) !== value) {
    throw Error('该时间在本地时区不可用，请重新选择。');
  }
  if (date.getTime() <= Date.now()) throw Error('请选择晚于当前时间的日期和时间。');
  return date.getTime();
}

function ScheduleTimeWheel({ id, label, unit, value, max, onChange }) {
  const selected = Math.max(0, Math.min(max, Number(value) || 0));
  const wheelRef = useRef(null);
  useLayoutEffect(() => {
    wheelRef.current.scrollTop = selected * wheelRowHeight;
  }, []);

  function moveTo(next, behavior = 'smooth') {
    const nextValue = Math.max(0, Math.min(max, next));
    onChange(pad(nextValue));
    wheelRef.current?.scrollTo({ top: nextValue * wheelRowHeight, behavior });
  }
  return <div className="im-schedule-wheel-column">
    <span className="im-schedule-wheel-unit">{unit}</span>
    <div ref={wheelRef} className="im-schedule-wheel" role="listbox" aria-label={label}
      aria-activedescendant={id + '-option-' + selected} tabIndex={0}
      onScroll={event => {
        const next = Math.max(0, Math.min(max, Math.round(event.currentTarget.scrollTop / wheelRowHeight)));
        if (next !== selected) onChange(pad(next));
      }}
      onKeyDown={event => {
        const step = event.key === 'PageDown' || event.key === 'PageUp' ? 5 : 1;
        let next;
        if (event.key === 'ArrowDown' || event.key === 'PageDown') next = selected + step;
        else if (event.key === 'ArrowUp' || event.key === 'PageUp') next = selected - step;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = max;
        else return;
        event.preventDefault();
        moveTo(next);
      }}>
      {Array.from({ length: max + 1 }, (_, option) => <div key={option} id={id + '-option-' + option}
        className="im-schedule-wheel-option" role="option" aria-selected={option === selected}
        onClick={() => moveTo(option)}>{pad(option)}</div>)}
    </div>
  </div>;
}

export function ScheduleDateTimePicker({ id, label, value, onChange, disabled, portalRef }) {
  const popupId = useId();
  const trigger = useRef(null);
  const calendarPopup = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [initialValue, setInitialValue] = useState('');
  const open = expanded && !disabled;
  const [date, time] = (value || initialValue).split('T');
  const [hour, minute] = (time || '').split(':');
  const dateLabel = value && new Date(date + 'T12:00:00').toLocaleDateString('zh-CN', {
    year: 'numeric', month: 'short', day: 'numeric'
  }) + ' ' + time;

  useLayoutEffect(() => {
    if (!open) return;
    const panel = calendarPopup.current;
    const anchor = trigger.current;
    function reposition() {
      const rect = anchor.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      panel.style.width = Math.min(Math.max(rect.width, 320), 400, viewportWidth - 16) + 'px';
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8));
      const below = viewportHeight - rect.bottom - 8;
      const top = height <= below ? rect.bottom + 2 : Math.max(8, rect.top - height - 2);
      panel.style.left = left + 'px';
      panel.style.top = top + 'px';
      panel.style.maxHeight = Math.max(180, viewportHeight - 16) + 'px';
    }
    reposition();
    const observer = new ResizeObserver(reposition);
    observer.observe(panel);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!trigger.current?.contains(event.target) && !calendarPopup.current?.contains(event.target)) setExpanded(false);
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  function escape(event) {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    event.stopPropagation();
    setExpanded(false);
    trigger.current.focus({ preventScroll: true });
  }

  return <>
    <button ref={trigger} id={id} type="button" className="im-schedule-date" disabled={disabled}
      aria-label={'选择' + label + (value ? '，' + dateLabel : '')}
      aria-expanded={open} aria-controls={open ? popupId : undefined} onKeyDown={escape}
      onClick={() => {
        if (!open && !value) {
          // Default to today at 22:00; if that has passed, the next day's 22:00.
          const next = new Date();
          next.setHours(22, 0, 0, 0);
          if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
          const preset = localScheduleValue(next);
          setInitialValue(preset);
          onChange(preset);
        }
        setExpanded(!open);
      }}>
      <CalendarDays size={14} aria-hidden="true" />
      <span className="im-schedule-date-value">{dateLabel || '选择日期和时间'}</span>
    </button>
    {open && createPortal(<div ref={calendarPopup} id={popupId} className="im-schedule-calendar-layout"
      role="group" aria-label={'选择' + label} data-camera-ignore=""
      onClick={event => event.stopPropagation()} onKeyDown={escape}>
      <ScheduleCalendar date={date} today={localDate(new Date())} onChange={next => onChange(next + 'T' + time)} />
      <section className="im-schedule-time-wheel-panel" aria-label="调整小时和分钟">
        <div className="im-schedule-wheel-pair">
          <ScheduleTimeWheel id={popupId + '-hour'} label="小时" unit="时" value={hour} max={23}
            onChange={next => onChange(date + 'T' + next + ':' + minute)} />
          <span className="im-schedule-wheel-colon" aria-hidden="true">:</span>
          <ScheduleTimeWheel id={popupId + '-minute'} label="分钟" unit="分" value={minute} max={59}
            onChange={next => onChange(date + 'T' + hour + ':' + next)} />
        </div>
      </section>
    </div>, portalRef?.current || document.body)}
  </>;
}
