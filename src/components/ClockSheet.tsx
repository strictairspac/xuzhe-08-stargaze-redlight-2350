import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { scenarios } from '../domain/controls'
import {
  clockKindLabels,
  clockKindOptions,
  emptyClockDraft,
  formatOffset,
  hostTimeLabel,
  reconcileClock,
  type ClockDraftInput,
} from '../domain/clock'
import type { ClockEntry, ClockKind } from '../core/types'
import { meta } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'

const DRAFT_KEY = meta.slug + ':clock-draft:v1'

function readDraft(): ClockDraftInput {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (raw) return { ...emptyClockDraft(), ...(JSON.parse(raw) as Partial<ClockDraftInput>) }
  } catch {
    /* 草稿不可读时回到空白表单 */
  }
  return emptyClockDraft()
}

function ClockEntryForm({ editable }: { editable: boolean }) {
  const [draft, setDraft] = useState<ClockDraftInput>(readDraft)
  const [error, setError] = useState('')
  const kind = draft.kind

  useEffect(() => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)) } catch { /* 存储不可用时仅保留本次表单 */ }
  }, [draft])

  function update(patch: Partial<ClockDraftInput>) {
    setDraft(previous => ({ ...previous, ...patch }))
    setError('')
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const message = workspace.addClockEntry(draft)
    if (message) { setError(message); return }
    setDraft(emptyClockDraft())
    setError('')
  }

  return <form className="clock-form" noValidate onSubmit={submit} data-testid="clock-form">
    <h3>登记灯单条目 <small>按整分钟</small></h3>
    <div className="clock-form-grid">
      <label className="field">
        <span>条目类型</span>
        <select data-testid="clock-kind" aria-label="条目类型" value={kind} disabled={!editable}
          onChange={event => update({ kind: event.target.value as ClockKind })}>
          {clockKindOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <label className="field">
        <span>值班钟分钟{kind === 'reset' && <small>归零固定 0</small>}</span>
        <input data-testid="clock-minute" aria-label="值班钟分钟" type="number" min={0} max={360} step={1}
          inputMode="numeric" value={kind === 'reset' ? 0 : draft.minute} disabled={!editable || kind === 'reset'}
          placeholder="如 23" onChange={event => update({ minute: event.target.value })} />
      </label>
      {kind === 'sync' && <label className="field">
        <span>主持钟分钟 <small>两钟对时读数</small></span>
        <input data-testid="clock-host-minute" aria-label="主持钟分钟" type="number" min={0} max={360} step={1}
          inputMode="numeric" value={draft.hostMinute} disabled={!editable} placeholder="如 23"
          onChange={event => update({ hostMinute: event.target.value })} />
      </label>}
      {(kind === 'on' || kind === 'off') && <label className="field">
        <span>灯名 <small>配对用，可空</small></span>
        <input data-testid="clock-lamp" aria-label="灯名" value={draft.lamp} disabled={!editable}
          placeholder="如 排障灯" onChange={event => update({ lamp: event.target.value })} />
      </label>}
      {kind === 'on' && <>
        <label className="field">
          <span>灯源颜色</span>
          <select data-testid="clock-color" aria-label="灯源颜色" value={draft.color} disabled={!editable}
            onChange={event => update({ color: event.target.value as ClockDraftInput['color'] })}>
            <option value="red">红灯（按模板系数折算）</option>
            <option value="white">白灯（照度不折算）</option>
          </select>
        </label>
        <label className="field">
          <span>估计照度 <small>lx</small></span>
          <input data-testid="clock-lux" aria-label="估计照度" type="number" min={0} max={100} step={0.1}
            value={draft.lux} disabled={!editable} onChange={event => update({ lux: event.target.value })} />
        </label>
      </>}
      {kind === 'observe' && <label className="field form-wide">
        <span>观测目标 <small>开看名称</small></span>
        <input data-testid="clock-target" aria-label="观测目标" value={draft.target} disabled={!editable}
          placeholder="如 M13 球状星团" onChange={event => update({ target: event.target.value })} />
      </label>}
      <label className="field form-wide">
        <span>备注</span>
        <input data-testid="clock-note" aria-label="备注" value={draft.note} disabled={!editable}
          placeholder="可选" onChange={event => update({ note: event.target.value })} />
      </label>
    </div>
    {error && <p className="feedback" role="alert" data-testid="clock-form-error">{error}</p>}
    <div className="actions action-row">
      <Button primary type="submit" disabled={!editable} data-testid="clock-submit">添加到灯单</Button>
      {!editable && <small>当前身份仅可查看灯单，切换到录入员后可补录。</small>}
    </div>
  </form>
}

