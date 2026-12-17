import React, { useEffect, useRef, useState } from 'react';
import { Check, Circle, CircleAlert, LoaderCircle } from 'lucide-react';
import { getHumanCompletionCopy, getHumanResultDescription, humanElapsedLabel } from './im-canvas-human-result.js';

const statuses = {
  proposed: '待确认', ready: '可编辑', queued: '待执行', running: '执行中', done: '已完成',
  failed: '未完成', removed: '已移除', dismissed: '已取消',
};

function HumanResultMessage({ message, nodesById, onStreamComplete }) {
  const { plan, started, prepareAt } = message;
  const preparing = typeof prepareAt === 'number';
  const items = plan.steps.map(step => {
    const node = nodesById.get(step.id);
    return { step, node, status: node?.pendingGeneration ? 'running' : node?.agentTask?.status || (node ? 'ready' : 'removed') };
  });
  const existing = items.filter(item => item.node);
  const generating = preparing || items.some(({ status }) => status === 'running' || status === 'queued');
  let title = '已完成';
  if (!existing.length) title = '已移除';
  else if (existing.some(({ status }) => status === 'failed')) title = '预览未全部完成';
  else if (existing.length < items.length) title = '部分节点已移除';

  const elapsed = humanElapsedLabel(message.startedAt, Math.max(...existing.map(({ node }) => node.agentTask?.finishedAt || 0)));
  const description = !generating && existing.length > 0 ? getHumanResultDescription(plan) : '';
  const copy = generating ? null : getHumanCompletionCopy(existing);
  const completionParts = copy ? [copy.opening, title === '已完成'
    ? '可在画布节点里调整性别、年龄、服装、风格或背景。'
    : copy.nextStep].filter(Boolean) : [];
  const fullText = completionParts.join('');
  const characters = Array.from(fullText);
  const shouldStream = message.streamed === false && !generating && characters.length > 0;
  const [visibleLength, setVisibleLength] = useState(message.streamed === false ? 0 : characters.length);
  const onStreamCompleteRef = useRef(onStreamComplete);
  onStreamCompleteRef.current = onStreamComplete;

  useEffect(() => {
    if (!shouldStream) {
      setVisibleLength(characters.length);
      return undefined;
    }
    let visible = 0;
    setVisibleLength(0);
    const timer = setInterval(() => {
      visible = Math.min(characters.length, visible + 4);
      setVisibleLength(visible);
      if (visible >= characters.length) {
        clearInterval(timer);
        onStreamCompleteRef.current?.(message.id);
      }
    }, 32);
    return () => clearInterval(timer);
  }, [shouldStream, fullText, message.id]);

  const isStreaming = shouldStream && visibleLength < characters.length;
  const visibleText = characters.slice(0, visibleLength).join('');

  return <section className="im-human-result" aria-label="数字人生成结果">
    {generating ? <p className="im-human-status" role="status">
      <img className="im-human-spinner" src="assets/human-creation/thinking.svg" alt="" />{preparing ? '思考中' : '生成中'}
    </p> : <><details className="im-human-process">
      <summary className="im-human-status-complete" aria-label={title + '，生成过程'}>
        {title === '已完成' ? <img src="assets/human-creation/success.svg" alt="" /> : <CircleAlert size={16} aria-hidden="true" />}
        <span role="status" aria-atomic="true">{title === '已完成' && elapsed ? elapsed : title}</span>
        <img className="im-human-disclosure" src="assets/human-creation/disclosure.svg" alt="" />
      </summary>
      <div className="im-human-process-log">
        <p>已根据人物设定编写提示词，并在画布上展开对应节点。</p>
        {description && <p>{description}</p>}
        {items.filter(({ status }) => started || status === 'removed').map(({ step, node, status }) =>
          <p key={step.id}>{step.title} · {statuses[status]}{node?.agentTask?.error && '（' + node.agentTask.error + '）'}</p>)}
      </div>
    </details>
    <p className="im-human-stream" aria-label="数字人生成说明">{visibleText}
      {isStreaming && <span className="im-human-streaming-caret" aria-hidden="true">▍</span>}
    </p></>}
  </section>;
}

export function AgentPlanMessage({ message, nodesById, onConfirm, onCancel, onLocate, onStreamComplete }) {
  if (message.expanded) return <HumanResultMessage message={message} nodesById={nodesById} onStreamComplete={onStreamComplete} />;
  const { plan, started, dismissed } = message;
  const items = plan.steps.map(step => {
    const node = nodesById.get(step.id);
    const status = dismissed ? 'dismissed' : !started ? 'proposed' : node?.agentTask?.status || 'removed';
    return { step, node, status };
  });
  const completed = items.filter(item => item.status === 'done').length;
  const active = items.some(item => item.status === 'running' || item.status === 'queued');
  let heading = '执行计划';
  if (dismissed) heading = '计划已取消';
  else if (started) heading = active ? '正在执行' : completed === items.length ? '执行完成' : '执行已结束';

  return <section className="im-agent-plan" aria-label="任务计划">
    <header><strong aria-live="polite">{heading}</strong>
      <span>本地预览 · {started ? completed + ' / ' + items.length : items.length + ' 项任务'}</span></header>
    <ol>{items.map(({ step, node, status }) => {
      const Glyph = status === 'done' ? Check : status === 'running' ? LoaderCircle : status === 'failed' ? CircleAlert : Circle;
      const model = plan.models[step.kind];
      return <li key={step.id} data-status={status}>
        <Glyph size={15} aria-hidden="true" />
        <div><strong>{step.title}</strong>
          {model && <small>{model}</small>}
          {status === 'failed' && <small>{node.agentTask.error}</small>}
        </div>
        <span>{statuses[status]}</span>
        {step.prompt && <p className="im-agent-node-prompt">{step.prompt}</p>}
      </li>;
    })}</ol>
    {!started && !dismissed && <footer>
      <button type="button" className="im-agent-confirm" onClick={onConfirm}>确认执行</button>
      <button type="button" onClick={onCancel}>取消</button>
    </footer>}
    {started && items.some(item => item.node) && <footer><button type="button" onClick={onLocate}>在画布中查看</button></footer>}
  </section>;
}
