const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const PAGE = 5;

/* Mobile nav */
const burger = $('.hamburger'), links = $('.nav-links');
const setMenu = open => { links.classList.toggle('active', open); burger.classList.toggle('active', open); burger.setAttribute('aria-expanded', open); };
burger.onclick = () => setMenu(!links.classList.contains('active'));
links.onclick = e => e.target.closest('a') && setMenu(false);

/* Smooth scrolling for navigation links */
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        const target = document.querySelector(this.getAttribute('href'));
        if (target) {
            e.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });
});

/* Site-wide Music / Engineering mode. Page content is tagged data-only="music" or "engineering" */
const modeBtns = [...document.querySelectorAll('.mode-toggle button')];
const TITLES = {
  music: 'Talin Hellawell - Portfolio',
  engineering: 'Talin Hellawell – Audio software and engineering projects'
};
const isMode = m => m === 'music' || m === 'engineering';
function setMode(mode, toTop) {
  document.documentElement.dataset.mode = mode;
  modeBtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  document.title = TITLES[mode];
  try { localStorage.setItem('cc-mode', mode); } catch {}
  if (toTop) scrollTo({ top: 0 });
}
modeBtns.forEach(b => b.onclick = () => {
  if (document.documentElement.dataset.mode === b.dataset.mode) return;
  setMode(b.dataset.mode, true);
  history.replaceState(null, '', '#' + b.dataset.mode);
});
addEventListener('hashchange', () => { const m = location.hash.slice(1); if (isMode(m)) setMode(m, true); });
let saved = null;
try { saved = localStorage.getItem('cc-mode'); } catch {}
const first = location.hash.slice(1);
setMode(isMode(first) ? first : saved === 'engineering' ? 'engineering' : 'music');

/* Show PAGE items at a time, with "Load more" and "Show less" buttons */
function paginate(items, render, id) {
  const list = $('#' + id), more = $(`.more[data-for=${id}]`), less = $(`.less[data-for=${id}]`);
  let want = PAGE;
  const draw = () => {
    want = Math.min(Math.max(want, PAGE), items.length);
    while (list.children.length < want) list.insertAdjacentHTML('beforeend', render(items[list.children.length]));
    while (list.children.length > want) list.lastElementChild.remove();
    more.hidden = want >= items.length;
    less.hidden = want <= PAGE;
  };
  more.onclick = () => { want += PAGE; draw(); };
  less.onclick = () => { want = PAGE; draw(); list.scrollIntoView({ block: 'start' }); };
  draw();
}

/* Bandcamp releases: read live from your Bandcamp page, no manual updates needed */
const BC = 'https://camdentown.bandcamp.com';
const PROXIES = [
  u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
  u => 'https://corsproxy.io/?' + encodeURIComponent(u)
];
// Only shown if Bandcamp can't be reached and nothing is cached yet
const FALLBACK = [
  ['track','3643107906','Tough time never lasts','tough-time-never-lasts'],
  ['track','2819491810','We are all creators','we-are-all-creators'],
  ['track','2484135511','Bring the Bass','bring-the-bass'],
  ['track','2415812838','CamdenTown UKG Mixtape','camdentown-ukg-mixtape'],
  ['track','1855511637','Coffee shop disco','coffee-shop-disco'],
  ['track','1680059453','Zaba Zaba - CamdenTown','zaba-zaba-camdentown'],
  ['track','1521720242','Human Expression','human-expression'],
  ['track','1313187647','Kill Bill - CamdenTown Remix','kill-bill-camdentown-remix'],
  ['album','1020316203','A way out - EP','a-way-out-ep']
].map(([type, id, title, slug]) => ({ type, id, title, url: `${BC}/${type}/${slug}` }));

function parseReleases(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [], seen = new Set();
  const add = (type, id, title, url) => {
    if (!/^(album|track)$/.test(type) || seen.has(type + id)) return;
    seen.add(type + id);
    out.push({ type, id: String(id), title: title.trim(), url: url.startsWith('http') ? url : BC + url });
  };
  doc.querySelectorAll('li[data-item-id]').forEach(li => {
    const [type, id] = li.dataset.itemId.split('-');
    const a = li.querySelector('a'), t = li.querySelector('.title');
    if (a && t) add(type, id, t.childNodes[0].textContent, a.getAttribute('href'));
  });
  const grid = doc.querySelector('[data-client-items]');
  if (grid) JSON.parse(grid.dataset.clientItems).forEach(i => add(i.type, i.id, i.title, i.page_url));
  return out;
}

// Fetch a page through the relays (Bandcamp doesn't allow direct requests from other sites)
async function viaProxy(url) {
  for (const proxy of PROXIES) {
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
      const res = await fetch(proxy(url), { signal: ctl.signal });
      clearTimeout(timer);
      if (res.ok) return await res.text();
    } catch {}
  }
  return null;
}

