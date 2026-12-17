import React from 'react';

// The toolbar uses screen pixels to keep its controls readable at any zoom.
export function CanvasToolbar({ className, label, anchor, anchorGap = 10, children }) {
  return <div className={className} role="toolbar" aria-label={label}
    style={{ left:anchor.x, top:anchor.y - anchorGap, transform:'translate(-50%, -100%)' }} data-camera-ignore=""
    onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>{children}</div>;
}
