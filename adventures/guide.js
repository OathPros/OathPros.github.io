const get = id => document.getElementById(id)
const cards = [...document.querySelectorAll('article[data-id]')]
const buttons = [...document.querySelectorAll('[data-save]')]
const key = 'adventures.saved.v1'
const fold = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()
const catalogue = new Map(cards.map(card => [card, fold(card.textContent)]))

function loadSaved() {
  try {
    const ids = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(ids)) return new Set(ids)
  } catch {}
  return new Set()
}

let saved = loadSaved()
get('saved').hidden = false
function render() {
  const onlySaved = location.hash === '#saved'
  get('count').textContent = saved.size ? saved.size : ''
  for (const button of buttons) {
    const active = saved.has(button.dataset.save)
    button.hidden = false
    button.setAttribute('aria-pressed', active)
    const label = button.querySelector('span')
    if (label) label.textContent = active ? 'Saved' : 'Save'
  }
  if (!cards.length) return
  get('browse').toggleAttribute('aria-current', !onlySaved)
  get('saved').toggleAttribute('aria-current', onlySaved)
  get(onlySaved ? 'saved' : 'browse').setAttribute('aria-current', 'page')
  const query = fold(get('query').value)
  const kind = get('kind').value
  const limit = Number(get('limit').value)
  let total = 0
  for (const card of cards) {
    card.hidden = (kind && kind !== card.dataset.kind) || (onlySaved && !saved.has(card.dataset.id)) ||
      (limit > 0 && Number(card.dataset.time) > limit) || !catalogue.get(card).includes(query)
    if (!card.hidden) total++
  }
  get('result').textContent = total + (onlySaved ? ' saved' : '') + (total === 1 ? ' outing' : ' outings')
  get('empty').hidden = total !== 0
  get('empty').querySelector('p').textContent = onlySaved && !saved.size
    ? 'Use the bookmark on an outing to save it on this device.'
    : 'No outings match those filters.'
}

function sortCards() {
  const sort = get('sort').value
  cards.sort((a, b) => sort === 'name'
    ? a.querySelector('h2').textContent.localeCompare(b.querySelector('h2').textContent)
    : (a.dataset.km - b.dataset.km) * (sort === 'near' ? 1 : -1))
  get('grid').append(...cards)
}

for (const button of buttons) {
  button.onclick = () => {
    const id = button.dataset.save
    if (saved.has(id)) saved.delete(id)
    else saved.add(id)
    try {
      localStorage.setItem(key, JSON.stringify([...saved]))
    } catch {
      get('count').textContent = ''
      window.alert('Storage is blocked. Changes will only last while this page is open.')
    }
    render()
    if (button.closest('[hidden]')) {
      document.querySelector('article:not([hidden]) .save, #empty button')?.focus()
    }
  }
}
if (cards.length) {
  document.querySelector('.filters').hidden = false
  get('query').oninput = get('limit').onchange = get('kind').onchange = render
  get('sort').onchange = sortCards
  get('empty').querySelector('button').onclick = () => {
    get('query').value = get('kind').value = get('limit').value = ''
    history.replaceState(null, '', location.pathname)
    render()
    get('query').focus()
  }
  window.addEventListener('hashchange', render)
  sortCards()
}
function refresh() {
  saved = loadSaved()
  if (cards.length) sortCards()
  render()
}
window.addEventListener('pageshow', refresh)
window.addEventListener('storage', refresh)
render()

// Keep the text and route available if a photo source is offline.
for (const image of document.querySelectorAll('.cover img, .scene')) {
  const unavailable = () => {
    if (image.classList.contains('scene')) {
      image.closest('.intro').classList.add('no-photo')
      image.hidden = true
    } else {
      image.closest('.cover').hidden = true
    }
  }
  image.addEventListener('error', unavailable)
  if (image.complete && !image.naturalWidth) unavailable()
}
