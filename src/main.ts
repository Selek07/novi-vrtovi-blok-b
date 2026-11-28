import './styles.css'

const root = document.getElementById('app')!
const q = new URLSearchParams(location.search)
if (q.has('native')) document.body.classList.add('native')

if (q.get('debug') === 'overlay') {
  import('./debug/overlay').then(m => m.runOverlay(root))
} else {
  // Milestone 1 placeholder: the photo, and a link to the calibration proof. The real hero arrives in milestone 2.
  root.innerHTML = `
    <div class="hero" style="inset:0"><img class="hero-main" src="hero/hero.webp" alt="Novi vrtovi, Maribor" style="inset:0;width:100%;height:100%;object-fit:cover"></div>
    <div class="landing glass"><h1>Novi vrtovi · v2</h1>
      <p>Mejnik 1: kalibracija kamere in 3D maketa. <a href="?debug=overlay">Odpri prekrivanje modela →</a></p>
      <p style="color:var(--mute);margin:0">Demo za predstavitev. Cene in statusi so ilustrativni.</p></div>`
}
