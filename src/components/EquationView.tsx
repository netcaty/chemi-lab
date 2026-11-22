import { Fragment } from 'react'
import type { EquationDisplay, EquationPart } from '../domain/types'
import { FormulaText } from './FormulaText'

function Part({ part, side }: { part: EquationPart; side: 'left' | 'right' }) {
  // 状态符号只标在生成物一侧：反应物本来就是固体/气体，不需要 ↓ ↑
  const mark = side === 'right' ? part.state : undefined
  return (
    <span className="equation-part">
      {part.coeff !== 1 ? <span className="equation-coeff">{part.coeff}</span> : null}
      <FormulaText formula={part.formula} charge={part.charge} />
      {mark === 's' ? <span className="equation-state">↓</span> : null}
      {mark === 'g' ? <span className="equation-state">↑</span> : null}
    </span>
  )
}

export function EquationView({
  display,
  catalyst,
}: {
  display: EquationDisplay
  /** 写在箭头下方的催化剂，例如 MnO₂ */
  catalyst?: string
}) {
  return (
    <div className="equation" aria-label="化学方程式">
      {display.left.map((part, index) => (
        <Fragment key={`left-${index}`}>
          {index > 0 ? <span className="equation-op">+</span> : null}
          <Part part={part} side="left" />
        </Fragment>
      ))}
      <span className="equation-arrow">
        {display.condition ? <span className="equation-condition">{display.condition}</span> : null}
        <span>{display.arrow === '=' ? '=' : '→'}</span>
        {catalyst ? (
          <span className="equation-catalyst">
            <FormulaText formula={catalyst} />
          </span>
        ) : null}
      </span>
      {display.right.map((part, index) => (
        <Fragment key={`right-${index}`}>
          {index > 0 ? <span className="equation-op">+</span> : null}
          <Part part={part} side="right" />
        </Fragment>
      ))}
    </div>
  )
}
