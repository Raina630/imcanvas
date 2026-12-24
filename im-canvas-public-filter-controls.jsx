import React, { useLayoutEffect, useRef } from 'react';

// Mount the home library's controller rather than maintaining a second set of controls.
export function PublicFilterControls({ category = 'reference', assets, facets, onFacets, onClose, id = 'canvas-public-filter-fields', className = '' }) {
  const host = useRef(null), controller = useRef(null);
  const latest = useRef(null);
  latest.current = { category, assets, onFacets };
  useLayoutEffect(() => {
    controller.current = window.IMLibrary.mountFilterControls(host.current, {
      facets: new Map(Object.entries(facets).filter(([, values]) => values.length)),
      getCategory: () => latest.current.category,
      getRecords: () => latest.current.assets.map(item => item.referenceFacets || {}),
      onChange: values => latest.current.onFacets(values),
    });
    controller.current.render();
    return () => { controller.current.destroy(); controller.current = null; };
  }, []);
  useLayoutEffect(() => { controller.current?.update(facets); }, [facets]);
  return <section ref={host} className={"im-public-filter-controls " + className} aria-label="公共素材筛选条件"
    id={id} onMouseDown={event => event.stopPropagation()} onKeyDown={event => {
      if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); onClose(); }
    }}>
    <div className="im-reference-filter-heading"><h3>筛选</h3>
      <div className="im-filter-header-actions"><button type="button" data-reset-filters disabled={!Object.values(facets).some(values => values.length)}>重置</button>
      <button type="button" aria-label="关闭筛选" onClick={onClose}><img src="assets/workspace/public-filter-panel-close.svg" alt="" /></button></div>
    </div>
    <div className="im-facet-body" />
  </section>;
}
