import { simulateTimeline } from './analysis'
import { scenarios } from './controls'
import type { ClockEntry, ClockKind, LampColor, Parameters } from '../core/types'

/** 场次时间窗：主持钟自 20:00（第 0 分钟）起最多记录到第 360 分钟，与记录表分钟上限一致。 */
export const CLOCK_HORIZON = 360
/** 可成立时差组合的推演上限，防止异常大表造成卡顿；常规灯单远小于此。 */
export const MAX_COMBOS = 60000

export const clockKindLabels: Record<ClockKind, string> = {
  reset: '归零',
  on: '开灯',
  off: '关灯',
  sync: '两钟对时',
  observe: '开看',
}

export const clockKindOptions: Array<{ value: ClockKind; label: string }> = [
  { value: 'reset', label: '归零（值班钟换电池）' },
  { value: 'on', label: '开灯' },
  { value: 'off', label: '关灯' },
  { value: 'sync', label: '两钟对时' },
  { value: 'observe', label: '观测开看' },
]

/**
 * 演示灯单：20:00 为主持钟第 0 分钟。
 * 第 1 段（换电池前）已有一次对时（值班 23 ↔ 主持 23，时差 0）；
 * 第 2 段在第 34 分钟之后换电池归零，段内尚缺对时，
 * 其中 M13、M57 的开看结论会随可成立时差组合产生分歧，进入待核。
 * 一盏暗红记录灯的开/关分别落在归零两侧，用于验证跨归零配成一段照明。
 */
export function seedClockEntries(): ClockEntry[] {
  return [
    { id: 'C01', kind: 'on', minute: 0, lamp: '签到灯', color: 'white', lux: 2.8, note: '前台对号后开灯。' },
    { id: 'C02', kind: 'off', minute: 4, lamp: '签到灯' },
    { id: 'C03', kind: 'on', minute: 7, lamp: '调焦灯', color: 'red', lux: 0.8, note: '红灯朝地，光斑避开目镜。' },
    { id: 'C04', kind: 'off', minute: 15, lamp: '调焦灯' },
    { id: 'C05', kind: 'observe', minute: 16, target: '双星定位', note: '先做寻星镜点位口令。' },
    { id: 'C06', kind: 'sync', minute: 23, hostMinute: 23, note: '核对第 23 分钟白光排障录入值。' },
    { id: 'C07', kind: 'on', minute: 23, lamp: '排障灯', color: 'white', lux: 4.5, note: '只在接线台开白灯。' },
    { id: 'C08', kind: 'on', minute: 24, lamp: '星图灯', color: 'red', lux: 0.5, note: '会与排障重叠两分钟。' },
    { id: 'C09', kind: 'off', minute: 26, lamp: '排障灯' },
    { id: 'C10', kind: 'on', minute: 30, lamp: '交接红灯', color: 'red', lux: 0.1, note: '换值班钟电池时保留一盏暗红灯，开关跨过归零。' },
    { id: 'C11', kind: 'off', minute: 34, lamp: '星图灯' },
    { id: 'C12', kind: 'reset', minute: 0, note: '值班钟换电池，读数归零；主持钟照常走。' },
    { id: 'C13', kind: 'observe', minute: 2, target: 'M13 球状星团', note: '归零后按新值班钟读数登记。' },
    { id: 'C14', kind: 'off', minute: 4, lamp: '交接红灯', note: '跨归零的关灯仍与 C10 配成一段照明。' },
    { id: 'C15', kind: 'observe', minute: 19, target: 'M57 环状星云', note: '暗场任务开始前回看排障记录。' },
  ]
}

export type ClockDraftInput = {
  kind: ClockKind
  minute: string
  hostMinute: string
  lamp: string
  color: LampColor
  lux: string
  target: string
  note: string
}

export function emptyClockDraft(): ClockDraftInput {
  return { kind: 'on', minute: '', hostMinute: '', lamp: '', color: 'red', lux: '0.8', target: '', note: '' }
}

function integerInRange(raw: string, min: number, max: number): number | null {
  if (raw.trim() === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < min || value > max) return null
  return value
}

