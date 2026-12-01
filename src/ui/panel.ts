// Side panel / bottom sheet: hero floor card, floor panel with filters and list, apartment card (v1 port).
import type { Apartment, GalleryData, GalleryImage, Status } from '../data/types'
import { config, telHref } from '../config'
import { esc, eur, getLang, num, t } from './i18n'

export type Mode = 'hero' | 'floor' | 'apt'
export interface Filters { rooms: number; free: boolean; pmin: number; pmax: number }

export interface PanelState {
  mode: Mode
  floor: number
  apt: Apartment | null
  floors: Apartment[][]
  filt: Filters
  hoverF: number
  view: 'render' | 'plan'
  sheet: 'peek' | 'full'      // phones: bottom sheet collapsed to its header, or open
}

export interface PanelActions {
  openFloor(f: number): void
  toHero(): void
  toFloor(): void
  selectApt(a: Apartment): void
  stepApt(d: number): void
  setHoverF(f: number): void
  setHoverA(a: Apartment | null): void
  filtersChanged(): void
  setView(v: 'render' | 'plan'): void
  toggleSheet(): void
  lightbox(images: { src: string; plan?: boolean; alt: string }[], index: number): void
  similarFree(a: Apartment): void
  /** the user switched "only available" (smart defaults stop overriding it) */
  setFree(on: boolean): void
}

const STATUSES: Status[] = ['available', 'reserved', 'sold']
const chev = (d: 'up' | 'down' | 'l' | 'r') =>
  `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d === 'up' ? 'M5 12l5-5 5 5' : d === 'down' ? 'M5 8l5 5 5-5' : d === 'l' ? 'M12 5l-5 5 5 5' : 'M8 5l5 5-5 5'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`

export const counts = (L: Apartment[]) => {
  const c: Record<Status, number> = { available: 0, reserved: 0, sold: 0 }
  L.forEach(a => c[a.status]++)
  return c
}
const bar = (c: Record<Status, number>) => `<div class="bar">${STATUSES.map(k => c[k] ? `<i class="${k}" style="flex:${c[k]}"></i>` : '').join('')}</div>`
const legend = (note = false) => `<div class="legend">${STATUSES.map(k => `<span><i class="${k}"></i>${t()[k]}</span>`).join('')}</div>
  <div class="demo">${config.demoStatuses ? t().demoStatuses : t().demo}${note && !config.layoutIsReal ? `<br>${t().layoutNote}` : ''}</div>`

export function passes(a: Apartment, f: Filters): boolean {
  if (f.free && a.status !== 'available') return false
  const r = Math.floor(a.rooms)
  if (f.rooms && (f.rooms === 5 ? r < 5 : r !== f.rooms)) return false
  if (a.price > 0 && (a.price < f.pmin || a.price > f.pmax)) return false
  return true
}

/** Price slider range of a floor, or null when no apartment on it has a published price. */
export function priceBounds(L: Apartment[]): [number, number] | null {
  const p = L.filter(a => a.price > 0).map(a => a.price)
  if (p.length < 2) return null
  return [Math.floor(Math.min(...p) / 10000) * 10000, Math.ceil(Math.max(...p) / 10000) * 10000]
}

export function galleryFor(a: Apartment, g: GalleryData): GalleryImage[] {
  return a.gallery.flatMap(k => g.types[k] ?? [])
}