function EventTable({ entries, reconciliation, editable }: { entries: ClockEntry[]; reconciliation: ReturnType<typeof reconcileClock>; editable: boolean }) {
  return <div className="table-scroll clock-table-scroll" data-testid="clock-event-table">
    <table aria-label="双钟灯单明细">
      <thead><tr>
        <th scope="col">#</th><th scope="col">登记</th><th scope="col">钟段</th>
        <th scope="col">值班钟（分）</th><th scope="col">主持钟（分）</th><th scope="col">灯源 / 目标</th><th scope="col">备注</th>
        {editable && <th scope="col">操作</th>}
      </tr></thead>
      <tbody>{entries.map((entry, index) => {
        const segmentIndex = reconciliation.segments.findIndex(segment => segment.entries.some(item => item.id === entry.id))
        const subject = entry.kind === 'observe'
          ? (entry.target || '观测目标')
          : entry.kind === 'sync' ? '两钟读数' : entry.lamp || '未命名灯'
        return <tr key={entry.id} data-testid={'clock-row-' + entry.id} data-kind={entry.kind}>
          <td>{index + 1}</td>
          <td><span className={'kind-tag kind-' + entry.kind}>{clockKindLabels[entry.kind]}</span></td>
          <td>第 {segmentIndex + 1} 段</td>
          <td className="mono">{entry.minute}</td>
          <td className="mono" data-testid={'clock-host-' + entry.id}>{hostTimeLabel(entry, reconciliation)}</td>
          <td>{subject}{entry.kind === 'on' && entry.color && <small className="clock-color-note"> · {entry.color === 'red' ? '红' : '白'}{typeof entry.lux === 'number' ? ` ${entry.lux}lx` : ''}</small>}</td>
          <td>{entry.note || '—'}</td>
          {editable && <td><Button className="small-button" aria-label={'删除第 ' + (index + 1) + ' 条灯单'}
            data-testid={'clock-delete-' + entry.id}
            onClick={() => workspace.removeClockEntry(entry.id)}>删除</Button></td>}
        </tr>
      })}</tbody>
    </table>
  </div>
}

