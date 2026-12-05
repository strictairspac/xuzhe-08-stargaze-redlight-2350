import { useState } from 'react'
import { meta } from '../core/workspace'
import { groupNames, matchingRecords } from '../core/records'
import { emptyRecord } from '../core/validation'
import type { Item } from '../core/types'
import { fields } from '../domain/records'
import { Button } from '../library'
import { useWorkspace, workspace } from '../store'
import SectionHead from '../components/SectionHead'
import RecordTable from '../components/RecordTable'
import RecordEditor from '../components/RecordEditor'
import ClockSheet from '../components/ClockSheet'

export default function Records() {
  const { items, role } = useWorkspace()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [edited, setEdited] = useState<Item>()
  const editable = role === 'operator'
  const visible = matchingRecords(items, query, group)

  return <main>
    <SectionHead title={meta.modules[1]} hint="双钟灯单按整分钟登记归零、开关灯与对时；下方任务表保存灯光动作与观测目标的结构化记录。">
      {editable && <Button primary onClick={() => setEdited(emptyRecord(fields))}>新增任务记录</Button>}
    </SectionHead>
    <div className="records-stack">
      <ClockSheet />
      <section className="panel" aria-labelledby="task-table-title">
        <h2 id="task-table-title">任务记录表 <small>灯光动作 · 观测目标</small></h2>
        <div className="filters">
          <label className="field"><span>搜索记录</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="名称、分组、备注或字段值" /></label>
          <label className="field"><span>分组</span><select value={group} onChange={event => setGroup(event.target.value)}><option value="">全部分组</option>
            {groupNames(items).map(name => <option key={name}>{name}</option>)}</select></label>
          <small>{visible.length} / {items.length} 条</small>
        </div>
        <RecordTable items={visible} fields={fields} editable={editable} onEdit={setEdited} />
      </section>
    </div>
    {edited && editable && <RecordEditor source={edited} onSave={workspace.save} onRemove={workspace.remove} onClose={() => setEdited(undefined)} />}
  </main>
}
