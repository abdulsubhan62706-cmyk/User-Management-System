import React, { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

export function Modal({ title, children, onClose }) {
  const dialog = useRef(null)
  const titleId = useId()
  useEffect(() => { dialog.current.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose() }}>
    <header><h2 id={titleId}>{title}</h2><button className="icon" aria-label="Close dialog" onClick={onClose}><X size={18}/></button></header>
    {children}
  </dialog>
}
