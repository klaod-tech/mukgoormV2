import { Cloud } from '@phosphor-icons/react'
import { BRAND } from '../brand'

export function BrandMark() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <Cloud size={22} weight="fill" />
      </span>
      <span>
        <span className="brand-name">{BRAND.name}</span>
        <span className="brand-sub">{BRAND.sub}</span>
      </span>
    </div>
  )
}