/** 录入校验：所有时刻按整分钟；对时必须同时给两钟读数。 */
export function validateClockDraft(draft: ClockDraftInput): string {
  const minute = draft.kind === 'reset' ? 0 : integerInRange(draft.minute, 0, 360)
  if (minute === null) return '值班钟时刻需填写 0–360 的整数分钟（页面按整分钟记录）。'
  if (draft.kind === 'sync') {
    const host = integerInRange(draft.hostMinute, 0, 360)
    if (host === null) return '两钟对时需填写主持钟读数（0–360 的整数分钟）。'
  }
  if (draft.kind === 'observe' && !draft.target.trim()) return '请填写观测目标（开看名称）。'
  if (draft.kind === 'on') {
    const lux = Number(draft.lux)
    if (draft.lux.trim() === '' || !Number.isFinite(lux) || lux < 0 || lux > 100) return '估计照度需为 0–100 的数值。'
  }
  return ''
}

export function draftToEntry(draft: ClockDraftInput): Omit<ClockEntry, 'id'> {
  const kind = draft.kind
  const entry: Omit<ClockEntry, 'id'> = { kind, minute: kind === 'reset' ? 0 : Number(draft.minute) }
  if (draft.note.trim()) entry.note = draft.note.trim()
  if (kind === 'sync') entry.hostMinute = Number(draft.hostMinute)
  if (kind === 'on' || kind === 'off') {
    if (draft.lamp.trim()) entry.lamp = draft.lamp.trim()
  }
  if (kind === 'on') {
    entry.color = draft.color
    entry.lux = Number(draft.lux)
  }
  if (kind === 'observe') entry.target = draft.target.trim()
  return entry
}

export type ClockSegment = {
  index: number
  entries: ClockEntry[]
  reset?: ClockEntry
  dutyMin: number
  dutyMax: number
  syncs: ClockEntry[]
  /** 本段唯一时差 o = 主持钟分钟 − 值班钟分钟；对时缺失或互相矛盾时为 null。 */
  offset: number | null
  conflict: string
}

export function buildSegments(entries: ClockEntry[]): ClockSegment[] {
  const segments: ClockSegment[] = []
  let current: ClockSegment | null = null
  for (const entry of entries) {
    if (entry.kind === 'reset' || current === null) {
      current = { index: segments.length, entries: [], dutyMin: Infinity, dutyMax: -Infinity, syncs: [], offset: null, conflict: '' }
      segments.push(current)
      if (entry.kind === 'reset') current.reset = entry
    }
    current.entries.push(entry)
    current.dutyMin = Math.min(current.dutyMin, entry.minute)
    current.dutyMax = Math.max(current.dutyMax, entry.minute)
    if (entry.kind === 'sync') current.syncs.push(entry)
  }
  for (const segment of segments) {
    if (!segment.syncs.length) continue
    const offsets = segment.syncs.map(sync => (typeof sync.hostMinute === 'number' ? sync.hostMinute - sync.minute : Number.NaN))
    if (offsets.some(value => !Number.isFinite(value))) {
      segment.conflict = `第 ${segment.index + 1} 段有对时记录缺少主持钟读数。`
      continue
    }
    const first = offsets[0]
    if (offsets.every(value => value === first)) segment.offset = first
    else segment.conflict = `第 ${segment.index + 1} 段内多次对时的时差不一致（${offsets.join('、')} 分钟），请核对原始对时。`
  }
  return segments
}

export type LightSpan = {
  key: string
  lamp: string
  color: LampColor
  lux: number
  on: ClockEntry
  off?: ClockEntry
  onSegment: number
  offSegment?: number
  crossReset: boolean
}

/**
 * 开关配段：优先按灯名配对（同一盏灯的开/关），
 * 缺灯名时按登记顺序 FIFO 配对最早未关的灯；配对不按段切分，
 * 因此跨过归零的开与关仍落在同一段照明里。
 */
export function pairLights(entries: ClockEntry[], segments: ClockSegment[]): LightSpan[] {
  const segmentOf = new Map<string, number>()
  for (const segment of segments) for (const entry of segment.entries) segmentOf.set(entry.id, segment.index)
  const opens: LightSpan[] = []
  const spans: LightSpan[] = []
  for (const entry of entries) {
    if (entry.kind === 'on') {
      const span: LightSpan = {
        key: entry.id,
        lamp: entry.lamp?.trim() || '未命名灯',
        color: entry.color ?? 'red',
        lux: Math.max(0, Number(entry.lux) || 0),
        on: entry,
        onSegment: segmentOf.get(entry.id) ?? 0,
        crossReset: false,
      }
      opens.push(span)
      spans.push(span)
    } else if (entry.kind === 'off') {
      const lamp = entry.lamp?.trim()
      let matchIndex = -1
      if (lamp) {
        for (let i = opens.length - 1; i >= 0; i--) {
          if (opens[i].lamp === lamp) { matchIndex = i; break }
        }
      }
      if (matchIndex === -1 && opens.length) matchIndex = 0
      if (matchIndex !== -1) {
        const span = opens.splice(matchIndex, 1)[0]
        span.off = entry
        span.offSegment = segmentOf.get(entry.id) ?? span.onSegment
        span.crossReset = span.offSegment !== span.onSegment
      }
    }
  }
  return spans
}

