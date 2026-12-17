import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ScheduleCalendar } from './im-canvas-schedule-calendar.jsx';
import { businessDate } from './im-canvas-production-workflow.js';

export function dailyDateLabel(date, today = businessDate()) {
  const [year, month, day] = date.split('-');
  return (year === today.slice(0, 4) ? '' : year + '年') + Number(month) + '月' + Number(day) + '日';
}

export function DailyCreationDatePicker({ date, onChange, onOpen }) {
  const popupId = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const popup = useRef(null);
  const [open, setOpen] = useState(false);
  const today = businessDate();

  useLayoutEffect(() => {
    if (!open) return;
    const panel = popup.current;
    function reposition() {
      const rect = trigger.current.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      panel.style.width = Math.min(280, width - 16) + 'px';
      panel.style.maxHeight = Math.max(0, height - 16) + 'px';
      panel.style.left = Math.max(8, Math.min(rect.left, width - panel.offsetWidth - 8)) + 'px';
      panel.style.top = (rect.bottom + 8 + panel.offsetHeight <= height - 8
        ? rect.bottom + 8 : Math.max(8, rect.top - panel.offsetHeight - 8)) + 'px';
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
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  function select(next) {
    close();
    if (next !== date) onChange(next);
  }

  return <div ref={root} className="dc-date-picker" data-camera-ignore="" onKeyDown={event => {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }}>
    <button ref={trigger} type="button" className="dc-date-trigger"
      aria-label={'选择创作日期，' + date} aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open ? popupId : undefined} onClick={() => {
        if (!open) onOpen?.();
        setOpen(current => !current);
      }}>
      <time dateTime={date}>{dailyDateLabel(date, today)}</time>
      <span className="dc-date-chevron" aria-hidden="true">
        <img src="assets/project-assets/chevron.svg" alt="" />
      </span>
    </button>
    {open && <div ref={popup} id={popupId} className="im-schedule-calendar-layout dc-date-popup"
      role="dialog" aria-label="选择创作日期" onPointerDown={event => event.stopPropagation()}
      onWheel={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
      <ScheduleCalendar date={date} today={today} minDate={null} label="选择创作日期" quickNavigation onChange={select} />
      <div className="dc-date-footer"><button type="button" onClick={() => select(today)}>回到今天</button></div>
    </div>}
  </div>;
}
