export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

// 双钟灯单：值班钟读数按整分钟记录，换电池归零；主持钟连续走时。
export type ClockKind = 'reset' | 'on' | 'off' | 'sync' | 'observe'
export type LampColor = 'red' | 'white'
export type ClockEntry = {
  id: string
  kind: ClockKind
  /** 值班钟整分钟读数 */
  minute: number
  /** 两钟对时时的主持钟整分钟读数 */
  hostMinute?: number
  /** 灯名，用于跨归零的开关配对 */
  lamp?: string
  color?: LampColor
  lux?: number
  /** 开看目标名称 */
  target?: string
  note?: string
}
export type ClockSheet = { entries: ClockEntry[] }
export type State = { items: Item[]; clock: ClockSheet; runs: Snapshot[]; handoffs: Handoff[]; role: Role }
