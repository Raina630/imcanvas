import { useEffect, useRef, useState } from 'react';
import { createProductionExecution } from './im-canvas-production-execution.jsx';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
import { normalizeProductionEdits, isCurrentDailyMixcutScript } from './im-canvas-production-workflow.js';

// Rechecking/regenerating an earlier script must not revoke the saved approvals
// or invalidate its assets before the user accepts the reset.
export function useDailyScriptDraft({ nodes, scheduleId, scope, readOnly, preferredScriptId }) {
  const latest = useRef(null), value = useRef(null), executor = useRef(null);
  const touched = useRef(new Set());
  const [draft, setDraft] = useState(null);
  latest.current = { nodes, scheduleId, scope, readOnly, preferredScriptId };
  const eligible = (currentNodes, node) => isCurrentDailyMixcutScript(currentNodes, node,
    { [scheduleId]: { scriptId: latest.current.preferredScriptId } });
  const clear = () => { executor.current?.dispose(); executor.current = null; value.current = null; touched.current.clear(); setDraft(null); };
  useEffect(() => { clear(); return () => executor.current?.dispose(); }, [scope]);
  const rebase = () => {
    if (value.current?.scope !== scope) return;
    const local = new Map(value.current.nodes.map(node => [node.id, node]));
    value.current = { ...value.current, nodes: latest.current.nodes.map(node => touched.current.has(node.id) ? local.get(node.id) || node : node) };
  };
  useEffect(() => {
    if (value.current?.scope !== scope) return;
    rebase(); setDraft(value.current);
  }, [nodes]);
  const ensure = () => {
    if (value.current?.scope !== scope) value.current = { nodes: latest.current.nodes, scope };
    else rebase();
    if (!executor.current) {
      const update = transform => {
        if (latest.current.scope !== scope || latest.current.readOnly) return;
        rebase();
        value.current = { ...value.current, nodes: normalizeProductionEdits(value.current.nodes, transform(value.current.nodes)) };
        setDraft(value.current);
      };
      executor.current = createProductionExecution({ getNodes: () => value.current.nodes, onEdit: update, onSettle: update,
        isEligible: eligible,
        isCurrent: () => latest.current.scope === scope && !latest.current.readOnly, adapters: createProductionAdapters() });
    }
    return executor.current;
  };
  return {
    nodes: draft?.scope === scope ? draft.nodes : null, clear,
    getNodes: () => value.current?.scope === scope ? value.current.nodes : latest.current.nodes,
    edit: (id, content) => {
      if (readOnly || !eligible(value.current?.nodes || latest.current.nodes, (value.current?.nodes || latest.current.nodes).find(node => node.id === id))) return;
      ensure();
      touched.current.add(id);
      const before = value.current.nodes;
      value.current = { ...value.current, nodes: normalizeProductionEdits(before, before.map(node => node.id === id && !node.locked ? { ...node, content } : node)) };
      setDraft(value.current);
    },
    generate: id => { touched.current.add(id); return ensure().generate(id); },
    check: id => { touched.current.add(id); return ensure().check(id); },
    optimize: (id, issues) => { touched.current.add(id); return ensure().optimize(id, issues); },
  };
}