export default function ClockSheet() {
  const { clock, role } = useWorkspace()
  const editable = role === 'operator'
  const [scenarioIndex, setScenarioIndex] = useState(1)
  const [confirmReset, setConfirmReset] = useState(false)
  const parameters = scenarios[scenarioIndex].values
  const reconciliation = useMemo(() => reconcileClock(clock.entries, parameters), [clock.entries, parameters])
  const pendingCount = reconciliation.targets.filter(target => target.pending).length
  const pendingSegmentCount = reconciliation.unknownSegments

  return <section className="panel clock-sheet" aria-labelledby="clock-sheet-title" data-testid="clock-sheet">
    <div className="clock-head">
      <div>
        <h2 id="clock-sheet-title">双钟灯单 · 归零与两钟对时</h2>
        <p>值班钟换电池会归零，主持钟照常走。页面按整分钟登记归零、开关灯与两钟对时；每次归零另算一段时差，同一段共用时差，跨归零的开关仍配成一段照明。对时未齐时按场次内可成立的时差组合推演，开看结论有分歧的才标「待核」；补齐对时后整体重算，结论一次性切换。灯单存入本浏览器，关页恢复后可接着补录。</p>
      </div>
      <div className="clock-head-tools">
        <label className="field clock-template"><span>恢复推演模板</span>
          <select aria-label="恢复推演模板" value={scenarioIndex} onChange={event => setScenarioIndex(Number(event.target.value))}>
            {scenarios.map((scenario, index) => <option key={scenario.name} value={index}>{scenario.name}（上限 {scenario.values.limit}）</option>)}
          </select>
        </label>
        {editable && <Button className={confirmReset ? 'danger-button' : ''} onClick={() => {
          if (confirmReset) { workspace.resetClockSheet(); setConfirmReset(false) } else setConfirmReset(true)
        }}>{confirmReset ? '确认恢复演示灯单？' : '恢复演示灯单'}</Button>}
      </div>
    </div>

    <div className={'clock-summary ' + (reconciliation.conflicts.length ? 'is-error' : reconciliation.allAligned ? 'is-good' : 'is-pending')}
      data-testid="clock-summary" data-state={reconciliation.conflicts.length ? 'conflict' : reconciliation.allAligned ? 'aligned' : 'incomplete'}>
      <StatusPill tone={reconciliation.conflicts.length ? 'warn' : reconciliation.allAligned ? 'good' : 'warn'}>
        {reconciliation.conflicts.length ? '对时数据冲突' : reconciliation.allAligned ? '两钟对时已齐' : '对时未齐 · 组合推演中'}
      </StatusPill>
      <p>
        {reconciliation.conflicts.length
          ? reconciliation.conflicts.join(' ')
          : reconciliation.allAligned
            ? `全部 ${reconciliation.segments.length} 个钟段时差唯一确定，${reconciliation.targets.length} 个开看结论已按主持钟时序重算。`
            : `${pendingSegmentCount} / ${reconciliation.segments.length} 个钟段尚无对时；在场次内推演 ${reconciliation.comboCount} 种可成立时差组合${reconciliation.capped ? '（已达推演上限）' : ''}，其中 ${pendingCount} 个目标的开看结论存在分歧，标记待核。`}
      </p>
      <dl className="clock-stats">
        <div><dt>钟段</dt><dd>{reconciliation.segments.length}</dd></div>
        <div><dt>已对时</dt><dd>{reconciliation.segments.length - pendingSegmentCount}</dd></div>
        <div><dt>时差组合</dt><dd>{reconciliation.comboCount}</dd></div>
        <div><dt>待核开看</dt><dd data-testid="clock-pending-count">{pendingCount}</dd></div>
      </dl>
    </div>

    <div className="clock-top-grid">
      <ClockEntryForm editable={editable} />
      <div className="clock-side">
        <h3>钟段时差 <small>时差 = 主持钟读数 − 值班钟读数；主持时刻 = 值班分钟 + 段时差</small></h3>
        <ul className="clock-segments" data-testid="clock-segments">
          {reconciliation.segments.map(segment => <li key={segment.index}
            className={'clock-segment ' + (segment.conflict ? 'has-conflict' : segment.fixed ? 'is-fixed' : 'is-unknown')}
            data-testid={'clock-segment-' + (segment.index + 1)}>
            <header><strong>第 {segment.index + 1} 段</strong>
              <StatusPill tone={segment.conflict ? 'warn' : segment.fixed ? 'good' : 'warn'}>
                {segment.conflict ? '对时冲突' : segment.fixed ? `已对时 · 时差 ${formatOffset(segment.offset ?? 0)} 分` : '未对时'}
              </StatusPill>
            </header>
            <p>值班读数 {Number.isFinite(segment.dutyMin) ? `${segment.dutyMin}–${segment.dutyMax}` : '—'} 分 · {segment.entries.length} 条登记{segment.reset ? ' · 始于归零' : ''}</p>
            {segment.syncs.length > 0 && <p className="clock-sync-line">对时：{segment.syncs.map(sync => `值班 ${sync.minute} ↔ 主持 ${typeof sync.hostMinute === 'number' ? sync.hostMinute : '?'}`).join('；')}</p>}
            {!segment.conflict && !segment.fixed && <p className="clock-range" data-testid={'clock-range-' + (segment.index + 1)}>
              {segment.candidateOffsets.length
                ? <>可成立时差 o ∈ [{formatOffset(segment.candidateOffsets[0])}, {formatOffset(segment.candidateOffsets[segment.candidateOffsets.length - 1])}]，共 {segment.candidateOffsets.length} 个整数取值</>
                : '当前登记顺序下没有可成立的时差组合，请检查分钟顺序。'}
            </p>}
          </li>)}
        </ul>
      </div>
    </div>

    <h3 className="clock-table-title">灯单明细 <small>按登记顺序；主持钟列为对时实测或时差换算区间</small></h3>
    <EventTable entries={clock.entries} reconciliation={reconciliation} editable={editable} />

    <div className="clock-bottom-grid">
      <section>
        <h3>照明配段 <small>开关按灯名/顺序配对，跨归零不拆段</small></h3>
        <ul className="clock-pairs" data-testid="clock-pairs">
          {reconciliation.spans.map(span => <li key={span.key} className={span.crossReset ? 'cross-reset' : ''} data-testid={'clock-pair-' + span.key}>
            <div className="pair-main"><strong>{span.lamp}</strong>
              <small>{span.color === 'red' ? '红灯' : '白灯'} · 估计 {span.lux} lx</small></div>
            <div className="pair-times">
              <span>值班 {span.on.minute}（第 {span.onSegment + 1} 段）{span.off ? ` → ${span.off.minute}（第 ${(span.offSegment ?? span.onSegment) + 1} 段）` : ' → 尚未关灯'}</span>
              <small>主持钟 {hostTimeLabel(span.on, reconciliation)} → {span.off ? hostTimeLabel(span.off, reconciliation) : '—'} 分</small>
            </div>
            {span.crossReset && <StatusPill tone="warn">跨归零配段</StatusPill>}
            {!span.off && <StatusPill tone="neutral">缺关灯</StatusPill>}
          </li>)}
        </ul>
      </section>
      <section className="clock-conclusions" data-testid="clock-conclusions">
        <h3>观测目标开看结论</h3>
        {reconciliation.conflicts.length > 0
          ? <div className="clock-conflict-box" role="alert">{reconciliation.conflicts.map(message => <p key={message}>{message}</p>)}</div>
          : !reconciliation.targets.length
            ? <p className="empty">灯单中还没有「观测开看」条目，可在上方表单登记。</p>
            : <ul className="findings clock-findings">
          {reconciliation.targets.map(target => <li key={target.id} data-testid={'clock-target-' + target.id}
            data-status={target.pending ? 'pending' : target.confirmedOnTime ? 'good' : 'warn'}>
            <div>
              <h3>{target.name} <small>值班第 {target.dutyMinute} 分 · 第 {target.segmentIndex + 1} 段</small></h3>
              <p>{target.detail}</p>
            </div>
            <StatusPill tone={target.pending ? 'warn' : target.confirmedOnTime ? 'good' : 'warn'}>
              {target.pending ? '待核' : target.confirmedOnTime ? '可按时开看' : '需后移'}
            </StatusPill>
          </li>)}
        </ul>}
        {!reconciliation.conflicts.length && <div className="actions action-row">
          <Link className="app-link" to="/workbench">在恢复推演中用完整参数复算 →</Link>
        </div>}
      </section>
    </div>
  </section>
}
