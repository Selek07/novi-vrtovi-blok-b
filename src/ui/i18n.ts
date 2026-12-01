// Slovenian first, English toggle (texts from v1, plus v2 additions).
export type Lang = 'sl' | 'en'

const sl = {
  loc: 'sl-SI', block: 'Blok B · Maribor', building: 'Stavba', pick: 'Izberite etažo',
  lead: (n: number) => `${n} stanovanj na 6 etažah. Pokažite etažo na fotografiji ali jo izberite spodaj.`,
  leadPhone: (n: number) => `${n} stanovanj na 6 etažah. Izberite etažo:`,
  names: ['Pritličje', '1. nadstropje', '2. nadstropje', '3. nadstropje', '4. nadstropje', 'Penthouse'],
  short: ['P', '1', '2', '3', '4', '5'],
  availOf: (a: number, n: number) => `${a} od ${n} prostih`,
  available: 'Prosto', reserved: 'Rezervirano', sold: 'Prodano',
  back: 'Nazaj', backB: 'Vsa stanovanja', apts: 'stanovanj', rooms: (r: number) => `${String(r).replace('.', ',')}-sobno`, roomsS: 'Sobe', all: 'Vse',
  onlyFree: 'Samo prosta', price: 'Cena', priceAny: 'katerakoli', filter: 'Filter',
  size: 'neto površina', roomsL: 'sobe', floor: 'etaža', view: 'pogled', outdoor: 'zunanji prostor', ppm: '€/m²',
  views: { park: 'park', dvorisce: 'dvorišče' } as Record<string, string>,
  out: ['vrt / atrij', 'balkon / terasa', 'terasa', '—'],
  ask: 'Pošlji povpraševanje', plan: 'Tloris', gallery: 'Notranjost (vzorčno stanovanje)', name: 'Ime in priimek', mail: 'E-pošta',
  msg: 'Sporočilo', send: 'Pošlji', sent: 'Hvala! To je demo, sporočilo ni bilo poslano.',
  prev: 'Prejšnje', next: 'Naslednje', up: 'Višja etaža', down: 'Nižja etaža', close: 'Zapri',
  hint: 'Povlecite za vrtenje · kolesce za približanje · kliknite stanovanje', hintH: 'Pokažite etažo in kliknite',
  demo: 'Demo za predstavitev. Sobnost, površine, statusi in cene: novogradnje-maribor.si (29. 11. 2026).',
  layoutNote: 'Razporeditev stanovanj v etaži je ponazoritev, dokler ne prejmemo tlorisov celotnih etaž.',
  noMatch: 'Ni stanovanj, ki ustrezajo filtru.', from: 'od', to: 'do', photoAlt: 'Večstanovanjski objekt Novi vrtovi, Maribor',
  lang: 'Jezik', sheetMore: 'Pokaži več', sheetLess: 'Pokaži manj', themeDark: 'Večerni pogled', themeLight: 'Dnevni pogled', inside: 'Notranjost', aiNote: 'AI-vizualizacija na podlagi tlorisa, oprema je simbolična.', soldPrice: 'prodano', galleryOf: (i: number, n: number) => `${i} / ${n}`, enlarge: 'Povečaj tloris',
  layoutChip: 'Razporeditev stanovanj je ponazoritev',
  callSales: 'Pokličite prodajo', mailSales: 'Pišite nam', office: 'Prodajna pisarna', nextStep: 'Naslednji korak',
  bookViewing: 'Rezerviraj ogled', similarFree: 'Podobna prosta stanovanja',
  viewingMsg: (c: string) => `Pozdravljeni, želim si ogled stanovanja ${c}.`, mailSubject: (c: string) => `Novi vrtovi ${c}`,
  srcShort: 'Podatki: novogradnje-maribor.si, 29. 11. 2026 · demo', srcShortDemo: 'Statusi so ponazoritev · podatki: novogradnje-maribor.si', demoStatuses: 'Demo za predstavitev. Sobnost, površine in objavljene cene: novogradnje-maribor.si (29. 11. 2026). Statusi so ponazoritev.', priceOnRequest: 'Cena na povpraševanje', freeShown: 'Prikazana so prosta stanovanja', showAll: 'Pokaži vsa', noFreeHere: 'Na tej etaži ni prostih stanovanj.', freeOn: 'Prosta so v etažah:',
  sunTitle: 'Sonce in sence', sunTime: 'Ura dneva', sunPlay: 'Predvajaj dan', sunPause: 'Ustavi', sunDay: 'Dan v letu',
  seasons: ['21. 3.', '21. 6.', '21. 12.'], compass: ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'],
  sunAt: (a: number, d: string) => `${a}° nad obzorjem · ${d}`, sunDown: 'Sonce je pod obzorjem',
  sunRiseSet: (r: string, s: string) => `Vzhod ${r}, zahod ${s}`, sunNote: 'ponazoritev senc, usmeritev stavbe po zemljevidu',
}
export type Texts = typeof sl

