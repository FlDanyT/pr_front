import { useEffect, useRef, useState, type PointerEvent } from 'react'

type View = { x: number; y: number; scale: number }
type Tool = 'select' | 'hand' | 'sticky' | 'text' | 'rect' | 'ellipse' | 'arrow'
type ObjectType = 'cube' | 'sticky' | 'text' | 'rect' | 'ellipse' | 'arrow'
type BoardObject = { id: string; type: ObjectType; x: number; y: number; width: number; height: number; text: string; color?: string; groupId?: string }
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
  positions?: { id: string; x: number; y: number }[]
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
  { id: 'arrow', icon: '→', label: 'Стрелка' },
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
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const selectedId = selectedIds[0] ?? null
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
      if (tool === 'select') setSelectedIds([])
      beginPan(event)
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left - view.x) / view.scale
    const y = (event.clientY - rect.top - view.y) / view.scale
    const width = tool === 'text' || tool === 'sticky' ? 180 : 120
    const height = tool === 'text' ? 60 : tool === 'sticky' ? 150 : tool === 'arrow' ? 50 : 120
    const id = crypto.randomUUID()
    const color = tool === 'sticky' ? '#eef1b9' : tool === 'ellipse' ? '#f7d7d2' : tool === 'text' || tool === 'arrow' ? '#29413f' : '#bce6e1'
    setObjects(current => [...current, { id, type: tool, x: x - width / 2, y: y - height / 2, width, height, text: '', color }])
    setSelectedIds([id])
    pendingEdit.current = tool === 'text' || tool === 'sticky' ? id : null
    setTool('select')
  }

  const onObjectDown = (event: PointerEvent<HTMLDivElement>, object: BoardObject) => {
    event.stopPropagation()
    if (event.button !== 0 && event.button !== 1) return
    if (tool === 'hand' || event.button === 1) { beginPan(event); return }
    if (editingId === object.id) return
    const members = object.groupId ? objects.filter(item => item.groupId === object.groupId).map(item => item.id) : [object.id]
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      setSelectedIds(current => members.every(id => current.includes(id))
        ? current.filter(id => !members.includes(id))
        : [...new Set([...current, ...members])])
      return
    }
    const ids = selectedIds.includes(object.id) ? selectedIds : members
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId, kind: 'move', startX: event.clientX, startY: event.clientY,
      x: object.x, y: object.y, id: object.id,
      positions: objects.filter(item => ids.includes(item.id)).map(item => ({ id: item.id, x: item.x, y: item.y })),
    }
    setSelectedIds(ids)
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
    setObjects(current => current.map(object => {
      if (drag.kind === 'move') {
        const start = drag.positions?.find(item => item.id === object.id)
        return start ? { ...object, x: start.x + dx / view.scale, y: start.y + dy / view.scale } : object
      }
      return object.id === drag.id ? { ...object, width: Math.max(40, drag.width! + dx / view.scale), height: Math.max(40, drag.height! + dy / view.scale) } : object
    }))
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

  const duplicateSelected = () => {
    const originals = objects.filter(object => selectedIds.includes(object.id))
    if (!originals.length) return
    const newGroupIds = new Map<string, string>()
    const copies = originals.map(object => {
      if (object.groupId && !newGroupIds.has(object.groupId)) newGroupIds.set(object.groupId, crypto.randomUUID())
      return {
        ...object, id: crypto.randomUUID(), x: object.x + 24, y: object.y + 24,
        groupId: object.groupId ? newGroupIds.get(object.groupId) : undefined,
      }
    })
    setObjects(current => [...current, ...copies])
    setSelectedIds(copies.map(object => object.id))
    setEditingId(null)
  }

  const deleteSelected = () => {
    if (!selectedIds.length) return
    setObjects(current => current.filter(object => !selectedIds.includes(object.id)))
    setSelectedIds([])
    setEditingId(null)
  }

  const groupSelected = () => {
    if (selectedIds.length < 2) return
    const groupId = crypto.randomUUID()
    setObjects(current => current.map(object => selectedIds.includes(object.id) ? { ...object, groupId } : object))
  }

  const ungroupSelected = () => {
    setObjects(current => current.map(object => selectedIds.includes(object.id) ? { ...object, groupId: undefined } : object))
  }

  const selectedColor = objects.find(object => object.id === selectedId)?.color ?? '#31a8a5'
  const hasGroup = objects.some(object => selectedIds.includes(object.id) && object.groupId)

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
            className={`board-object board-object--${object.type}${selectedIds.includes(object.id) ? ' board-object--selected' : ''}`}
            style={{
              left: object.x, top: object.y, width: object.width, height: object.height,
              ...(object.type === 'sticky' || object.type === 'rect' || object.type === 'ellipse' ? { backgroundColor: object.color } : {}),
              ...(object.type === 'text' ? { color: object.color } : {}),
            }}
            onPointerDown={event => onObjectDown(event, object)}
            onDoubleClick={event => {
              event.stopPropagation()
              if (object.type === 'text' || object.type === 'sticky') setEditingId(object.id)
            }}
          >
            {object.type === 'cube' ? (
              <svg className="cube" viewBox="0 0 96 96" role="img" aria-label="Куб">
                <polygon points="48,7 88,28 48,49 8,28" fill={object.color ?? '#81d0ca'} opacity=".7" />
                <polygon points="8,28 48,49 48,89 8,68" fill={object.color ?? '#31a8a5'} opacity=".85" />
                <polygon points="48,49 88,28 88,68 48,89" fill={object.color ?? '#157b7d'} />
              </svg>
            ) : object.type === 'arrow' ? (
              <svg className="arrow" viewBox="0 0 120 50" preserveAspectRatio="none" role="img" aria-label="Стрелка">
                <line x1="5" y1="25" x2="102" y2="25" stroke={object.color} strokeWidth="4" />
                <polygon points="100,14 118,25 100,36" fill={object.color} />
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
            {selectedIds.includes(object.id) && editingId !== object.id && (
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
        <div className="tool-actions">
          <label className="color-control">Цвет
            <input type="color" value={selectedColor} disabled={!selectedIds.length} aria-label="Цвет объектов" onChange={event => {
              const color = event.target.value
              setObjects(current => current.map(object => selectedIds.includes(object.id) ? { ...object, color } : object))
            }} />
          </label>
          <button type="button" disabled={selectedIds.length < 2} onClick={groupSelected}>Группировать</button>
          <button type="button" disabled={!hasGroup} onClick={ungroupSelected}>Разгруппировать</button>
          <button type="button" disabled={!selectedIds.length} onClick={duplicateSelected}>Копия</button>
          <button type="button" disabled={!selectedIds.length} onClick={deleteSelected}>Удалить</button>
        </div>
      </nav>
    </main>
  )
}
