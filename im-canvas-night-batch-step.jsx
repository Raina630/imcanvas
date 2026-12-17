import React, { useLayoutEffect, useRef } from 'react';

export function NightBatchStep({ children, notices, contentClass, label, actions, resetKey }) {
  const scroll = useRef(null);
  useLayoutEffect(() => { scroll.current.scrollTop = 0; }, [resetKey]);

  return <>
    <div className={contentClass === 'nbr-review' ? 'nb-scroll nb-review-area' : 'nb-scroll'} ref={scroll}>
      {notices}
      <section className={contentClass} aria-label={label}>{children}</section>
    </div>
    <footer className="nb-actions" aria-label="步骤操作">{actions}</footer>
  </>;
}
