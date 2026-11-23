import { useEffect, useRef, useState, type PointerEvent } from 'react'

type View = { x: number; y: number; scale: number }
type Tool = 'select' | 'hand' | 'sticky' | 'text' | 'rect' | 'ellipse'
type ObjectType = 'cube' | 'sticky' | 'text' | 'rect' | 'ellipse'
type BoardObject = { id: string; type: ObjectType; x: number; y: number; width: number; height: number; text: string }
type Drag = {
  pointerId: number
  kind: 'pan' | 'move' | 'resize'
  x: number
  y: number
  startX: number
  startY: number
  width?: number
  height?: number
  id?: string
}

const GRID_STEP = 40
const MIN_SCALE = 0.25
const MAX_SCALE = 4
const tools: { id: Tool; icon: string; label: string }[] = [
  { id: 'select', icon: '↖', label: 'Выбор' },
  { id: 'hand', icon: '✋', label: 'Рука' },
  { id: 'sticky', icon: '▣', label: 'Стикер' },
  { id: 'text', icon: 'T', label: 'Текст' },
  { id: 'rect', icon: '□', label: 'Прямоугольник' },
  { id: 'ellipse', icon: '○', label: 'Круг' },
]

export default function App() {
  const boardRef = useRef<HTMLElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const pendingEdit = useRef<string | null>(null)
  const [view, setView] = useState<View>(() => ({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    scale: 1,
  }))
  const [tool, setTool] = useState<Tool>('select')
  const [objects, setObjects] = useState<BoardObject[]>([
    { id: 'cube', type: 'cube', x: -48, y: -48, width: 96, height: 96, text: '' },
  ])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  useEffect(() => {
    const board = boardRef.current
    if (!board) return

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = board.getBoundingClientRect()
      const pointerX = event.clientX - rect.left
      const pointerY = event.clientY - rect.top

      setView(current => {
        const nextScale = Math.min(
          MAX_SCALE,
          Math.max(MIN_SCALE, current.scale * Math.exp(-event.deltaY * 0.0015)),
        )
        const ratio = nextScale / current.scale

        return {
          scale: nextScale,
          x: pointerX - (pointerX - current.x) * ratio,
          y: pointerY - (pointerY - current.y) * ratio,
        }
      })
    }

    board.addEventListener('wheel', onWheel, { passive: false })
    return () => board.removeEventListener('wheel', onWheel)
  }, [])

  const beginPan = (event: PointerEvent<HTMLElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId, kind: 'pan',
      startX: event.clientX, startY: event.clientY, x: view.x, y: view.y,
    }
    setIsDragging(true)
  }

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 && event.button !== 1) return
    if (event.button === 1 || tool === 'hand' || tool === 'select') {
      if (tool === 'select') setSelectedId(null)
      beginPan(event)
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left - view.x) / view.scale
    const y = (event.clientY - rect.top - view.y) / view.scale
    const width = tool === 'text' || tool === 'sticky' ? 180 : 120
    const height = tool === 'text' ? 60 : tool === 'sticky' ? 150 : 120
    const id = crypto.randomUUID()
    setObjects(current => [...current, { id, type: tool, x: x - width / 2, y: y - height / 2, width, height, text: '' }])
    setSelectedId(id)
    pendingEdit.current = tool === 'text' || tool === 'sticky' ? id : null
    setTool('select')
  }

  const onObjectDown = (event: PointerEvent<HTMLDivElement>, object: BoardObject) => {
    event.stopPropagation()
    if (event.button !== 0 && event.button !== 1) return
    if (tool === 'hand' || event.button === 1) { beginPan(event); return }
    if (editingId === object.id) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId, kind: 'move', startX: event.clientX, startY: event.clientY,
      x: object.x, y: object.y, id: object.id,
    }
    setSelectedId(object.id)
  }

  const onResizeDown = (event: PointerEvent<HTMLButtonElement>, object: BoardObject) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId, kind: 'resize', startX: event.clientX, startY: event.clientY,
      x: object.x, y: object.y, width: object.width, height: object.height, id: object.id,
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (drag.kind === 'pan') {
      setView(current => ({ ...current, x: drag.x + dx, y: drag.y + dy }))
      return
    }
    setObjects(current => current.map(object => object.id === drag.id ? {
      ...object,
      ...(drag.kind === 'move'
        ? { x: drag.x + dx / view.scale, y: drag.y + dy / view.scale }
        : { width: Math.max(40, drag.width! + dx / view.scale), height: Math.max(40, drag.height! + dy / view.scale) }),
    } : object))
  }

  const stopDragging = (event: PointerEvent<HTMLElement>) => {
    if (pendingEdit.current) {
      setEditingId(pendingEdit.current)
      pendingEdit.current = null
    }
    if (dragRef.current?.pointerId !== event.pointerId) return
    dragRef.current = null
    setIsDragging(false)
  }

  const updateText = (id: string, text: string) => {
    setObjects(current => current.map(object => object.id === id ? { ...object, text } : object))
  }

  return (
    <main
      ref={boardRef}
      className={`board${isDragging ? ' board--dragging' : ''}${tool === 'hand' ? ' board--hand' : ''}`}
      aria-label="Рабочая область доски"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onLostPointerCapture={stopDragging}
      style={{
        backgroundPosition: `${view.x}px ${view.y}px`,
        backgroundSize: `${GRID_STEP * view.scale}px ${GRID_STEP * view.scale}px`,
      }}
    >
      <div className="object-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
        {objects.map(object => (
          <div
            key={object.id}
            className={`board-object board-object--${object.type}${selectedId === object.id ? ' board-object--selected' : ''}`}
            style={{ left: object.x, top: object.y, width: object.width, height: object.height }}
            onPointerDown={event => onObjectDown(event, object)}
            onDoubleClick={event => {
              event.stopPropagation()
              if (object.type === 'text' || object.type === 'sticky') setEditingId(object.id)
            }}
          >
            {object.type === 'cube' ? (
              <svg className="cube" viewBox="0 0 96 96" role="img" aria-label="Куб">
                <polygon points="48,7 88,28 48,49 8,28" fill="#81d0ca" />
                <polygon points="8,28 48,49 48,89 8,68" fill="#31a8a5" />
                <polygon points="48,49 88,28 88,68 48,89" fill="#157b7d" />
              </svg>
            ) : (object.type === 'text' || object.type === 'sticky') && editingId === object.id ? (
              <textarea
                autoFocus
                value={object.text}
                placeholder={object.type === 'sticky' ? 'Заметка' : 'Текст'}
                onChange={event => updateText(object.id, event.target.value)}
                onBlur={() => setEditingId(null)}
                onPointerDown={event => event.stopPropagation()}
              />
            ) : object.type === 'text' || object.type === 'sticky' ? (
              <span className="object-text">{object.text || (object.type === 'sticky' ? 'Заметка' : 'Текст')}</span>
            ) : null}
            {selectedId === object.id && editingId !== object.id && (
              <button className="resize-handle" type="button" aria-label="Изменить размер" onPointerDown={event => onResizeDown(event, object)} />
            )}
          </div>
        ))}
      </div>
      <nav className="toolbar" aria-label="Инструменты доски" onPointerDown={event => event.stopPropagation()}>
        {tools.map(item => (
          <button
            key={item.id}
            type="button"
            className={tool === item.id ? 'tool tool--active' : 'tool'}
            aria-label={item.label}
            aria-pressed={tool === item.id}
            title={item.label}
            onClick={() => { setTool(item.id); setEditingId(null) }}
          >
            <span className="tool-icon" aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </main>
  )
}
