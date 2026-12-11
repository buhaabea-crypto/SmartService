export const ST = {
  OCCUPIED: ['Occupied', 'users', '#5589FF'],
  VACATED: ['Vacated', 'warn', '#F5B94C'],
  CLEANING: ['Cleaning', 'spark', '#A78BFA'],
  READY: ['Ready', 'check', '#35D6B5'],
}
export const KEYS = Object.keys(ST)

export const DB_STATUS = { OCCUPIED: 'occupied', VACATED: 'vacated', CLEANING: 'cleaning', READY: 'ready' }
export const FROM_DB = Object.fromEntries(Object.entries(DB_STATUS).map(([key, value]) => [value, key]))

export const P = {
  home: 'M3 11l9-8 9 8v10H4z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  gear: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  play: 'M6 4l14 8-14 8z',
  check: 'M5 12l5 5L20 6',
  warn: 'M12 3l10 18H2zM12 10v5M12 18h0',
  spark: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z',
  x: 'M18 6L6 18M6 6l12 12',
  menu: 'M3 6h18M3 12h18M3 18h18',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  fork: 'M6 3v8a3 3 0 0 0 3 3v7M9 3v8M12 3v8a3 3 0 0 1-3 3M18 3c-2 2-3 5-3 8h3v10',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
}

export const EV = {
  vacant: ['warn', '#F5B94C'],
  start: ['spark', '#A78BFA'],
  done: ['check', '#35D6B5'],
  warn: ['warn', '#F06B72'],
  fix: ['gear', '#F06B72'],
  info: ['bell', '#91A0B5'],
}
export const TITLE = {
  vacant: 'New vacant table',
  start: 'Cleaning started',
  done: 'Cleaning completed',
  warn: 'System warning',
  fix: 'Manual correction',
  info: 'Information',
}
export const CAT = { ...TITLE, fix: 'System warning' }
export const CATS = ['New vacant table', 'Cleaning started', 'Cleaning completed', 'System warning', 'Information']
export const RANGES = [['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days']]

// [название, иконка, минимальный уровень роли]
export const NAV = [
  ['Dashboard', 'home', 0],
  ['Table Monitoring', 'grid', 0],
  ['Camera Preview', 'play', 1],
  ['Notifications', 'bell', 0],
  ['Analytics', 'chart', 1],
  ['Employees', 'users', 1],
  ['Settings', 'gear', 2],
]
export const LVL = { Employee: 0, 'Shift Manager': 1, Owner: 2 }