export function renderPanel(el: HTMLElement, s: PanelState, act: PanelActions, gallery: GalleryData): void {
  const L = t()
  el.className = 'glass ' + (s.mode === 'hero' ? 'hcard' : 'side' + (s.sheet === 'peek' ? ' peek' : ''))
  const grab = () => `<button class="grab" id="grab" aria-expanded="${s.sheet === 'full'}" aria-label="${s.sheet === 'full' ? L.sheetLess : L.sheetMore}"><i></i></button>`
  if (s.mode === 'hero') {
    const total = s.floors.reduce((n, F) => n + F.length, 0)
    const free = s.floors.reduce((n, F) => n + counts(F).available, 0)
    // slim: sits on the lawn bottom-right, never over the building (title · floors · legend + source)
    el.innerHTML = `<div class="hc-top"><h2>${L.pick}</h2><span>${L.availOf(free, total)}</span></div>
      <p class="hc-lead">${L.leadPhone(total)}</p>
      <div class="fgrid">${s.floors.map((F, f) => {
        const c = counts(F), col = c.available ? 'var(--available)' : 'var(--sold)'
        return `<button class="fl-row ${s.hoverF === f ? 'on' : ''}" data-f="${f}" aria-label="${L.names[f]}, ${L.availOf(c.available, F.length)}"><b>${L.short[f]}</b><small>${c.available}/${F.length}</small><i style="background:${col}"></i></button>`
      }).join('')}</div>
      <div class="hc-foot"><span class="lg">${STATUSES.map(k => `<span><i class="${k}"></i>${L[k]}</span>`).join('')}</span><span class="src" title="${config.demoStatuses ? L.demoStatuses : L.demo}">${config.demoStatuses ? L.srcShortDemo : L.srcShort}</span></div>`
    el.querySelectorAll<HTMLButtonElement>('.fl-row').forEach(b => {
      const f = +b.dataset.f!
      b.addEventListener('click', () => act.openFloor(f))
      b.addEventListener('mouseenter', () => act.setHoverF(f))
      b.addEventListener('mouseleave', () => act.setHoverF(-1))
      b.addEventListener('focus', () => act.setHoverF(f))
      b.addEventListener('blur', () => act.setHoverF(-1))
    })
    return
  }
  const F = s.floors[s.floor]
  if (s.mode === 'floor') {
    const c = counts(F), vis = F.filter(a => passes(a, s.filt))
    const pb = priceBounds(F)
    const [p0, p1] = pb ?? [0, 1]
    const pct = (v: number) => ((v - p0) / Math.max(1, p1 - p0)) * 100
    el.innerHTML = `${grab()}<button class="back" id="bk">← ${L.building}</button>
      <div class="hrow"><div><div class="kick">${L.block}</div><h2>${L.names[s.floor]}</h2></div>
      <div class="nav"><button id="up" aria-label="${L.up}" ${s.floor >= s.floors.length - 1 ? 'disabled' : ''}>${chev('up')}</button><button id="dn" aria-label="${L.down}" ${s.floor <= 0 ? 'disabled' : ''}>${chev('down')}</button></div></div>
      ${config.layoutIsReal ? '' : `<div class="ilchip" role="note">${L.layoutChip}</div>`}
      <p>${L.availOf(c.available, F.length)}</p>${bar(c)}
      <div class="flabel">${L.roomsS}</div>
      <div class="chips" id="rc">${[0, 1, 2, 3, 4, 5].map(r => `<button data-r="${r}" aria-pressed="${s.filt.rooms === r}">${r === 0 ? L.all : r === 5 ? '5+' : r}</button>`).join('')}</div>
      <div class="chips"><button id="fr" aria-pressed="${s.filt.free}">${L.onlyFree}</button></div>
      ${s.filt.free && c.available ? `<div class="smart">${L.freeShown} · <button id="showall">${L.showAll}</button></div>` : ''}
      ${pb ? `<div class="flabel"><span>${L.price}</span><b id="pl">${eur(s.filt.pmin)} – ${eur(s.filt.pmax)}</b></div>
      <div class="range"><div class="track"></div><div class="fill" id="pf" style="left:${pct(s.filt.pmin)}%;right:${100 - pct(s.filt.pmax)}%"></div>
        <input type="range" id="pmin" min="${p0}" max="${p1}" step="5000" value="${s.filt.pmin}" aria-label="${L.price} ${L.from}">
        <input type="range" id="pmax" min="${p0}" max="${p1}" step="5000" value="${s.filt.pmax}" aria-label="${L.price} ${L.to}"></div>` : ''}
      ${!c.available ? freeElsewhere(s) : ''}
      <ul class="list">${F.map(a => `<li><button data-c="${esc(a.code)}" class="${passes(a, s.filt) ? '' : 'off'}"><span class="dot ${a.status}" title="${L[a.status]}"></span><span><b>${esc(a.code)}</b> · ${L.rooms(a.rooms)}</span><em>${num(a.m2)} m²</em></button></li>`).join('')}</ul>
      ${vis.length || !c.available ? '' : `<p style="margin-top:10px">${L.noMatch}</p>`}${legend(true)}`
    el.querySelector('#grab')!.addEventListener('click', act.toggleSheet)
    el.querySelector('#bk')!.addEventListener('click', act.toHero)
    el.querySelector('#up')!.addEventListener('click', () => act.openFloor(s.floor + 1))
    el.querySelector('#dn')!.addEventListener('click', () => act.openFloor(s.floor - 1))
    el.querySelectorAll<HTMLButtonElement>('#rc button').forEach(b => b.addEventListener('click', () => { s.filt.rooms = +b.dataset.r!; act.filtersChanged() }))
    el.querySelector('#fr')!.addEventListener('click', () => act.setFree(!s.filt.free))
    el.querySelector('#showall')?.addEventListener('click', () => act.setFree(false))
    const pmin = el.querySelector<HTMLInputElement>('#pmin'), pmax = el.querySelector<HTMLInputElement>('#pmax')
    const onRange = (commit: boolean) => {
      if (!pmin || !pmax) return
      let a = +pmin.value, b = +pmax.value
      if (a > b) { if (document.activeElement === pmin) a = b; else b = a; pmin.value = String(a); pmax.value = String(b) }
      s.filt.pmin = a; s.filt.pmax = b
      el.querySelector<HTMLElement>('#pl')!.textContent = `${eur(a)} – ${eur(b)}`
      const fill = el.querySelector<HTMLElement>('#pf')!
      fill.style.left = pct(a) + '%'; fill.style.right = 100 - pct(b) + '%'
      if (commit) act.filtersChanged()
      else { el.querySelectorAll<HTMLButtonElement>('.list button').forEach(btn => { const ap = F.find(x => x.code === btn.dataset.c)!; btn.classList.toggle('off', !passes(ap, s.filt)) }) }
    }
    for (const r of [pmin, pmax]) { r?.addEventListener('input', () => onRange(false)); r?.addEventListener('change', () => onRange(true)) }
    el.querySelectorAll<HTMLButtonElement>('[data-go-floor]').forEach(b => b.addEventListener('click', () => act.openFloor(+b.dataset.goFloor!)))
    el.querySelectorAll<HTMLButtonElement>('.list button').forEach(b => {
      const a = F.find(x => x.code === b.dataset.c)!
      b.addEventListener('click', () => act.selectApt(a))
      b.addEventListener('mouseenter', () => act.setHoverA(a))
      b.addEventListener('mouseleave', () => act.setHoverA(null))
      b.addEventListener('focus', () => act.setHoverA(a))
      b.addEventListener('blur', () => act.setHoverA(null))
    })
    return
  }
  // apartment card
  const a = s.apt!
  const col = `var(--${a.status})`
  const out = a.floor === 0 ? L.out[0] : a.floor === 5 ? L.out[2] : L.out[1]   // every upper-floor plan has a balcony or loggia
  const imgs = galleryFor(a, gallery)
  const shown = imgs.slice(0, 4)
  el.innerHTML = `${grab()}<button class="back" id="bk">← ${L.names[s.floor]}</button>
    <div class="hrow"><div><div class="kick">${L.names[s.floor]} · ${L.rooms(a.rooms)}</div><h2>${esc(a.code)}</h2></div>
    <div class="nav"><button id="pv" aria-label="${L.prev}">${chev('l')}</button><button id="nx" aria-label="${L.next}">${chev('r')}</button></div></div>
    <span class="status" style="background:${col}">${L[a.status]}</span>
    ${a.price > 0 ? `<div class="price">${eur(a.price)}</div><div class="ppm">${num(Math.round(a.price / a.m2))} ${L.ppm}</div>` : a.status !== 'sold' ? `<div class="price por">${L.priceOnRequest}</div>` : '<div class="nopr"></div>'}
    <div class="stats">
      <div><b>${num(a.m2)} m²</b><span>${L.size}</span></div>
      <div><b>${a.rooms}</b><span>${L.roomsL}</span></div>
      <div><b>${L.names[s.floor]}</b><span>${L.floor}</span></div>
      ${config.layoutIsReal ? `<div><b>${L.views[a.view]}</b><span>${L.view}</span></div>` : ''}
      <div${config.layoutIsReal ? ' style="grid-column:1/-1"' : ''}><b>${out}</b><span>${L.outdoor}</span></div>
    </div>
    ${a.render ? `<div class="seg" role="tablist"><button role="tab" data-v="render" aria-selected="${s.view !== 'plan'}">${L.inside}</button><button role="tab" data-v="plan" aria-selected="${s.view === 'plan'}">${L.plan}</button></div>` : `<div class="flabel" style="margin-bottom:6px">${L.plan}</div>`}
    ${a.render && s.view !== 'plan'
      ? `<button class="plan render" id="plan" aria-label="${L.inside}"><img src="${esc(a.render)}" alt="${L.inside} ${esc(a.code)}"></button><div class="ainote">${L.aiNote}</div>`
      : `<button class="plan" id="plan" aria-label="${L.enlarge}"><img src="${esc(a.plan)}" alt="${L.plan} ${esc(a.code)}"></button>`}
    ${imgs.length ? `<div class="flabel" style="margin-top:14px">${L.gallery}</div>
    <div class="gal">${shown.map((g, i) => `<button data-i="${i}" aria-label="${L.gallery} ${i + 1}"><img src="${esc(g.src)}" alt="" loading="lazy">${i === shown.length - 1 && imgs.length > shown.length ? `<span class="more">+${imgs.length - shown.length}</span>` : ''}</button>`).join('')}</div>` : ''}
    ${contactBlock(a)}${legend(true)}`
  el.querySelector('#grab')!.addEventListener('click', act.toggleSheet)
  el.querySelector('#bk')!.addEventListener('click', act.toFloor)
  el.querySelector('#bf')!.addEventListener('click', act.toFloor)
  el.querySelector('#pv')!.addEventListener('click', () => act.stepApt(-1))
  el.querySelector('#nx')!.addEventListener('click', () => act.stepApt(1))
  const showRender = !!a.render && s.view !== 'plan'
  el.querySelector('#plan')!.addEventListener('click', () => act.lightbox(showRender
    ? [{ src: a.render!, alt: `${L.inside} ${a.code}` }, { src: a.plan, plan: true, alt: `${L.plan} ${a.code}` }]
    : [{ src: a.plan, plan: true, alt: `${L.plan} ${a.code}` }], 0))
  el.querySelectorAll<HTMLButtonElement>('.seg button').forEach(b => b.addEventListener('click', () => act.setView(b.dataset.v as 'render' | 'plan')))
  el.querySelectorAll<HTMLButtonElement>('.gal button').forEach(b => b.addEventListener('click', () => act.lightbox(imgs.map(g => ({ src: g.src, alt: L.gallery })), +b.dataset.i!)))
  el.querySelector('#similar')?.addEventListener('click', () => act.similarFree(a))
  const book = el.querySelector<HTMLButtonElement>('#book')
  book?.addEventListener('click', () => {
    el.querySelector('#formw')!.innerHTML = `<form id="fm"><div class="fm-apt">${L.bookViewing} · <b>${esc(a.code)}</b></div>
      <input required name="n" placeholder="${L.name}" autocomplete="name"><input required type="email" name="e" placeholder="${L.mail}" autocomplete="email">
      <textarea name="m" placeholder="${L.msg}">${esc(L.viewingMsg(a.code))}</textarea><button class="btn" type="submit">${L.send}</button></form>`
    book.closest('.cta')!.classList.add('open')
    el.querySelector('#fm')!.addEventListener('submit', e => { e.preventDefault(); el.querySelector('#formw')!.innerHTML = `<div class="ok">${L.sent}</div>` })
    el.querySelector<HTMLInputElement>('#fm input')!.focus()
  })
}

