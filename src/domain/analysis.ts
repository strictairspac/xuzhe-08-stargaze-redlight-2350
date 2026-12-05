import type { Item, Parameters, Result } from '../core/types'

export type TimelineLight = { start: number; end: number; dose: number }
export type TimelineObservation = { id: string; name: string; time: number }
export type TargetLoad = TimelineObservation & { load: number; safe: number; onTime: boolean }
export type TimelineSimulation = {
  decay: number
  limit: number
  points: number[]
  at: Map<number, number>
  targets: TargetLoad[]
  maxBurden: number
}

function accumulate(burden: number, input: number, duration: number, decay: number) {
  const remaining = Math.exp(-decay * duration)
  return burden * remaining + input * (1 - remaining) / decay
}

function earliestReady(minute: number, burden: number, segments: Segment[], limit: number, decay: number) {
  if (burden <= limit) return minute
  let at = minute
  let load = burden
  for (const piece of segments.filter(segment => segment.start >= minute)) {
    const equilibrium = piece.input / decay
    const after = accumulate(load, piece.input, piece.end - piece.start, decay)
    if (after <= limit && equilibrium < limit) {
      return piece.start + Math.log((load - equilibrium) / (limit - equilibrium)) / decay
    }
    at = piece.end
    load = after
  }
  return at + Math.log(load / limit) / decay
}

type Segment = { start: number; end: number; input: number; burden: number }

export function simulateTimeline(lights: TimelineLight[], observations: TimelineObservation[], parameters: Parameters): TimelineSimulation {
  const decay = Math.LN2 / Math.max(1, Number(parameters.halfLife) || 1)
  const limit = Math.max(0.1, Number(parameters.limit) || 0.1)
  const points = [...new Set([0, ...lights.flatMap(light => [light.start, light.end]), ...observations.map(task => task.time)])]
    .filter(time => Number.isFinite(time))
    .sort((a, b) => a - b)
  const segments: Segment[] = []
  const at = new Map<number, number>([[0, 0]])
  let burden = 0
  for (let index = 0; index < points.length - 1; index++) {
    const start = points[index]
    const end = points[index + 1]
    const input = lights.reduce((total, light) => total + (light.start <= start && start < light.end ? light.dose : 0), 0)
    segments.push({ start, end, input, burden })
    burden = accumulate(burden, input, end - start, decay)
    at.set(end, burden)
  }
  const targets: TargetLoad[] = observations.map(task => {
    const load = at.get(task.time) ?? 0
    return {
      ...task,
      load,
      safe: Math.ceil(earliestReady(task.time, load, segments, limit, decay)),
      onTime: load <= limit,
    }
  })
  return { decay, limit, points, at, targets, maxBurden: Math.max(0, ...at.values()) }
}

export function evaluate(items: Item[], parameters: Parameters): Result {
  const weight = Math.min(1, Math.max(0, Number(parameters.redWeight) || 0))
  const limit = Math.max(0.1, Number(parameters.limit) || 0.1)
  const tasks = items.map(item => ({ item, time: Math.max(0, Number(item.values.minute) || 0) }))
  const lights: TimelineLight[] = tasks.filter(({ item }) => item.values.type === '红灯' || item.values.type === '白灯').map(({ item, time }) => ({
    start: time,
    end: time + Math.max(0, Number(item.values.duration) || 0),
    dose: Math.max(0, Number(item.values.lux) || 0) * (item.values.type === '红灯' ? weight : 1),
  }))
  const observations: TimelineObservation[] = tasks.filter(({ item }) => item.values.type === '观测').sort((a, b) => a.time - b.time)
    .map(({ item, time }) => ({ id: item.id, name: item.name, time }))
  const simulation = simulateTimeline(lights, observations, parameters)
  let delayed = 0
  const findings: Result['findings'] = simulation.targets.map(target => {
    const { item } = tasks.find(task => task.item.id === target.id)!
    const time = target.time
    if (!target.onTime) delayed += 1
    return {
      id: target.id, title: item.name,
      detail: target.onTime
        ? `计划第 ${time} 分钟开始，余量 ${(limit - target.load).toFixed(2)} 分。`
        : `第 ${time} 分钟分值超线，本时序估计可移至第 ${target.safe} 分钟。`,
      value: `${target.load.toFixed(2)} 分`, tone: target.onTime ? 'good' : 'warn',
    }
  })
  return {
    headline: !observations.length ? '待加入观测目标' : delayed ? `${delayed} 个目标需后移` : '观测时点均有恢复余量',
    summary: `以星社内部排练的 ${limit.toFixed(1)} 分为阈值，照明重叠时按折算照度合计。`,
    metrics: [
      { label: '按原时刻开始', value: `${observations.length - delayed} / ${observations.length}`, detail: '开场分值在场景阈值内' },
      { label: '最高负担', value: simulation.maxBurden.toFixed(2), detail: '时序各断点的模拟分值' },
      { label: '灯光动作', value: `${lights.length} 段`, detail: '红白光均纳入计算' },
    ],
    findings,
    plot: { title: '排练时间轴上的累计照明负担', unit: '分', variant: 'line', marks: simulation.points.map(time => ({ label: `+${time}m`, value: Number((simulation.at.get(time) ?? 0).toFixed(2)), limit })) },
  }
}
