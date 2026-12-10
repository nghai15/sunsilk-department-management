import { useEffect, useRef, useState } from 'react'
import Map from 'ol/Map.js'
import Overlay from 'ol/Overlay.js'
import View from 'ol/View.js'
import { defaults as defaultInteractions } from 'ol/interaction/defaults.js'
import TileLayer from 'ol/layer/Tile.js'
import { boundingExtent } from 'ol/extent.js'
import { fromLonLat, toLonLat } from 'ol/proj.js'
import OSM from 'ol/source/OSM.js'
import 'ol/ol.css'

export type Point = [latitude: number, longitude: number]
export type Property = {
  id: string; ten: string; dia_chi: string; vi_do: number | null; kinh_do: number | null
  so_tang: number | null; don_gia_dien: number; don_gia_nuoc: number
}

export function propertyPoint(property: Property | undefined): Point | null {
  return property && property.vi_do != null && property.kinh_do != null ? [property.vi_do, property.kinh_do] : null
}

function mapCoordinate([latitude, longitude]: Point) {
  return fromLonLat([longitude, latitude])
}

export default function PropertyMap({ properties, selectedId, draft, onSelect, onPlace }: {
  properties: Property[]; selectedId?: string; draft: Point | null
  onSelect: (id: string) => void; onPlace?: (point: Point) => void
}) {
  const element = useRef<HTMLDivElement>(null)
  const mapRef = useRef<Map | null>(null)
  const sourceRef = useRef<OSM | null>(null)
  const [tilesUnavailable, setTilesUnavailable] = useState(false)

  useEffect(() => {
    if (!element.current) return
    const source = new OSM({ transition: 0 })
    sourceRef.current = source
    const map = new Map({
      target: element.current,
      layers: [new TileLayer({ source })],
      view: new View({ center: mapCoordinate([10.78, 106.70]), zoom: 12, maxZoom: 19 }),
      interactions: defaultInteractions({ mouseWheelZoom: false }),
    })
    mapRef.current = map
    const loaded = () => setTilesUnavailable(false)
    const failed = () => setTilesUnavailable(true)
    source.on('tileloadend', loaded)
    source.on('tileloaderror', failed)
    return () => {
      source.un('tileloadend', loaded)
      source.un('tileloaderror', failed)
      sourceRef.current = null
      mapRef.current = null
      map.dispose()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const overlays: Overlay[] = []
    for (const property of properties) {
      const point = property.id === selectedId && draft ? draft : propertyPoint(property)
      if (!point) continue
      const active = property.id === selectedId
      const wrapper = document.createElement('div')
      wrapper.className = 'flex flex-col items-center gap-2'
      if (active) {
        const label = document.createElement('span')
        label.textContent = property.ten
        label.className = 'rounded-lg bg-white px-3 py-1 text-sm font-semibold text-emerald-950 shadow'
        wrapper.append(label)
      }
      const button = document.createElement('button')
      button.type = 'button'
      button.title = property.ten
      button.setAttribute('aria-label', property.ten)
      button.disabled = Boolean(onPlace)
      button.className = active ? 'grid size-11 place-items-center' : 'grid size-9 place-items-center'
      const pin = document.createElement('span')
      pin.className = active
        ? 'grid size-9 -rotate-45 place-items-center rounded-full rounded-bl-none border-[3px] border-white bg-amber-600 shadow-lg ring-2 ring-amber-950'
        : 'grid size-7 -rotate-45 place-items-center rounded-full rounded-bl-none border-2 border-white bg-emerald-800 shadow-md'
      const dot = document.createElement('span')
      dot.className = 'size-2 rounded-full bg-white'
      pin.append(dot)
      button.append(pin)
      button.addEventListener('click', () => onSelect(property.id))
      wrapper.append(button)
      const overlay = new Overlay({ element: wrapper, position: mapCoordinate(point), positioning: 'bottom-center', offset: [0, 3], insertFirst: !active })
      map.addOverlay(overlay)
      overlays.push(overlay)
    }
    return () => { overlays.forEach(overlay => map.removeOverlay(overlay)) }
  }, [properties, selectedId, draft, onSelect, onPlace])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const frame = requestAnimationFrame(() => {
      map.updateSize()
      const view = map.getView()
      const point = propertyPoint(properties.find(property => property.id === selectedId))
      if (point) {
        view.setCenter(mapCoordinate(point))
        view.setZoom(16)
      } else if (!selectedId) {
        const coordinates = properties.flatMap(property => {
          const location = propertyPoint(property)
          return location ? [mapCoordinate(location)] : []
        })
        if (coordinates.length) view.fit(boundingExtent(coordinates), { padding: [55, 35, 35, 35], maxZoom: 15 })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [properties, selectedId])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !onPlace) return
    const place = (event: { coordinate: number[] }) => {
      const [longitude, latitude] = toLonLat(event.coordinate)
      onPlace([Number(latitude.toFixed(6)), Number(longitude.toFixed(6))])
    }
    map.on('singleclick', place)
    return () => { map.un('singleclick', place) }
  }, [onPlace])

  return <div className="relative isolate h-full min-h-60">
    <div ref={element} tabIndex={0} aria-label="Bản đồ khu trọ" className={`h-full bg-emerald-50 ${onPlace ? 'cursor-crosshair' : ''}`} />
    {tilesUnavailable && <div role="status" className="absolute left-1/2 top-3 z-10 w-max max-w-[65%] -translate-x-1/2 rounded-lg bg-white px-3 py-2 text-sm shadow">
      Không tải được một số ô bản đồ.
      <button type="button" className="ml-2 min-h-8 text-emerald-900 underline" onClick={() => { setTilesUnavailable(false); sourceRef.current?.refresh() }}>Tải lại</button>
    </div>}
  </div>
}
