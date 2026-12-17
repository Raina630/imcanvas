import React, { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';

const ActionBarTarget = createContext(null);

// Keep page actions outside the scrolling content. The flex slot reserves their
// actual height, including wrapped text and the device's bottom safe area.
export function DailyActionLayout({ children }) {
  const [target, setTarget] = useState(null);
  return <ActionBarTarget.Provider value={target}>
    {children}
    <div className="dc-action-slot" ref={setTarget} />
  </ActionBarTarget.Provider>;
}

export function DailyActionBar({ className = '', children, ...props }) {
  const target = useContext(ActionBarTarget);
  const bar = <footer {...props} className={'dc-action-bar ' + className}>{children}</footer>;
  return target ? createPortal(bar, target) : bar;
}

export function DailyProgressBar({ label, count, total, children }) {
  return <DailyActionBar className="dc-progress-bar">
    <span className="dc-progress-count" aria-live="polite">{label} {count} / {total}</span>
    {children}
  </DailyActionBar>;
}
