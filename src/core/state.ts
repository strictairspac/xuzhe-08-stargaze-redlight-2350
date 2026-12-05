import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { draftToEntry, seedClockEntries, validateClockDraft, type ClockDraftInput } from '../domain/clock'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { ClockEntry, Item, Parameters, Role, State } from './types'

function initialState(): State {
  return { items: structuredClone(seedRecords), clock: { entries: seedClockEntries() }, runs: [], handoffs: [], role: 'operator' }
}

export function createWorkspace() {
  const loaded = readState()
  const needsClockMigration = !!loaded && (!loaded.clock || !Array.isArray(loaded.clock.entries))
  let current: State = loaded
    ? { ...loaded, clock: loaded.clock && Array.isArray(loaded.clock.entries) ? loaded.clock : { entries: seedClockEntries() } }
    : initialState()
  // 旧版存储缺少双钟灯单时，启动即把补齐后的规范状态写回，保证关页恢复读到完整灯单。
  if (needsClockMigration) writeState(current)
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    addClockEntry(draft: ClockDraftInput) {
      if (current.role !== 'operator') return '当前身份仅可登记灯单。'
      const error = validateClockDraft(draft)
      if (error) return error
      const entry: ClockEntry = { ...draftToEntry(draft), id: crypto.randomUUID() }
      return commit({ ...current, clock: { entries: [...current.clock.entries, entry] } })
    },
    removeClockEntry(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看灯单。'
      return commit({ ...current, clock: { entries: current.clock.entries.filter(entry => entry.id !== id) } })
    },
    resetClockSheet() {
      if (current.role !== 'operator') return '当前身份仅可操作灯单。'
      return commit({ ...current, clock: { entries: seedClockEntries() } })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
