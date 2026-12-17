import React from 'react';
import {createRoot} from 'react-dom/client';
import {CanvasProjectEditDialog} from './im-canvas-project-edit-dialog.jsx';

window.IMCanvasProjectEditDialog = {
  open({project, onSave}) {
    const mount = document.createElement('div');
    document.body.append(mount);
    const root = createRoot(mount);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      root.unmount();
      mount.remove();
    };
    root.render(<CanvasProjectEditDialog project={project} onSave={onSave} onClose={close}
      onClear={async () => {}} onDelete={async () => {}} allowDelete={false} showMoreActions={false} />);
  }
};
