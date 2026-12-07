import { useEffect, useId, useRef, useState } from 'react'
import { inputClass } from './Modal'

export type SearchOption = { value: string; label: string }
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

export function SearchSelect({ label, options, value, onChange, disabled = false, required = false, placeholder = 'Chọn hoặc gõ để tìm…' }: { label: string; options: SearchOption[]; value: string; onChange: (value: string) => void; disabled?: boolean; required?: boolean; placeholder?: string }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const field = useRef<HTMLInputElement>(null)
  const listId = useId()
  const selected = options.find(o => o.value === value)
  const words = fold(text).split(/\s+/).filter(Boolean)
  const list = options.filter(o => words.every(word => fold(o.label).includes(word)))
  useEffect(() => { field.current?.setCustomValidity(required && !selected ? 'Hãy chọn một mục trong danh sách.' : '') }, [required, selected])
  function pick(option: SearchOption) { onChange(option.value); setText(''); setOpen(false) }
  return <div className="relative">
    <label className="block text-sm">{label}
      <input ref={field} className={`${inputClass} pr-9`} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" autoComplete="off" disabled={disabled} placeholder={placeholder}
        value={open ? text : selected?.label ?? ''}
        onFocus={() => { setText(''); setOpen(true); setActive(0) }}
        onChange={e => { setText(e.target.value); setOpen(true); setActive(0) }}
        onBlur={() => setOpen(false)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(i => Math.min(i + 1, list.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)) }
          else if (e.key === 'Enter' && open) { e.preventDefault(); if (list[active]) pick(list[active]) }
          else if (e.key === 'Escape') setOpen(false)
        }} />
    </label>
    <span aria-hidden="true" className="pointer-events-none absolute right-3 bottom-[11px] text-gray-500">▾</span>
    {open && <ul id={listId} role="listbox" className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-lg border border-gray-300 bg-white py-1 shadow-lg">
      {list.map((o, i) => <li key={o.value} role="option" aria-selected={o.value === value} ref={el => { if (i === active) el?.scrollIntoView({ block: 'nearest' }) }} onMouseDown={e => { e.preventDefault(); pick(o) }} onMouseEnter={() => setActive(i)} className={`cursor-pointer px-3 py-2 text-sm ${i === active ? 'bg-emerald-50' : ''} ${o.value === value ? 'font-semibold' : ''}`}>{o.label}</li>)}
      {!list.length && <li className="px-3 py-2 text-sm text-gray-500">Không có kết quả phù hợp.</li>}
    </ul>}
  </div>
}