export type TargetConclusion = {
  id: string
  name: string
  dutyMinute: number
  segmentIndex: number
  hostMin: number
  hostMax: number
  /** 每种可成立组合下“能否按计划时刻开看”的结论集合 */
  onTimeByCombo: boolean[]
  pending: boolean
  confirmedOnTime: boolean
  loadMin: number
  loadMax: number
  safeMin: number
  safeMax: number
  detail: string
}

export type SegmentView = ClockSegment & {
  candidateOffsets: number[]
  fixed: boolean
}

export type Reconciliation = {
  segments: SegmentView[]
  spans: LightSpan[]
  targets: TargetConclusion[]
  conflicts: string[]
  comboCount: number
  capped: boolean
  unknownSegments: number
  allAligned: boolean
  /** 每个段在全部可成立组合中实际取到的时差（用于页面展示范围） */
  feasibleOffsets: Record<number, number[]>
}

type ComboWalk = {
  offsets: number[]
  onTime: Map<string, boolean[]>
  loads: Map<string, number[]>
  safes: Map<string, number[]>
  hosts: Map<string, number[]>
  comboCount: number
  capped: boolean
  offsetValues: Map<number, Set<number>>
}

function pushMap(map: Map<string, number[]>, key: string, value: number) {
  const list = map.get(key) ?? []
  list.push(value)
  map.set(key, list)
}

/**
 * 按场次内可成立的时差组合推演：
 * - 已对时段时差唯一（多次对时一致）；
 * - 未对时段枚举整数时差 o = 主持读数 − 值班读数，
 *   约束为所有换算后的主持时刻落在 [0, CLOCK_HORIZON]，
 *   且相邻登记事件（含跨归零边界）按整分钟不减；
 * - 每个组合都跑一遍分段曝露/恢复演算，再汇总每个开看目标的结论分歧。
 */