// Bandcamp's page order is whatever you set there, so read each release's own publish date and sort newest first.
// Dates never change, so they're remembered in the browser and only fetched once per release.
async function sortNewestFirst(items) {
  let dates = {};
  try { dates = JSON.parse(localStorage.getItem('cc-dates')) || {}; } catch {}
  const jobs = items.filter(r => !dates[r.type + r.id]).map(async r => {
    const html = await viaProxy(r.url);
    const m = html && html.replace(/&quot;/g, '"').match(/"(?:datePublished|album_release_date|release_date)"\s*:\s*"([^"]+)"/);
    const t = m ? Date.parse(m[1]) : NaN;
    if (isNaN(t)) return;
    dates[r.type + r.id] = t;
    try { localStorage.setItem('cc-dates', JSON.stringify(dates)); } catch {}
  });
  await Promise.race([Promise.all(jobs), new Promise(done => setTimeout(done, 10000))]);
  // Array.sort is stable, so any release without a date keeps Bandcamp's order
  return items.sort((a, b) => (dates[b.type + b.id] || 0) - (dates[a.type + a.id] || 0));
}

async function loadReleases() {
  const KEY = 'cc-releases';
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (cached && Date.now() - cached.time < 6 * 36e5) return cached.items;   // reuse for 6 hours
  const page = await viaProxy(BC + '/music');
  const items = page ? parseReleases(page) : [];
  if (!items.length) return cached ? cached.items : FALLBACK;
  const sorted = await sortNewestFirst(items);
  try { localStorage.setItem(KEY, JSON.stringify({ time: Date.now(), items: sorted })); } catch {}
  return sorted;
}

// Each release is a card you can see straight away; Play opens the Bandcamp player inside it
loadReleases().then(items => paginate(items, r => `
  <article class="project-card" data-title="${esc(r.title)}"
    data-embed="https://bandcamp.com/EmbeddedPlayer/${r.type}=${r.id}/size=large/bgcol=faf8f5/linkcol=0687f5/tracklist=false/artwork=small/transparent=true/">
    <h3>${esc(r.title)}</h3>
    <p>Artist: CamdenTown<br>Written by: Talin Hellawell (CamdenTown)<br>Produced, Mixed &amp; Mastered by: CamdenTown</p>
    <div class="project-tech">
      <button class="cta-button play" aria-expanded="false">Play</button>
      <a href="${esc(r.url)}" target="_blank" rel="noopener">Open on Bandcamp</a>
    </div>
  </article>`, 'releases'));

$('#releases').addEventListener('click', e => {
  const btn = e.target.closest('.play');
  if (!btn) return;
  const card = btn.closest('.project-card'), open = $('iframe', card);
  if (open) open.remove();
  else {
    const f = document.createElement('iframe');
    f.title = card.dataset.title + ' by CamdenTown';
    f.src = card.dataset.embed;
    card.append(f);
  }
  btn.textContent = open ? 'Play' : 'Hide player';
  btn.setAttribute('aria-expanded', !open);
});

/* GitHub repositories */
fetch('https://api.github.com/users/hellawelltalin/repos?per_page=100&sort=pushed')
  .then(r => r.ok ? r.json() : Promise.reject())
  .then(repos => {
    repos = repos.filter(r => !r.fork && !r.archived);
    if (!repos.length) throw 0;
    paginate(repos, r => `
      <article class="project-card">
        <h3><a href="${esc(r.html_url)}" target="_blank" rel="noopener">${esc(r.name)}</a></h3>
        <p>${esc(r.description || 'No description yet.')}</p>
        <p>${[r.language, 'Updated ' + new Date(r.pushed_at).toLocaleDateString('en-ZA', {month:'short', year:'numeric'})].filter(Boolean).join(', ')}</p>
      </article>`, 'repos');
  })
  .catch(() => $('#repos').innerHTML =
    '<p>Couldn’t load projects right now. <a href="https://github.com/hellawelltalin/">Browse them on GitHub</a>.</p>');

/* Hero waveform: pauses off-screen, static if reduced motion is on */
const cv = $('#waveform-bg'), cx = cv.getContext('2d');
let t = 0, visible = true;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const resize = () => { cv.width = cv.offsetWidth; cv.height = cv.offsetHeight; if (still) draw(); };
function draw() {
  if (visible) {
    const { width: w, height: h } = cv, mid = h / 2;
    cx.clearRect(0, 0, w, h);
    cx.fillStyle = 'rgba(212,167,69,.45)';
    for (let x = 0; x < w; x += 3) {
      const a = (Math.sin(x * .02 + t) * .5 + Math.sin(x * .047 + t * 1.3) * .3 + Math.sin(x * .11 + t * .7) * .2)
              * (.4 + .6 * Math.abs(Math.sin(x * .004 + t * .3)));
      const bh = Math.abs(a) * h * .35;
      cx.fillRect(x, mid - bh, 2, bh * 2);
    }
    t += .02;
  }
  if (!still) requestAnimationFrame(draw);
}
new IntersectionObserver(e => visible = e[0].isIntersecting).observe(cv);
addEventListener('resize', resize);
resize();
if (!still) draw();