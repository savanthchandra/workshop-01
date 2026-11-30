export type ZoneId = 'hub' | 'armory' | 'workbench' | 'bay' | 'mission'

export interface ZoneInfo {
  id: ZoneId
  label: string
  /** layer number that unlocks this zone; undefined = available now */
  layer?: number
}

export const ZONES: ZoneInfo[] = [
  { id: 'hub', label: 'HUB' },
  { id: 'armory', label: 'ARMORY' },
  { id: 'workbench', label: 'WORKBENCH', layer: 2 },
  { id: 'bay', label: 'PROJECT BAY', layer: 3 },
  { id: 'mission', label: 'MISSION CTRL', layer: 4 },
]

export const zoneById = (id: string) => ZONES.find((z) => z.id === id)
