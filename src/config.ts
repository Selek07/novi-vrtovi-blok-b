// Everything about the pitch that is a setting rather than code. Change values here, nowhere else.

export const config = {
  /**
   * Are the apartment positions inside each floor real? Only per-apartment plans exist so far (no whole-floor plates),
   * so placement is illustrative. While false: the floor view shows the "placement is illustrative" chip and the
   * apartment card hides "view" (park / courtyard), which is derived from that placement. Set to true when the
   * developer's whole-floor plans are in.
   */
  layoutIsReal: false,

  /**
   * Show an illustrative status mix (~35 % available, ~15 % reserved per floor; src/data/demo.ts) instead of the real
   * sales list (3 of 86 available on 29. 11. 2026). For the pitch only; the UI then says statuses are illustrative and
   * shows "price on request" where no real price exists. Set to false to show the real list again.
   */
  demoStatuses: true,

  /** "Only available" turns itself on when fewer than this share of a floor's (or the building's) apartments are free. */
  smartFreeBelow: 0.2,

  /** Sales contact, from novogradnje-maribor.si (Novi vrtovi page, 2026-11-30) and the owner. */
  contact: {
    phones: ['031 824 000', '031 442 999'],
    email: 'novivrtovi@novogradnje-maribor.si',   // project sales address; general: info@novogradnje-maribor.si
    office: 'Glavni trg 18, 2000 Maribor',
    hours: { sl: 'pon 8–17 · tor–pet 8–16', en: 'Mon 8–17 · Tue–Fri 8–16' },
  },
} as const

/** tel: link for a Slovenian mobile number written as "031 824 000". */
export const telHref = (n: string) => 'tel:+386' + n.replace(/\D/g, '').replace(/^0/, '')