export function reconcileClock(entries: ClockEntry[], parameters: Parameters): Reconciliation {
  const segments = buildSegments(entries)
  const spans = pairLights(entries, segments)
  const segmentConflicts = segments.map(segment => segment.conflict).filter(Boolean)
  const observeEntries = entries.filter(entry => entry.kind === 'observe')

  const feasibleOffsets: Record<number, number[]> = {}
  const segmentViews: SegmentView[] = segments.map(segment => ({ ...segment, candidateOffsets: segment.offset === null ? [] : [segment.offset], fixed: segment.offset !== null }))
  const emptyResult = (conflicts: string[]): Reconciliation => ({
    segments: segmentViews, spans, targets: [], conflicts,
    comboCount: 0, capped: false, unknownSegments: segments.filter(segment => segment.offset === null).length,
    allAligned: false, feasibleOffsets,
  })

  if (segmentConflicts.length) return emptyResult(segmentConflicts)
  if (!observeEntries.length) return emptyResult([])

  const segmentOfEntry = new Map<string, number>()
  segments.forEach(segment => segment.entries.forEach(entry => segmentOfEntry.set(entry.id, segment.index)))

  // 每段的基础整数域：换算后本段全部值班读数落在场次窗口内；已对时段只有唯一时差。
  const domains = segments.map(segment => {
    if (segment.offset !== null) return [segment.offset]
    const list: number[] = []
    for (let o = -segment.dutyMin; o <= CLOCK_HORIZON - segment.dutyMax; o++) list.push(o)
    return list
  })

  // 跨归零边界约束：归零条目前一条登记事件的换算时刻不晚于归零时刻。
  const boundaryConstraints: Array<{ leftSegment: number; leftDuty: number; rightSegment: number; rightDuty: number }> = []
  entries.forEach((entry, index) => {
    if (entry.kind !== 'reset' || index === 0) return
    const previous = entries[index - 1]
    boundaryConstraints.push({
      leftSegment: segmentOfEntry.get(previous.id) ?? 0,
      leftDuty: previous.minute,
      rightSegment: segmentOfEntry.get(entry.id) ?? 0,
      rightDuty: entry.minute,
    })
  })

  // 已确定的时差若超出窗口或与相邻段矛盾，给出可核对的冲突说明，而不是静默推演。
  const conflicts = [...segmentConflicts]
  for (const segment of segments) {
    if (segment.offset === null) continue
    for (const entry of segment.entries) {
      const host = entry.minute + segment.offset
      if (host < 0 || host > CLOCK_HORIZON) {
        conflicts.push(`第 ${segment.index + 1} 段对时时差 ${formatOffset(segment.offset)} 使值班第 ${entry.minute} 分换算为主持第 ${host} 分，超出 0–${CLOCK_HORIZON} 分钟场次窗口。`)
      }
    }
  }
  for (const constraint of boundaryConstraints) {
    const leftOffset = segments[constraint.leftSegment].offset
    const rightOffset = segments[constraint.rightSegment].offset
    if (leftOffset !== null && rightOffset !== null && constraint.leftDuty + leftOffset > constraint.rightDuty + rightOffset) {
      conflicts.push(`登记顺序矛盾：归零前一条记录（第 ${constraint.leftSegment + 1} 段值班 ${constraint.leftDuty} 分）晚于归零时刻（第 ${constraint.rightSegment + 1} 段时差 ${formatOffset(rightOffset)}），请核对归零与对时录入。`)
    }
  }
  if (conflicts.length) return emptyResult(conflicts)

  const walk: ComboWalk = {
    offsets: [],
    onTime: new Map(),
    loads: new Map(),
    safes: new Map(),
    hosts: new Map(),
    comboCount: 0,
    capped: false,
    offsetValues: new Map(),
  }

  const hostTime = (entry: ClockEntry, offsets: number[]) => entry.minute + (offsets[segmentOfEntry.get(entry.id) ?? 0] ?? 0)

  function evaluateCombo(offsets: number[]) {
    const lights = spans.map(span => {
      const start = hostTime(span.on, offsets)
      const rawEnd = span.off ? hostTime(span.off, offsets) : Math.max(...entries.map(entry => hostTime(entry, offsets)))
      const end = Math.max(start, rawEnd)
      const weight = Math.min(1, Math.max(0, Number(parameters.redWeight) || 0))
      return { start, end, dose: span.lux * (span.color === 'red' ? weight : 1) }
    })
    const observations = observeEntries.map(entry => ({
      id: entry.id,
      name: entry.target?.trim() || `开看 @值班${entry.minute}分`,
      time: hostTime(entry, offsets),
    }))
    const simulation = simulateTimeline(lights, observations, parameters)
    for (const target of simulation.targets) {
      const source = observeEntries.find(entry => entry.id === target.id)!
      const host = hostTime(source, offsets)
      pushMap(walk.hosts, target.id, host)
      pushMap(walk.loads, target.id, Number(target.load.toFixed(4)))
      pushMap(walk.safes, target.id, target.safe)
      const list = walk.onTime.get(target.id) ?? []
      list.push(target.onTime)
      walk.onTime.set(target.id, list)
    }
    segments.forEach((segment, index) => {
      const set = walk.offsetValues.get(index) ?? new Set<number>()
      set.add(offsets[index])
      walk.offsetValues.set(index, set)
    })
    walk.comboCount += 1
  }

  function dfs(segmentIndex: number, offsets: number[]) {
    if (walk.capped) return
    if (segmentIndex === segments.length) {
      evaluateCombo(offsets)
      if (walk.comboCount >= MAX_COMBOS) walk.capped = true
      return
    }
    for (const candidate of domains[segmentIndex]) {
      offsets[segmentIndex] = candidate
      let ok = true
      for (const constraint of boundaryConstraints) {
        if (constraint.rightSegment !== segmentIndex) continue
        if (constraint.leftDuty + offsets[constraint.leftSegment] > constraint.rightDuty + candidate) { ok = false; break }
      }
      if (!ok) continue
      dfs(segmentIndex + 1, offsets)
      if (walk.capped) return
    }
  }
  dfs(0, [])

  for (const segment of segments) {
    const values = [...(walk.offsetValues.get(segment.index) ?? [])].sort((a, b) => a - b)
    feasibleOffsets[segment.index] = values
    const view = segmentViews[segment.index]
    view.candidateOffsets = values
  }

  if (walk.comboCount === 0) {
    return emptyResult(['现有整分钟登记顺序与各段时差约束互相矛盾，没有可成立的时差组合，请检查分钟顺序或补齐、修正对时。'])
  }

  const limit = Math.max(0.1, Number(parameters.limit) || 0.1)
  const targets: TargetConclusion[] = observeEntries.map(entry => {
    const id = entry.id
    const onTimeList = walk.onTime.get(id) ?? []
    const loads = walk.loads.get(id) ?? [0]
    const safes = walk.safes.get(id) ?? [0]
    const hosts = walk.hosts.get(id) ?? [entry.minute]
    const hasOk = onTimeList.some(Boolean)
    const hasOver = onTimeList.some(value => !value)
    const pending = hasOk && hasOver
    const segmentIndex = segmentOfEntry.get(id) ?? 0
    const hostMin = Math.min(...hosts)
    const hostMax = Math.max(...hosts)
    const loadMin = Math.min(...loads)
    const loadMax = Math.max(...loads)
    const safeMin = Math.min(...safes)
    const safeMax = Math.max(...safes)
    const name = entry.target?.trim() || `开看 @值班${entry.minute}分`
    let detail: string
    if (pending) {
      detail = `第 ${segmentIndex + 1} 段值班钟 ${entry.minute} 分开看；对时未齐，${walk.comboCount} 种可成立时差下主持钟时刻为第 ${hostMin}–${hostMax} 分钟：${onTimeList.filter(Boolean).length} 种可按时、${onTimeList.filter(v => !v).length} 种超线，开看结论有分歧，标记待核。补齐本段对时后将按唯一时序重算。`
    } else if (hasOk) {
      detail = walk.comboCount > 1
        ? `全部 ${walk.comboCount} 种可成立时差下均可按时开看（主持钟第 ${hostMin}–${hostMax} 分钟，负担最高 ${loadMax.toFixed(2)} ≤ 阈值 ${limit.toFixed(1)}），结论一致。`
        : `两钟对时已齐：主持钟第 ${hostMin} 分钟开看，负担 ${loadMax.toFixed(2)} 分，余量 ${(limit - loadMax).toFixed(2)} 分。`
    } else {
      detail = walk.comboCount > 1
        ? `全部 ${walk.comboCount} 种可成立时差下均超线（主持钟第 ${hostMin}–${hostMax} 分钟，负担 ${loadMin.toFixed(2)}–${loadMax.toFixed(2)} 分），最早复算时刻约第 ${safeMin}–${safeMax} 分钟。`
        : `两钟对时已齐：主持钟第 ${hostMin} 分钟开看，负担 ${loadMax.toFixed(2)} 分超过阈值 ${limit.toFixed(1)}，本时序估计可移至第 ${safeMax} 分钟。`
    }
    return {
      id, name, dutyMinute: entry.minute, segmentIndex,
      hostMin, hostMax, onTimeByCombo: onTimeList, pending,
      confirmedOnTime: !pending && hasOk, loadMin, loadMax, safeMin, safeMax, detail,
    }
  })

  const unknownSegments = segments.filter(segment => segment.offset === null).length
  return {
    segments: segmentViews, spans, targets, conflicts,
    comboCount: walk.comboCount, capped: walk.capped,
    unknownSegments,
    allAligned: unknownSegments === 0 && !conflicts.length && walk.comboCount === 1,
    feasibleOffsets,
  }
}

/** 灯单使用的默认推演参数：低照度小队模板（与演练第 3 步一致）。 */
export function defaultClockParameters(): Parameters {
  return { ...scenarios[1].values }
}

export function formatOffset(offset: number) {
  return offset > 0 ? `+${offset}` : String(offset)
}

export function hostTimeLabel(entry: ClockEntry, reconciliation: Reconciliation) {
  const segment = reconciliation.segments.find(view => view.entries.some(e => e.id === entry.id))
  if (!segment) return '—'
  if (entry.kind === 'sync' && typeof entry.hostMinute === 'number') return String(entry.hostMinute)
  const values = reconciliation.feasibleOffsets[segment.index] ?? []
  if (segment.fixed && segment.offset !== null) return String(entry.minute + segment.offset)
  if (!values.length) return '不可推演'
  const mapped = values.map(o => entry.minute + o)
  const lo = Math.min(...mapped)
  const hi = Math.max(...mapped)
  return lo === hi ? String(lo) : `${lo}–${hi}`
}