const en: Texts = {
  loc: 'en-GB', block: 'Block B · Maribor', building: 'Building', pick: 'Choose a floor',
  lead: (n: number) => `${n} apartments on 6 floors. Point at a floor on the photo or pick one below.`,
  leadPhone: (n: number) => `${n} apartments on 6 floors. Choose a floor:`,
  names: ['Ground floor', '1st floor', '2nd floor', '3rd floor', '4th floor', 'Penthouse'],
  short: ['G', '1', '2', '3', '4', '5'],
  availOf: (a: number, n: number) => `${a} of ${n} available`,
  available: 'Available', reserved: 'Reserved', sold: 'Sold',
  back: 'Back', backB: 'All apartments', apts: 'apartments', rooms: (r: number) => `${r}-room`, roomsS: 'Rooms', all: 'All',
  onlyFree: 'Available only', price: 'Price', priceAny: 'any', filter: 'Filter',
  size: 'net area', roomsL: 'rooms', floor: 'floor', view: 'view', outdoor: 'outdoor space', ppm: '€/m²',
  views: { park: 'park', dvorisce: 'courtyard' },
  out: ['garden / atrium', 'balcony / terrace', 'terrace', '—'],
  ask: 'Send an enquiry', plan: 'Floor plan', gallery: 'Interior (show apartment)', name: 'Full name', mail: 'Email',
  msg: 'Message', send: 'Send', sent: 'Thank you! This is a demo, nothing was sent.',
  prev: 'Previous', next: 'Next', up: 'Floor above', down: 'Floor below', close: 'Close',
  hint: 'Drag to rotate · scroll to zoom · click an apartment', hintH: 'Point at a floor and click',
  demo: 'Pitch demo. Rooms, areas, statuses and prices: novogradnje-maribor.si (29 Nov 2026).',
  layoutNote: 'Apartment placement on the floor is illustrative until whole-floor plans are provided.',
  noMatch: 'No apartments match the filter.', from: 'from', to: 'to', photoAlt: 'Novi vrtovi residential building, Maribor',
  lang: 'Language', sheetMore: 'Show more', sheetLess: 'Show less', themeDark: 'Evening view', themeLight: 'Daylight view', inside: 'Interior', aiNote: 'AI visualisation based on the floor plan; furniture is symbolic.', soldPrice: 'sold', galleryOf: (i: number, n: number) => `${i} / ${n}`, enlarge: 'Enlarge floor plan',
  layoutChip: 'Apartment placement is illustrative',
  callSales: 'Call sales', mailSales: 'Email us', office: 'Sales office', nextStep: 'Next step',
  bookViewing: 'Book a viewing', similarFree: 'Similar available apartments',
  viewingMsg: (c: string) => `Hello, I would like to view apartment ${c}.`, mailSubject: (c: string) => `Novi vrtovi ${c}`,
  srcShort: 'Data: novogradnje-maribor.si, 29 Nov 2026 · demo', srcShortDemo: 'Statuses illustrative · data: novogradnje-maribor.si', demoStatuses: 'Pitch demo. Rooms, areas and published prices: novogradnje-maribor.si (29 Nov 2026). Statuses are illustrative.', priceOnRequest: 'Price on request', freeShown: 'Showing available apartments', showAll: 'Show all', noFreeHere: 'No apartments available on this floor.', freeOn: 'Available on floors:',
  sunTitle: 'Sun and shadows', sunTime: 'Time of day', sunPlay: 'Play the day', sunPause: 'Pause', sunDay: 'Day of the year',
  seasons: ['21 Mar', '21 Jun', '21 Dec'], compass: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  sunAt: (a: number, d: string) => `${a}° above horizon · ${d}`, sunDown: 'The sun is below the horizon',
  sunRiseSet: (r: string, s: string) => `Sunrise ${r}, sunset ${s}`, sunNote: 'illustrative shadows, building orientation from the map',
}

const T: Record<Lang, Texts> = { sl, en }
let lang: Lang = 'sl'
try { const v = localStorage.getItem('nv-lang'); if (v === 'sl' || v === 'en') lang = v } catch { /* private mode */ }

export const t = (): Texts => T[lang]
export const getLang = (): Lang => lang
export function setLang(l: Lang): void {
  lang = l
  try { localStorage.setItem('nv-lang', l) } catch { /* ignore */ }
  document.documentElement.lang = l
}
export const eur = (v: number) => new Intl.NumberFormat(t().loc, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v)
export const num = (v: number) => new Intl.NumberFormat(t().loc, { maximumFractionDigits: 1 }).format(v)
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
