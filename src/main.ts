import './styles.css'

const root = document.getElementById('app')!
const q = new URLSearchParams(location.search)
if (q.has('native')) document.body.classList.add('native')

if (q.get('debug') === 'overlay') import('./debug/overlay').then(m => m.runOverlay(root))
else import('./app').then(m => m.runApp(root))