/** Floor with nothing available while "only available" is on: say so and link the floors that have some. */
function freeElsewhere(s: PanelState): string {
  const L = t()
  const fl = s.floors.map((F, f) => [f, counts(F).available] as const).filter(([, n]) => n > 0)
  return `<div class="elsewhere"><p>${L.noFreeHere}</p>${fl.length ? `<span>${L.freeOn}</span><div class="chips">${fl.map(([f, n]) => `<button data-go-floor="${f}">${L.names[f]} · ${n}</button>`).join('')}</div>` : ''}</div>`
}

/** Next step for every apartment card: book a viewing (or find similar available ones when sold), call, email, visit. */
function contactBlock(a: Apartment): string {
  const L = t(), c = config.contact
  const main = a.status === 'sold'
    ? `<button class="btn" id="similar">${L.similarFree}</button>`
    : `<button class="btn" id="book">${L.bookViewing}</button>`
  const ico = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  return `<section class="contact" aria-label="${L.nextStep}">
    <div class="kick">${L.nextStep}</div>
    <div class="cta">${main}<button class="btn ghost" id="bf">${L.backB}</button></div>
    <div id="formw"></div>
    <ul class="ct">
      <li>${ico('M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2')}<div><span>${L.callSales}</span>${c.phones.map(n => `<a href="${telHref(n)}">${n}</a>`).join('<i>·</i>')}</div></li>
      <li>${ico('M3 6h18v12H3zM3 7l9 6 9-6')}<div><span>${L.mailSales}</span><a href="mailto:${c.email}?subject=${encodeURIComponent(L.mailSubject(a.code))}">${c.email}</a></div></li>
      <li>${ico('M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5')}<div><span>${L.office}</span>${c.office}<br><small>${c.hours[getLang()]}</small></div></li>
    </ul>
  </section>`
}
