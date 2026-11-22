import { OPERATION_META, isHeating } from '../domain/operations'
import { useLabStore } from '../state/labStore'

interface OperationNote {
  index: number
  title: string
  text: string
  /** 与画面上的编号标记对应的装置 */
  tag: string
}

const NOTES: OperationNote[] = [
  {
    index: 1,
    title: '酒精灯加热',
    tag: '外焰',
    text: '用火柴点燃，灯内酒精不超过容积的 2/3；加热用外焰，熄灭用灯帽盖灭，不能用嘴吹。',
  },
  {
    index: 2,
    title: '铁圈与石棉网',
    tag: '受热均匀',
    text: '烧杯不能直接加热，必须放在铁圈的石棉网上，使受热均匀、防止炸裂。',
  },
  {
    index: 3,
    title: '温度计的位置',
    tag: '铁夹固定',
    text: '温度计用铁夹固定，水银球浸入液体但不接触杯底和杯壁，读数时视线与刻度相平。',
  },
  {
    index: 4,
    title: '加入试剂',
    tag: '沿壁 / 悬空',
    text: '倾倒时瓶塞倒放、标签朝向手心，瓶口紧靠杯壁缓缓倒入；滴加指示剂时胶头滴管垂直悬空，不伸入容器。',
  },
  {
    index: 5,
    title: '量筒读数',
    tag: '平视',
    text: '量取液体选合适量程的量筒，读数时视线与凹液面最低处保持水平，不能仰视或俯视。',
  },
]

export function OperationPanel() {
  const view = useLabStore((state) => state.view)
  const snapshot = useLabStore((state) => state.snapshot)

  if (view !== 'operation') return null

  const heatOn = isHeating(snapshot.operations)
  const powerOn = snapshot.operations.includes('electrolysis')
  const needHeat =
    snapshot.availableOperations.includes('heat') ||
    snapshot.availableOperations.includes('highHeat')
  const needPower = snapshot.availableOperations.includes('electrolysis')

  let hint = '按编号检查装置：铁架台固定牢靠，石棉网、温度计位置正确后再加试剂。'
  let activeIndex = 0
  if (powerOn) {
    hint = '通电中：负极产生氢气，体积约为正极氧气的两倍。'
    activeIndex = 1
  } else if (needPower) {
    hint = '水中已加入少量稀硫酸，接通电源后水才会被电解。'
    activeIndex = 1
  } else if (heatOn) {
    hint = '正在加热：用外焰加热石棉网上的烧杯，蓝色沉淀会逐渐变黑。'
    activeIndex = 1
  } else if (needHeat) {
    hint = `沉淀已生成，${OPERATION_META.heat.action}才能让它分解。`
    activeIndex = 1
  }

  return (
    <section className="card operation-card">
      <div className="card-head">
        <div>
          <p className="eyebrow">OPERATION</p>
          <h2 className="card-title">操作要领</h2>
        </div>
        <span className="status-pill is-idle">规范操作</span>
      </div>

      <p className="operation-hint">{hint}</p>

      <ol className="operation-notes">
        {NOTES.map((note) => (
          <li
            key={note.index}
            className={note.index === activeIndex ? 'operation-note is-active' : 'operation-note'}
          >
            <span className="operation-note-index">{note.index}</span>
            <div className="operation-note-body">
              <div className="operation-note-head">
                <strong>{note.title}</strong>
                <span className="operation-note-tag">{note.tag}</span>
              </div>
              <p>{note.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
