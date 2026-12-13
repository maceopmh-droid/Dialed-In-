            // ===================== v21.15: the Year in Coffee, part two (Dec 13) =====================
            // Maceo, Dec 13: "a globe … that fills in with all the countries that you've tried, and then all the countries
            // everyone's tried", who drinks which, "use the tree … that is in the Learn", "go into every aspect of the
            // coffee", both for you and for everyone, "some classification that's kind of fun for each individual user"
            // that people want to share, and "animate everything … the slides morph color … extremely premium".
            // Here: the color fields behind the story, the globe, the tree, the coffee in detail, the coffee types and
            // their share pictures. 22-year-in-coffee.js decides which slides each person gets.

            // ---- the color behind every slide: four soft fields and a text color, blended from one slide to the next
            wrPalette(s, D) {
                if (s && Array.isArray(s.pal)) return s.pal;
                const uc = /^#[0-9a-f]{6}$/i.test(String(D && D.color || '')) ? D.color : '#8A5A3C', mix = (a, b, t) => this.hexMix(a, b, t);
                const t = s ? s.theme : 'espresso';
                if (t === 'crew') {
                    const c = String((s && s.bg) || '').match(/#[0-9a-f]{6}/gi) || [uc];
                    return [mix(c[0], '#000000', 0.62), mix(c[0], '#ffffff', 0.12), mix(c[c.length - 1], '#000000', 0.25), c[Math.floor(c.length / 2)] || c[0], '#FFFFFF'];
                }
                const P = {
                    espresso: ['#1B120D', '#4E2E1D', mix(uc, '#1B120D', 0.6), '#2E1C13', '#F3E3CF'],
                    crema: ['#E6C291', '#FBE9CF', '#D4A066', '#F1D7AE', '#2B1A11', 1],
                    cherry: ['#7A231B', '#E8665A', '#541510', '#B83A2E', '#FFF0E6'],
                    matcha: ['#2B4230', '#8DB28A', '#18281C', '#5C7C5C', '#EFF6EA'],
                    night: ['#0E1129', '#3D4796', '#070917', '#252F6C', '#E9EBFF'],
                    gold: ['#D6A03E', '#FFE29A', '#A26A16', '#F0C35E', '#2A1906', 1],
                    you: [mix(uc, '#000000', 0.55), mix(uc, '#ffffff', 0.3), mix(uc, '#000000', 0.72), uc, '#FFFFFF'],
                    world: ['#06111C', '#1B4F6E', '#081E31', mix(uc, '#06111C', 0.45), '#EAF3FF'],
                    tree: ['#0C140B', '#33502A', '#142010', '#6A5A2C', '#F1F6E8']
                };
                return P[t] || P.espresso;
            },
            wrApplyPalette(el, p) {
                if (!el || !p) return;
                ['--b0', '--b1', '--b2', '--b3', '--ink'].forEach((k, i) => el.style.setProperty(k, p[i]));
                el.classList.toggle('wr-light', !!p[5]);
            },
            // big words rise into place one at a time, from behind a line (only the words: numbers count up)
            wrSplitWords(sec) {
                if (!this.motionOK()) return;
                sec.querySelectorAll('.wr-big.word, .wr-type-name, .wr-cover-year').forEach(el => {
                    if (el.querySelector('*')) return;
                    const year = el.classList.contains('wr-cover-year');
                    const parts = year ? [...el.textContent] : el.textContent.split(/(\s+)/);
                    let i = 0;
                    el.innerHTML = parts.map(w => /^\s+$/.test(w) ? w : `<span class="wr-w"><span style="--w:${i++}">${this.esc(w)}</span></span>`).join('');
                });
            },

            // ---- the globe: Learn's world map (Natural Earth, Equal Earth projection), turned back into longitudes and
            // latitudes once, then drawn as a turning globe
            wrGlobeGeo() {
                if (this._wrGeo) return this._wrGeo;
                if (typeof WORLD_MAP === 'undefined') return null;
                const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
                const yee = th => { const t2 = th * th, t6 = t2 * t2 * t2; return th * (A1 + A2 * t2 + t6 * (A3 + A4 * t2)); };
                const dy = th => { const t2 = th * th, t6 = t2 * t2 * t2; return A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2); };
                const k = (WORLD_MAP.w / 2) / (Math.PI / (M * A1));
                const top = -yee(Math.asin(M * Math.sin(23.44 * Math.PI / 180))) * k - WORLD_MAP.belt[0];
                const vec = (lon, lat) => [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
                const inv = (px, py) => {
                    const X = (px - WORLD_MAP.w / 2) / k, Y = -(py + top) / k;
                    let th = Y / A1;
                    for (let i = 0; i < 6; i++) th -= (yee(th) - Y) / dy(th);
                    const lat = Math.asin(Math.max(-1, Math.min(1, Math.sin(th) / M)));
                    return vec(Math.max(-Math.PI, Math.min(Math.PI, X * M * dy(th) / Math.cos(th))), lat);
                };
                const geo = {};
                Object.entries(WORLD_MAP.c).forEach(([code, d]) => {
                    const rings = [];
                    String(d).split('M').filter(Boolean).forEach(part => {
                        const n = part.replace(/[lz]/g, ' ').trim().split(/[\s,]+/).map(Number);
                        if (n.length < 6) return;
                        let x = n[0], y = n[1]; const pts = [inv(x, y)];
                        for (let i = 2; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; pts.push(inv(x, y)); }
                        const v = new Float32Array(pts.length * 3);
                        pts.forEach((p, j) => { v[j * 3] = p[0]; v[j * 3 + 1] = p[1]; v[j * 3 + 2] = p[2]; });
                        rings.push(v);
                    });
                    if (!rings.length) return;
                    const big = rings.reduce((a, b) => b.length > a.length ? b : a);
                    let cx = 0, cy = 0, cz = 0; for (let j = 0; j < big.length; j += 3) { cx += big[j]; cy += big[j + 1]; cz += big[j + 2]; }
                    const L = Math.hypot(cx, cy, cz) || 1;
                    geo[code] = { rings, c: [cx / L, cy / L, cz / L] };
                });
                const D2R = Math.PI / 180;
                if (WORLD_MAP.dots && WORLD_MAP.dots.HI) geo.HI = { rings: [], c: vec(-155.6 * D2R, 19.7 * D2R), dot: true };
                return (this._wrGeo = geo);
            },
            // one frame. o: { lon, tilt, fills: Map(code -> [color, alpha, outline]), pulses: [[code, 0..1]], land, ocean: [hi, lo], glow, rim }
            wrGlobePaint(ctx, S, o) {
                const geo = this.wrGlobeGeo(); if (!geo) return;
                const r = S * 0.42, cx = S / 2, cy = S / 2;
                const cl = Math.cos(o.lon), sl = Math.sin(o.lon), ct = Math.cos(o.tilt || 0), st = Math.sin(o.tilt || 0);
                const view = (x, y, z) => { const x1 = x * cl + y * sl, y1 = -x * sl + y * cl; return [x1 * ct + z * st, y1, -x1 * st + z * ct]; };
                ctx.clearRect(0, 0, S, S);
                // the air around it
                const hr = Math.min(r * 1.19, S / 2 - 1), halo = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, hr);   // (inside the canvas, so it never shows an edge)
                halo.addColorStop(0, this.hexToRgba(o.glow, 0.42)); halo.addColorStop(1, this.hexToRgba(o.glow, 0));
                ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, hr, 0, Math.PI * 2); ctx.fill();
                // the sea, lit from the top left
                const sea = ctx.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.05, cx, cy, r);
                sea.addColorStop(0, o.ocean[0]); sea.addColorStop(1, o.ocean[1]);
                ctx.fillStyle = sea; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
                // a ring, clipped to the side facing us; where it goes behind, it follows the globe's edge
                const ring = (v, path) => {
                    const n = v.length / 3; if (n < 3) return;
                    const P = new Array(n);
                    for (let j = 0; j < n; j++) P[j] = view(v[j * 3], v[j * 3 + 1], v[j * 3 + 2]);
                    const out = [];
                    for (let j = 0; j < n; j++) {
                        const A = P[j], B = P[(j + 1) % n], ai = A[0] >= 0, bi = B[0] >= 0;
                        if (ai !== bi) { const t = A[0] / (A[0] - B[0]); let x = A[1] + t * (B[1] - A[1]), y = A[2] + t * (B[2] - A[2]); const L = Math.hypot(x, y) || 1; out.push([x / L, y / L, ai ? 1 : 2]); }
                        if (bi) out.push([B[1], B[2], 0]);
                    }
                    if (out.length < 3) return;
                    path.moveTo(cx + r * out[0][0], cy - r * out[0][1]);
                    for (let j = 1; j <= out.length; j++) {
                        const p = out[j % out.length], q = out[j - 1];
                        if (q[2] === 1 && p[2] === 2) {   // out of sight and back: along the edge, the short way
                            const a0 = Math.atan2(-q[1], q[0]), a1 = Math.atan2(-p[1], p[0]);
                            let d = a1 - a0; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
                            path.arc(cx, cy, r, a0, a1, d < 0);
                        } else path.lineTo(cx + r * p[0], cy - r * p[1]);
                    }
                    path.closePath();
                };
                // the coffee belt: the two tropics, faint
                ctx.save(); ctx.setLineDash([2, 4]); ctx.lineWidth = Math.max(0.6, S / 520); ctx.strokeStyle = 'rgba(255,255,255,0.16)';
                [23.44, -23.44].forEach(lat => {
                    const la = lat * Math.PI / 180; ctx.beginPath(); let on = false;
                    for (let i = 0; i <= 96; i++) {
                        const lo = i / 96 * Math.PI * 2, p = view(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la));
                        if (p[0] < 0) { on = false; continue; }
                        const X = cx + r * p[1], Y = cy - r * p[2];
                        if (on) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); on = true;
                    }
                    ctx.stroke();
                });
                ctx.restore();
                // the land, then the lit countries on top
                const land = new Path2D();
                Object.entries(geo).forEach(([code, g]) => { if (!o.fills.has(code)) g.rings.forEach(v => ring(v, land)); });
                ctx.fillStyle = o.land; ctx.fill(land);
                ctx.lineWidth = Math.max(0.5, S / 700); ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.stroke(land);
                o.fills.forEach(([col, a, outline], code) => {
                    const g = geo[code]; if (!g) return;
                    if (g.dot) { const p = view(...g.c); if (p[0] > 0) { ctx.fillStyle = this.hexToRgba(col, a); ctx.beginPath(); ctx.arc(cx + r * p[1], cy - r * p[2], S / 90, 0, Math.PI * 2); ctx.fill(); } return; }
                    const path = new Path2D(); g.rings.forEach(v => ring(v, path));
                    ctx.fillStyle = o.land; ctx.fill(path);
                    if (a > 0) { ctx.fillStyle = this.hexToRgba(col, a); ctx.fill(path); }
                    if (outline) { ctx.lineWidth = Math.max(1, S / 260); ctx.strokeStyle = this.hexToRgba(outline, 0.95); ctx.stroke(path); }
                });
                // a ring of light where a country just lit up
                (o.pulses || []).forEach(([code, k, col]) => {
                    const g = geo[code]; if (!g || k >= 1) return; const p = view(...g.c); if (p[0] < 0.05) return;
                    ctx.strokeStyle = this.hexToRgba(col || '#ffffff', (1 - k) * 0.9); ctx.lineWidth = Math.max(1.2, S / 220) * (1 - k * 0.6);
                    ctx.beginPath(); ctx.arc(cx + r * p[1], cy - r * p[2], S * (0.012 + k * 0.07), 0, Math.PI * 2); ctx.stroke();
                });
                // night on the far edge, and a thin rim of light
                const shade = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.2, cx, cy, r * 1.02);
                shade.addColorStop(0, 'rgba(255,255,255,0.06)'); shade.addColorStop(0.6, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.5)');
                ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
                const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
                rim.addColorStop(0, 'rgba(255,255,255,0.55)'); rim.addColorStop(0.5, 'rgba(255,255,255,0.08)'); rim.addColorStop(1, this.hexToRgba(o.glow, 0.35));
                ctx.strokeStyle = rim; ctx.lineWidth = Math.max(1, S / 330); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
                return { r, cx, cy, view };
            },
            // where to look from: the middle of the countries (by sessions), or where a turn should start
            wrGlobeAim(list) {
                const geo = this.wrGlobeGeo(); let x = 0, y = 0;
                list.forEach(c => { const g = geo && geo[c.code]; if (g) { x += g.c[0] * c.n; y += g.c[1] * c.n; } });
                return x || y ? Math.atan2(y, x) : -0.5;
            },
            wrGlobeStart(list) {
                const geo = this.wrGlobeGeo();
                const L = list.map(c => Math.atan2(geo[c.code].c[1], geo[c.code].c[0])).sort((a, b) => a - b);
                if (!L.length) return 0;
                let gap = -1, at = L[0];
                L.forEach((v, i) => { const nx = i + 1 < L.length ? L[i + 1] : L[0] + Math.PI * 2, g = nx - v; if (g > gap) { gap = g; at = nx; } });
                return at - 0.75;   // a little before the first one, after the widest empty stretch
            },
            // the turning globe on a slide: countries light up as they come round, the count goes up with them, and
            // a label follows the bigger ones (with who drank it, on everyone's)
            wrGlobeMount(sec, W, G) {
                const cv = sec.querySelector('canvas.wr-globe'), geo = this.wrGlobeGeo();
                if (!cv || !geo) return null;
                const css = cv.clientWidth || 300, dpr = Math.min(2.5, window.devicePixelRatio || 1);
                cv.width = cv.height = Math.round(css * dpr);
                const ctx = cv.getContext('2d'); if (!ctx) return null;
                ctx.scale(dpr, dpr);
                const list = G.list.filter(c => geo[c.code]), max = Math.max(1, ...list.map(c => c.n));
                const cnt = sec.querySelector('[data-globe-count]'), chip = sec.querySelector('.wr-gchip');
                const featured = new Set(list.slice(0, 6).map(c => c.code));
                const base = c => G.mode === 'all' ? 0.42 + 0.58 * Math.sqrt(c.n / max) : 1;
                const motion = this.motionOK(), T = 7400, start = this.wrGlobeStart(list), tilt = 0.14;
                const aim = this.wrGlobeAim(list); let turn = aim - start; while (turn < 0) turn += Math.PI * 2; turn += Math.PI * 2;   // (round once, and stop facing the countries)
                const lit = new Map(), fills = new Map();
                let raf = 0, t0 = 0, hold = 0, pausedAt = 0, chipCode = '', chipAt = 0;
                const showChip = (code, info) => {
                    if (!chip) return;
                    const c = list.find(x => x.code === code); if (!c) return;
                    chipCode = code; chipAt = performance.now();
                    const faces = (c.who || []).slice(0, 3).map(([n, col]) => `<b style="background:${this.esc(/^#[0-9a-f]{6}$/i.test(col || '') ? col : this.getUserColor(n))}">${this.esc(this.feedInitial(n))}</b>`).join('');
                    const more = (c.people || 0) > 3 ? `<em>+${c.people - 3}</em>` : '';
                    chip.innerHTML = `<span class="nm">${this.esc(this.coffeeCountryName(code))}</span><span class="n">${c.n}</span>${faces ? `<span class="fc">${faces}${more}</span>` : ''}`;
                    chip.classList.remove('on'); void chip.offsetWidth; chip.classList.add('on');
                };
                const draw = (lon, now) => {
                    fills.clear();
                    const pulses = [];
                    list.forEach(c => {
                        const at = lit.get(c.code); if (at === undefined) return;
                        const k = Math.min(1, (now - at) / 650), ease = 1 - Math.pow(1 - k, 3);
                        fills.set(c.code, [G.accent, base(c) * ease, G.mine && G.mine.has(c.code) ? G.ring : '']);
                        if (k < 1 || now - at < 900) pulses.push([c.code, Math.min(1, (now - at) / 900), G.accent]);
                    });
                    const geom = this.wrGlobePaint(ctx, css, { lon, tilt, fills, pulses, land: G.land, ocean: G.ocean, glow: G.glow });
                    if (chip && geom && chipCode) {
                        const p = geom.view(...geo[chipCode].c);
                        if (p[0] < 0.15 || now - chipAt > 2600) { chip.classList.remove('on'); chipCode = ''; }
                        else chip.style.transform = `translate(${(geom.cx + geom.r * p[1]).toFixed(1)}px, ${(geom.cy - geom.r * p[2]).toFixed(1)}px)`;
                    }
                };
                if (!motion) {
                    list.forEach(c => lit.set(c.code, -1e9));
                    if (cnt) cnt.textContent = String(list.length);
                    draw(this.wrGlobeAim(list), 0);
                    return null;
                }
                if (cnt) cnt.textContent = '0';
                const frame = now => {
                    if (!cv.isConnected) return;
                    if (W.el.classList.contains('paused')) { if (!pausedAt) pausedAt = now; raf = requestAnimationFrame(frame); return; }
                    if (pausedAt) { hold += now - pausedAt; pausedAt = 0; }
                    if (!t0) t0 = now + 350;
                    const t = Math.max(0, now - t0 - hold), k = Math.min(1, t / T);
                    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
                    const lon = start + e * turn + Math.max(0, t - T - 1500) * 0.00005;
                    const cl = Math.cos(lon), sl = Math.sin(lon), ct = Math.cos(tilt), st = Math.sin(tilt);
                    list.forEach(c => {
                        if (lit.has(c.code) || t <= 0) return;
                        const g = geo[c.code].c, x1 = g[0] * cl + g[1] * sl, depth = x1 * ct + g[2] * st;
                        if (depth > 0.82 || k >= 1) {
                            lit.set(c.code, now);
                            if (cnt) cnt.textContent = String(lit.size);
                            if (featured.has(c.code) && (!chipCode || now - chipAt > 700)) showChip(c.code);
                        }
                    });
                    draw(lon, now);
                    raf = requestAnimationFrame(frame);
                };
                raf = requestAnimationFrame(frame);
                return () => cancelAnimationFrame(raf);
            },

            // ---- what a year's coffee was, every way Learn can read a bag: countries, varieties, processes, roasts
            wrCoffeeFacts(rows) {
                const F = { countries: new Map(), varieties: new Map(), process: new Map(), layers: new Map(), roast: new Map(), species: new Map(), continents: new Map(), n: 0 };
                const add = (m, k, n = 1) => { if (k) m.set(k, (m.get(k) || 0) + n); };
                rows.forEach(x => {
                    const bean = this.beans.get(String(x.beanId || '')); if (!bean) return;
                    if (this.isTeaBrew(x) || this.isTeaBean(bean)) { const c = this.coffeeCountry ? this.coffeeCountry(bean.origin || '') : ''; add(F.countries, c); return; }
                    const t = this.lxTags(bean); if (!t) return;
                    F.n++;
                    const codes = (t.origin && t.origin.countries) || [];
                    codes.forEach(c => { add(F.countries, c); });
                    if (codes.length === 1) { const e = LearnEngine.entry('origin', codes[0]); add(F.continents, (e && e.continent) || ''); }
                    (t.variety || []).forEach(v => add(F.varieties, v));
                    add(F.species, t.species || 'arabica');
                    if (t.process) { add(F.process, t.process.base); (t.process.layers || []).forEach(l => add(F.layers, l)); }
                    add(F.roast, t.roast);
                });
                const sorted = m => [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
                ['countries', 'varieties', 'process', 'layers', 'roast', 'species', 'continents'].forEach(k => { F[k] = sorted(F[k]); });
                return F;
            },
            // everyone's, from the server's counts, in the same shape
            wrCommunityFacts(K) {
                const F = { countries: (K.world || []).map(w => [w[0], w[1]]), varieties: (K.varieties || []).map(v => [v[0], v[1]]), process: K.process || [], layers: K.layers || [], species: K.species || [], roast: [], continents: [] };
                const rm = new Map(); (K.roasts || []).forEach(([txt, n]) => { const b = LearnEngine.read({ roast: txt }).roast; if (b) rm.set(b, (rm.get(b) || 0) + n); });
                F.roast = [...rm.entries()].sort((a, b) => b[1] - a[1]);
                const cm = new Map(); F.countries.forEach(([c, n]) => { const e = LearnEngine.entry('origin', c); const k = e && e.continent; if (k) cm.set(k, (cm.get(k) || 0) + n); });
                F.continents = [...cm.entries()].sort((a, b) => b[1] - a[1]);
                F.n = F.process.reduce((s, x) => s + x[1], 0);
                return F;
            },
            WR_SEG: {
                washed: '#8CC4E6', natural: '#E8875A', honey: '#E9C25B', 'wet-hulled': '#7DB38C', semiwashed: '#A9B6D8',
                light: '#F0D3A6', 'medium-light': '#D3A46F', medium: '#A9744A', 'medium-dark': '#7A4C30', dark: '#4A2A1A', omni: '#C9B497',
                'Africa': '#E8925E', 'South America': '#6FBF8E', 'North & Central America': '#E3C35C', 'Asia': '#C987C4', 'Oceania': '#62AEDB'
            },
            wrRoastName(k) { return { light: 'Light', 'medium-light': 'Medium-light', medium: 'Medium', 'medium-dark': 'Medium-dark', dark: 'Dark', omni: 'Omni' }[k] || this.lxCap(k); },
            wrContName(k) { return { 'North & Central America': 'Central & N. America', 'South America': 'South America' }[k] || k; },
            // a bar made of the parts of a whole, each part growing in after the one before
            wrSegBar(label, parts, name, d) {
                const tot = parts.reduce((s, p) => s + p[1], 0); if (!tot) return '';
                const shown = parts.filter(p => p[1] / tot >= 0.04).slice(0, 5);
                const segs = shown.map(([k, n], i) => `<i style="flex:${n};background:${this.WR_SEG[k] || ['#E9D6BC', '#B99B7A', '#8D7058', '#6A5444', '#C7B4A0'][i]};--s:${i}"></i>`).join('');
                const keys = shown.slice(0, 3).map(([k, n]) => `<span><i style="background:${this.WR_SEG[k] || '#C7B4A0'}"></i>${this.esc(name(k))} <em>${Math.round(n / tot * 100)}%</em></span>`).join('');
                return `<div class="wr-dna wr-in" style="--d:${d}"><div class="wr-dna-l">${this.esc(label)}</div><div class="wr-dna-bar" style="--d:${d}">${segs}</div><div class="wr-dna-k">${keys}</div></div>`;
            },
            // "a washed, light-roast Bourbon from Ethiopia"
            wrTypicalCup(F) {
                const p = F.process[0] && F.process[0][1] / (F.n || 1) >= 0.34 ? this.lxName('process', F.process[0][0]).toLowerCase() : '';
                const r = F.roast[0] ? `${this.wrRoastName(F.roast[0][0]).toLowerCase()}-roast` : '';
                const v = F.varieties[0] ? this.lxVName(F.varieties[0][0]) : '';
                const c = F.countries[0] ? this.coffeeCountryName(F.countries[0][0]) : '';
                const words = [p, r].filter(Boolean).join(', ');
                if (!words && !v && !c) return '';
                const a = /^[aeiou]/i.test(words || v || 'coffee') ? 'an' : 'a';
                return `${a} ${words ? `${words} ` : ''}${v || 'coffee'}${c ? ` from ${c}` : ''}`;
            },

            // ---- the slides
            wrWorldSlide(D, F, o = {}) {
                const list = F.countries.map(([code, n]) => ({ code, n })).filter(c => this.wrGlobeGeo() && this.wrGlobeGeo()[c.code]);
                if (!list.length) return null;
                const esc = v => this.esc(v), cont = new Set(list.map(c => { const e = LearnEngine.entry('origin', c.code); return e && e.continent; }).filter(Boolean));
                const top = list[0], word = D.teaOnly ? 'tea' : 'coffee';
                const accent = '#F4C76E';
                const G = { list, mode: 'me', accent, ring: '', land: 'rgba(255,255,255,0.22)', ocean: ['#2A7299', '#0A2236'], glow: '#5FB4E8' };
                const unit = list.length === 1 ? 'country' : 'countries';
                const chips = list.slice(0, 6).map(({ code, n }, i) => `<span class="wr-chip wr-in" style="--d:${i + 4}">${esc(this.coffeeCountryName(code))}<em>${n}</em></span>`).join('');
                return {
                    theme: 'world', dur: 10500, mount: (sec, W) => this.wrGlobeMount(sec, W, G), share: () => this.wrShareGlobe(D, list, G),
                    html: `<div class="wr-k wr-in" style="--d:0">${esc(o.you ? 'Your' : `${D.user}'s`)} ${word} world</div>
                        <div class="wr-gwrap wr-in" style="--d:1"><canvas class="wr-globe" aria-hidden="true"></canvas><div class="wr-gchip"></div></div>
                        <div class="wr-gnum wr-in" style="--d:2"><b data-globe-count>${list.length}</b> ${unit}${cont.size > 1 ? ` <span>on ${cont.size} continents</span>` : ''}</div>
                        <div class="wr-chips wr-chips-c">${chips}</div>
                        ${o.share ? this.wrShareBtn(9) : ''}`
                };
            },
            wrWorldAllSlide(D, K, mine) {
                const geo = this.wrGlobeGeo(); if (!geo) return null;
                const list = (K.world || []).map(w => ({ code: w[0], n: w[1], people: w[2], who: w[3] || [] })).filter(c => geo[c.code]);
                if (list.length < 2) return null;
                const esc = v => this.esc(v);
                const G = { list, mode: 'all', accent: '#8FE3C9', ring: '#F4C76E', mine, land: 'rgba(255,255,255,0.2)', ocean: ['#22667F', '#08202E'], glow: '#4FD1B0' };
                const faces = w => (w || []).slice(0, 3).map(([n, col]) => `<b style="background:${esc(/^#[0-9a-f]{6}$/i.test(col || '') ? col : this.getUserColor(n))}">${esc(this.feedInitial(n))}</b>`).join('');
                const rows = list.slice(0, 3).map((c, i) => `<div class="wr-grow wr-in" style="--d:${i + 3}"><span class="nm">${esc(this.coffeeCountryName(c.code))}</span><span class="fc">${faces(c.who)}</span><span class="n">${c.n}</span></div>`).join('');
                const todo = mine && mine.size ? list.filter(c => !mine.has(c.code) && (c.who || []).some(w => w[0] !== D.user)).slice(0, 3) : [];
                const used = new Set(), ask = todo.map(c => { const ws = c.who.map(w => w[0]).filter(n => n !== D.user), n = ws.find(x => !used.has(x)) || ws[0]; used.add(n); return n; });
                const and = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0];
                const todoL = !todo.length ? '' : `<div class="wr-p wr-in" style="--d:7">Still on your list: ${used.size === 1
                    ? `${and(todo.map(c => `<b>${esc(this.coffeeCountryName(c.code))}</b>`))}. Ask ${esc(ask[0])} about ${todo.length === 1 ? 'it' : 'them'}.`
                    : `${todo.map((c, i) => `<b>${esc(this.coffeeCountryName(c.code))}</b> (ask ${esc(ask[i])})`).join(', ')}.`}</div>`;
                return {
                    theme: 'world', dur: 11000, pal: ['#04121A', '#145A5E', '#062A33', '#2B4F7A', '#E8FBF5'], mount: (sec, W) => this.wrGlobeMount(sec, W, G),
                    html: `<div class="wr-k wr-in" style="--d:0">Dialed In's coffee world</div>
                        <div class="wr-gwrap wr-in" style="--d:1"><canvas class="wr-globe" aria-hidden="true"></canvas><div class="wr-gchip"></div></div>
                        <div class="wr-gnum wr-in" style="--d:2"><b data-globe-count>${list.length}</b> countries${mine && mine.size ? ' <span>yours ringed in gold</span>' : ''}</div>
                        <div class="wr-grows">${rows}</div>${todoL}`
                };
            },
            // the family tree: Learn's tree with your varieties (or everyone's) lit on it
            wrTreeDraw(mode) {
                this._wrTree = this._wrTree || {};
                if (!this._wrTree[mode]) this._wrTree[mode] = LearnTree.draw(mode, { name: id => this.lxVName(id), mine: new Set(), fam: 'dots' });
                return this._wrTree[mode];
            },
            wrTreeSlide(D, F, o = {}) {
                if (typeof LearnTree === 'undefined' || typeof LearnEngine === 'undefined') return null;
                const ids = F.varieties.filter(([id]) => LearnTree.has(id));
                if (!ids.length) return null;
                const mode = ids.every(([id]) => LearnTree.simple(id)) ? 'simple' : 'every';
                const T = this.wrTreeDraw(mode), b = T.bounds; if (!b || !T.nodes) return null;
                this.lxTreeDefs();
                const esc = v => this.esc(v), W = b[2] - b[0], max = Math.max(...ids.map(x => x[1]));
                const fam = new Set(ids.map(([id]) => { const v = LearnEngine.allVarieties().find(x => x.id === id); return v && v.family; }).filter(Boolean));
                const placed = [];
                const marks = ids.map(([id, n], i) => {
                    const p = T.nodes[id]; if (!p) return '';
                    const rr = W * (0.012 + 0.016 * Math.sqrt(n / max));
                    let label = '';
                    if (i < 5 && !placed.some(q => Math.abs(q[0] - p.x) < W * 0.28 && Math.abs(q[1] - p.y) < W * 0.05)) {
                        placed.push([p.x, p.y]);
                        const right = p.x < (b[0] + b[2]) / 2, fs = W * 0.034;
                        label = `<text x="${(p.x + (right ? 1 : -1) * rr * 1.9).toFixed(0)}" y="${(p.y + fs * 0.35).toFixed(0)}" font-size="${fs.toFixed(0)}" text-anchor="${right ? 'start' : 'end'}">${esc(this.lxVName(id))}</text>`;
                    }
                    return `<g class="wr-tm" style="--d:${Math.min(i, 14)}"><circle class="h" cx="${p.x.toFixed(0)}" cy="${p.y.toFixed(0)}" r="${(rr * 2.6).toFixed(0)}"/><circle class="c" cx="${p.x.toFixed(0)}" cy="${p.y.toFixed(0)}" r="${rr.toFixed(0)}"/>${label}</g>`;
                }).join('');
                const chips = ids.slice(0, 5).map(([id, n], i) => `<span class="wr-chip wr-in" style="--d:${i + 4}">${esc(this.lxVName(id))}<em>${n}</em></span>`).join('');
                const who = o.all ? 'Dialed In' : o.you ? 'You' : D.user;
                const famL = fam.size > 1 ? ` from <b>${fam.size}</b> branches of coffee's family` : '';
                return {
                    theme: 'tree', dur: 9500, pal: o.all ? ['#0B1410', '#2C5A3E', '#10221A', '#7A6A2E', '#F1F6E8'] : null,
                    html: `<div class="wr-k wr-in" style="--d:0">${o.all ? "Dialed In's family tree" : `${esc(o.you ? 'Your' : `${D.user}'s`)} family tree`}</div>
                        <div class="wr-tree"><svg class="lxk" viewBox="${b[0] - 20} ${b[1] - 20} ${W + 40} ${b[3] - b[1] + 40}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g class="lx-tall">${T.svg}</g><g class="wr-tms">${marks}</g></svg></div>
                        <div class="wr-p wr-in" style="--d:2">${esc(who)} tasted <b>${ids.length}</b> ${ids.length === 1 ? 'variety' : 'varieties'}${famL}.</div>
                        <div class="wr-chips">${chips}</div>`
                };
            },
            // the coffee in detail: how it was processed and roasted, and where it grew
            wrDnaSlide(D, F, o = {}) {
                if ((F.n || 0) < (o.all ? 5 : 3)) return null;
                const bars = [
                    this.wrSegBar('Process', F.process, k => this.lxName('process', k), 2),
                    this.wrSegBar('Roast', F.roast, k => this.wrRoastName(k), 3),
                    this.wrSegBar('Grown in', F.continents, k => this.wrContName(k), 4)
                ].filter(Boolean);
                if (bars.length < 2) return null;
                const cup = this.wrTypicalCup(F), esc = v => this.esc(v);
                const odd = F.layers.slice(0, 2).map(([k, n]) => `${n} ${esc(this.lxName('process', k).toLowerCase())}`);
                const sp = F.species.filter(([k]) => k !== 'arabica');
                const extra = [odd.length ? `Something different: ${odd.join(', ')}` : '', sp.length ? `${sp.map(([k, n]) => `${n} ${esc(this.lxCap(k))}`).join(', ')} beside the Arabica` : ''].filter(Boolean);
                return {
                    theme: 'crema', dur: 9500, pal: ['#E9D3B4', '#FFF3E2', '#CFA77A', '#F5E1C4', '#2B1A11', 1],
                    html: `<div class="wr-k wr-in" style="--d:0">${o.all ? "Everyone's cup, in detail" : `${esc(o.you ? 'Your' : `${D.user}'s`)} coffee, in detail`}</div>
                        ${cup ? `<div class="wr-cup wr-in" style="--d:1">${o.all ? 'The typical cup' : 'Your typical cup'}: <b>${esc(cup)}</b></div>` : ''}
                        <div class="wr-dnas">${bars.join('')}</div>
                        ${extra.length ? `<div class="wr-small wr-in" style="--d:5">${extra.join(' · ')}.</div>` : ''}${o.tail || ''}`
                };
            },

            // ---- coffee types: one for everyone, from a handful of numbers about their year
            // (the server's community_year counts them the same way for everyone's mix)
            WR_TYPES: {
                origin: { name: 'The Origin Hunter', line: 'Never the same country twice.', icon: 'i-globe', col: '#2F9C88', also: 'an Origin Hunter' },
                science: { name: 'The Dial-In Scientist', line: 'One click at a time, until it sings.', icon: 'i-target', col: '#3F6FD6', also: 'a Dial-In Scientist' },
                sunrise: { name: 'The Sunrise Ritualist', line: 'Coffee before the sun is up.', icon: 'i-sun', col: '#E27A34', also: 'a Sunrise Ritualist' },
                owl: { name: 'The Night Owl', line: 'Espresso after dark, no regrets.', icon: 'i-moon', col: '#5150C2', also: 'a Night Owl' },
                fruit: { name: 'The Fruit Chaser', line: 'Berries, citrus and flowers in every cup.', icon: 'i-cherry', col: '#D2456E', also: 'a Fruit Chaser' },
                cocoa: { name: 'The Chocolate Soul', line: 'Cocoa, caramel and a cozy, heavy cup.', icon: 'i-bean', col: '#8E5532', also: 'a Chocolate Soul' },
                loyal: { name: 'The Loyalist', line: 'Found the one, and kept it close.', icon: 'i-heart', col: '#C8962A', also: 'a Loyalist' },
                hopper: { name: 'The Method Hopper', line: 'Every brewer in the cupboard gets a turn.', icon: 'i-repeat', col: '#8B5CD0', also: 'a Method Hopper' },
                cafe: { name: 'The Café Regular', line: 'Knows every barista by name.', icon: 'i-method-cafe', col: '#C65F7E', also: 'a Café Regular' },
                leaf: { name: 'The Leaf Lover', line: 'Tea first, always.', icon: 'i-tea-line', col: '#4E9A5B', also: 'a Leaf Lover' },
                easy: { name: 'The Easy Sipper', line: 'Good coffee, no fuss.', icon: 'i-coffee', col: '#A0784F', also: 'an Easy Sipper' }
            },
            // the numbers, from a person's sessions of the year (as the server counts them: early is 4 to 8 am, late 6 pm to 4 am)
            wrTypeVector(rows) {
                const v = { n: rows.length, tea: 0, cafe: 0, cof: 0, coffees: 0, early: 0, late: 0, methods: 0, countries: 0, top: 0, pairs: 0, changes: 0, acid: null, body: null };
                const coffees = new Map(), methods = new Set(), countries = new Set(), sl = { acidity: [], body: [] }, byBean = new Map();
                rows.forEach(x => {
                    const h = new Date(this.toTime(x.date)).getHours();
                    if (h >= 4 && h < 8) v.early++; if (h >= 18 || h < 4) v.late++;
                    if (this.isTeaBrew(x)) { v.tea++; return; }
                    const bean = this.beans.get(String(x.beanId || ''));
                    const t = bean ? this.lxTags(bean) : null; if (t && t.origin) (t.origin.countries || []).forEach(c => countries.add(c));
                    if (x.method === 'Café') { v.cafe++; return; }
                    v.cof++;
                    const key = String(x.beanId || ''); coffees.set(key, (coffees.get(key) || 0) + 1);
                    if (x.method) methods.add(String(x.method).toLowerCase());
                    const tasted = Array.isArray(x.tasted) ? x.tasted : [];
                    ['acidity', 'body'].forEach(k => { const val = Number(x[k]); if (val >= 1 && val <= 10 && (tasted.includes(k) || (!tasted.length && val !== 5))) sl[k].push(val); });
                    if (!byBean.has(key)) byBean.set(key, []); byBean.get(key).push(x);
                });
                byBean.forEach(list => {
                    list.sort((a, b) => this.toTime(a.date) - this.toTime(b.date));
                    for (let i = 1; i < list.length; i++) { const a = String(list[i - 1].grind || '').trim(), b = String(list[i].grind || '').trim(); if (a && b) { v.pairs++; if (a !== b) v.changes++; } }
                });
                v.coffees = coffees.size; v.methods = methods.size; v.countries = countries.size; v.top = Math.max(0, ...coffees.values());
                const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
                v.acid = avg(sl.acidity); v.body = avg(sl.body);
                return v;
            },
            wrTypeOf(v) {
                if (!v || !v.n) return null;
                if (v.tea / v.n >= 0.5) return { id: 'leaf', second: '' };
                if (v.cafe / v.n >= 0.5) return { id: 'cafe', second: '' };
                const sure = Math.min(1, v.n / 6), cof = Math.max(1, v.cof);
                const pal = v.acid !== null && v.body !== null ? (v.acid - v.body) / 1.6 : 0;
                const S = {
                    origin: Math.min(1.2, v.countries / 10) * 0.7 + Math.min(1, v.coffees / cof * 4) * 0.3,
                    science: v.pairs >= 2 ? v.changes / v.pairs * 1.8 * Math.min(1, v.pairs / 8) : 0,
                    sunrise: v.early / v.n * 2 * sure,
                    owl: v.late / v.n * 2.5 * sure,
                    fruit: Math.max(0, Math.min(1.25, pal)) * sure,
                    cocoa: Math.max(0, Math.min(1.25, -pal)) * sure,
                    loyal: v.cof >= 5 && v.coffees <= Math.max(3, v.cof / 6) ? v.top / cof * 1.6 : v.cof >= 5 ? v.top / cof * 1.1 : 0,
                    hopper: Math.max(0, v.methods - 1) / 3.5
                };
                const rank = Object.entries(S).sort((a, b) => b[1] - a[1]);
                if (rank[0][1] < 0.3) return { id: 'easy', second: '' };
                return { id: rank[0][0], second: rank[1] && rank[1][1] >= 0.5 && rank[1][1] >= rank[0][1] * 0.7 ? rank[1][0] : '' };
            },
            // the three numbers that earned it
            wrTypeWhy(id, v, D, F) {
                const pct = (a, b) => `${Math.round(a / Math.max(1, b) * 100)}%`, pl = (n, w) => `${n} ${n === 1 ? w : w.replace(/y$/, 'ie') + 's'}`;
                const notes = (D.notes || []).slice(0, 2).map(x => String(x[0] || x).toLowerCase());
                const topBean = D.topCoffees && D.topCoffees[0];
                const W = {
                    origin: [`${pl(v.countries, 'country')}`, `${pl(v.coffees, 'different coffee')}`, F && F.continents.length > 1 ? `${F.continents.length} continents` : v.coffees >= 6 ? `a new bag every ${Math.max(1, Math.round(365 / v.coffees))} days` : ''],
                    science: [`${v.changes} grind changes`, `${pct(v.changes, v.pairs)} of sessions tweaked`, D.sweet ? 'found a sweet spot' : `${pl(v.coffees, 'coffee')} dialed in`],
                    sunrise: [`${pct(v.early, v.n)} before 8 AM`, `${pl(v.early, 'early session')}`, D.days ? `${D.days} days with coffee` : ''],
                    owl: [`${pct(v.late, v.n)} after 6 PM`, `${pl(v.late, 'late session')}`, D.days ? `${D.days} days with coffee` : ''],
                    fruit: [v.acid !== null ? `acidity ${this.fmtNum(v.acid, 1)} vs body ${this.fmtNum(v.body, 1)}` : 'bright cups', notes.length ? `tasted ${notes.join(', ')}` : '', `${pl(v.coffees, 'coffee')}`],
                    cocoa: [v.body !== null ? `body ${this.fmtNum(v.body, 1)} vs acidity ${this.fmtNum(v.acid, 1)}` : 'rich cups', notes.length ? `tasted ${notes.join(', ')}` : '', `${pl(v.coffees, 'coffee')}`],
                    loyal: [topBean ? `${pct(v.top, v.cof)} on ${topBean.name}` : `${pct(v.top, v.cof)} on one coffee`, `${pl(v.top, 'session')} of it`, `${pl(v.coffees, 'coffee')} in all`],
                    hopper: [`${v.methods} methods`, (D.methods || []).slice(0, 3).map(m => m[0]).join(', '), `${pl(v.n, 'session')}`],
                    cafe: [`${pl(v.cafe, 'café drink')}`, D.cafe && D.cafe[0] ? `mostly ${String(D.cafe[0][0]).toLowerCase()}s` : '', `${pct(v.cafe, v.n)} of the year`],
                    leaf: [`${pl(v.tea, 'tea session')}`, D.tea && D.tea.type ? `favorite: ${String(D.tea.type).toLowerCase()}` : D.tea && D.tea.teas > 1 ? `${pl(D.tea.teas, 'tea')}` : '', D.tea && D.tea.steeps > v.tea ? `${D.tea.steeps} steeps` : `${pct(v.tea, v.n)} of the year`],
                    easy: [`${pl(v.n, 'session')}`, D.best ? `best cup ${this.fmtNum(D.best.rating)}★` : '', D.days ? `${pl(D.days, 'day')} with coffee` : '']
                };
                return (W[id] || []).filter(Boolean).slice(0, 3);
            },
            // how many of each type on Dialed In (your own from your own numbers; everyone else's without names)
            wrTypeMix(K, mineId) {
                const m = new Map(); let mineSeen = false;
                (K && K.types || []).forEach(v => { const t = v.me && mineId ? { id: mineId } : this.wrTypeOf(v); if (v.me) mineSeen = true; if (t) m.set(t.id, (m.get(t.id) || 0) + 1); });
                if (!mineSeen && mineId) m.set(mineId, (m.get(mineId) || 0) + 1);
                return m;
            },
            wrTypeSlide(D, T, v, F, mix, o = {}) {
                const t = this.WR_TYPES[T.id]; if (!t) return null;
                const esc = v2 => this.esc(v2), c = t.col, mixc = (a, b, k) => this.hexMix(a, b, k);
                const why = this.wrTypeWhy(T.id, v, D, F);
                const same = mix ? mix.get(T.id) || 0 : 0, total = mix ? [...mix.values()].reduce((s, x) => s + x, 0) : 0;
                const rare = total >= 3 ? (same <= 1 ? `The only one on Dialed In` : `1 of ${same} on Dialed In`) : '';
                const also = T.second && this.WR_TYPES[T.second] ? `with ${this.WR_TYPES[T.second].also.replace(/^an? /, /^[AEIOU]/.test(this.WR_TYPES[T.second].name.replace(/^The /, '')) ? 'an ' : 'a ')} streak` : '';
                const no = Object.keys(this.WR_TYPES).indexOf(T.id) + 1;
                return {
                    theme: 'type', dur: 12000, pal: [mixc(c, '#000000', 0.62), mixc(c, '#ffffff', 0.25), mixc(c, '#000000', 0.78), c, '#FFFFFF'],
                    share: () => this.wrShareType(D, T, why, rare),
                    html: `<div class="wr-k wr-in" style="--d:0">${esc(o.you ? 'Your' : `${D.user}'s`)} ${D.year} ${D.teaOnly ? 'tea' : 'coffee'} type</div>
                        <div class="wr-card" style="--tc:${c};--tc2:${mixc(c, '#000000', 0.45)};--tc3:${mixc(c, '#ffffff', 0.45)}">
                            <div class="wr-card-sheen"></div>
                            <div class="wr-card-top"><span>No. ${String(no).padStart(2, '0')}</span><span>Dialed In · ${D.year}</span></div>
                            <div class="wr-card-em"><svg class="icon"><use href="#${t.icon}"/></svg></div>
                            <div class="wr-type-name">${esc(t.name)}</div>
                            <div class="wr-card-line">${esc(t.line)}</div>
                            ${also ? `<div class="wr-card-also">${esc(also)}</div>` : ''}
                            <div class="wr-card-why">${why.map((w, i) => `<span style="--d:${i}">${esc(w)}</span>`).join('')}</div>
                            ${rare ? `<div class="wr-card-rare">${esc(rare)}</div>` : ''}
                        </div>
                        ${o.share ? this.wrShareBtn(6) : ''}`
                };
            },
            // the crew's types side by side
            wrCrewTypesSlide(G, people) {
                if (people.length < 2) return null;
                const esc = v => this.esc(v);
                const rows = people.map(([name, T], i) => { const t = this.WR_TYPES[T.id]; return `<div class="wr-ct wr-in" style="--d:${i + 1};--tc:${t.col}"><b style="background:${esc(this.getUserColor(name))}">${esc(this.feedInitial(name))}</b><span class="nm">${esc(name)}</span><span class="ty"><svg class="icon"><use href="#${t.icon}"/></svg>${esc(t.name.replace(/^The /, ''))}</span></div>`; }).join('');
                return { theme: 'crew', dur: 8000, bg: `linear-gradient(160deg, ${people.slice(0, 3).map(([n]) => this.getUserColor(n)).join(', ')})`, html: `<div class="wr-k wr-in" style="--d:0">${G ? esc(G) : 'The crew'}, by type</div><div class="wr-cts">${rows}</div>` };
            },
            // everyone's mix
            wrTypeMixSlide(mix, mineId) {
                const rows = [...mix.entries()].sort((a, b) => b[1] - a[1]);
                const total = rows.reduce((s, x) => s + x[1], 0); if (total < 3 || rows.length < 2) return null;
                const esc = v => this.esc(v), max = rows[0][1];
                const html = rows.slice(0, 7).map(([id, n], i) => { const t = this.WR_TYPES[id]; return `<div class="wr-tmix wr-in${id === mineId ? ' me' : ''}" style="--d:${i + 1};--tc:${t.col}"><svg class="icon"><use href="#${t.icon}"/></svg><span class="nm">${esc(t.name.replace(/^The /, ''))}${id === mineId ? ' <em>you</em>' : ''}</span><span class="n">${n}</span><span class="track"><span class="fill" style="width:${(n / max * 100).toFixed(1)}%;--d:${i}"></span></span></div>`; }).join('');
                return { theme: 'night', dur: 8500, html: `<div class="wr-k wr-in" style="--d:0">Dialed In, by type</div><div class="wr-p wr-in" style="--d:1;margin-top:6px"><b>${total}</b> people, <b>${rows.length}</b> kinds of coffee drinker.</div><div class="wr-tmixes">${html}</div>` };
            },

            // ---- share pictures (story size)
            wrShareBtn(d) { return `<div class="wr-actions wr-in wr-share1" style="--d:${d}"><button type="button" onclick="app.wrShareNow()"><svg class="icon"><use href="#i-share-2"/></svg>Share</button></div>`; },
            async wrShareNow() {
                const W = this._wr; if (!W) return;
                const s = W.slides[W.i]; if (!s || !s.share) return;
                try { const cv = await s.share(); if (cv) await this.wrShareCanvas(cv, `dialed-in-${W.D.year}-${s.theme}.png`, `${W.D.user}'s ${W.D.year} in coffee`); } catch (e) { /* nothing to share */ }
            },
            async wrShareCanvas(canvas, name, title) {
                const blob = await new Promise(r => canvas.toBlob(r, 'image/png')); if (!blob) return;
                const file = new File([blob], name, { type: 'image/png' });
                try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title }); return; } } catch (err) { if (err && err.name === 'AbortError') return; }
                const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
            },
            wrCanvas(pal) {
                const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1920;
                const ctx = cv.getContext('2d'); if (!ctx) return null;
                ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, 1080, 1920);
                [[180, 260, 900, pal[1], 0.75], [980, 1500, 1000, pal[3], 0.55], [200, 1800, 800, pal[2], 0.6]].forEach(([x, y, r, c, a]) => {
                    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, this.hexToRgba(c, a)); g.addColorStop(1, this.hexToRgba(c, 0));
                    ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
                });
                return { cv, ctx, font: (w, s) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif` };
            },
            async wrIconImage(id, color, size) {
                const sym = document.getElementById(id); if (!sym) return null;
                const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${sym.getAttribute('viewBox') || '0 0 24 24'}" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" color="${color}">${sym.innerHTML}</svg>`;
                return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; });
            },
            async wrShareGlobe(D, list, G) {
                const pal = this.wrPalette({ theme: 'world' }, D), C = this.wrCanvas(pal); if (!C) return null;
                const { cv, ctx, font } = C, ink = '#EAF3FF';
                ctx.fillStyle = 'rgba(234,243,255,0.8)'; ctx.font = font(800, 46); ctx.fillText(`${D.user}'s ${D.teaOnly ? 'tea' : 'coffee'} world · ${D.year}`, 90, 190);
                ctx.fillStyle = ink; ctx.font = font(900, 220); ctx.fillText(String(list.length), 80, 400);
                ctx.font = font(850, 64); ctx.fillText(list.length === 1 ? 'country' : 'countries', 90, 480);
                const S = 980, g = document.createElement('canvas'); g.width = g.height = S; const gx = g.getContext('2d');
                const fills = new Map(); list.forEach(c => fills.set(c.code, [G.accent, 1, '']));
                this.wrGlobePaint(gx, S, { lon: this.wrGlobeAim(list), tilt: 0.14, fills, land: G.land, ocean: G.ocean, glow: G.glow });
                ctx.drawImage(g, 50, 540);
                ctx.font = font(800, 44);
                list.slice(0, 6).forEach((c, i) => { const x = i % 2 ? 560 : 90, y = 1600 + Math.floor(i / 2) * 76; ctx.fillStyle = ink; ctx.fillText(this.fitText(ctx, this.coffeeCountryName(c.code), 330), x, y); ctx.fillStyle = 'rgba(234,243,255,0.6)'; ctx.fillText(String(c.n), x + 360, y); });
                ctx.fillStyle = 'rgba(234,243,255,0.75)'; ctx.font = font(750, 36); ctx.fillText('Logged with Dialed In', 90, 1850);
                return cv;
            },
            async wrShareType(D, T, why, rare) {
                const t = this.WR_TYPES[T.id], c = t.col, mix = (a, b, k) => this.hexMix(a, b, k);
                const C = this.wrCanvas([mix(c, '#000000', 0.62), mix(c, '#ffffff', 0.25), mix(c, '#000000', 0.78), c]); if (!C) return null;
                const { cv, ctx, font } = C;
                ctx.fillStyle = 'rgba(255,255,255,0.82)'; ctx.font = font(800, 46); ctx.fillText(`${D.user}'s ${D.year} ${D.teaOnly ? 'tea' : 'coffee'} type`, 90, 200);
                // the card
                const x = 90, y = 300, w = 900, h = 1380;
                ctx.save(); this.roundRect(ctx, x, y, w, h, 64); ctx.clip();
                const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, mix(c, '#ffffff', 0.25)); g.addColorStop(0.55, c); g.addColorStop(1, mix(c, '#000000', 0.45));
                ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
                const sh = ctx.createLinearGradient(x, y, x + w, y + h * 0.6); sh.addColorStop(0.3, 'rgba(255,255,255,0)'); sh.addColorStop(0.45, 'rgba(255,255,255,0.22)'); sh.addColorStop(0.6, 'rgba(255,255,255,0)');
                ctx.fillStyle = sh; ctx.fillRect(x, y, w, h);
                ctx.restore();
                ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 3; this.roundRect(ctx, x, y, w, h, 64); ctx.stroke();
                ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = font(800, 34);
                ctx.fillText(`No. ${String(Object.keys(this.WR_TYPES).indexOf(T.id) + 1).padStart(2, '0')}`, x + 60, y + 90);
                const yr = `Dialed In · ${D.year}`; ctx.fillText(yr, x + w - 60 - ctx.measureText(yr).width, y + 90);
                ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.beginPath(); ctx.arc(x + w / 2, y + 380, 170, 0, Math.PI * 2); ctx.fill();
                const im = await this.wrIconImage(t.icon, '#ffffff', 200); if (im) ctx.drawImage(im, x + w / 2 - 100, y + 280, 200, 200);
                ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
                let fs = 96; ctx.font = font(900, fs); while (ctx.measureText(t.name).width > w - 100 && fs > 60) { fs -= 4; ctx.font = font(900, fs); }
                ctx.fillText(t.name, x + w / 2, y + 700);
                ctx.font = font(700, 44); ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fillText(this.fitText(ctx, t.line, w - 120), x + w / 2, y + 790);
                ctx.font = font(800, 46); ctx.fillStyle = '#ffffff';
                why.forEach((wl, i) => { ctx.fillStyle = 'rgba(255,255,255,0.16)'; this.roundRect(ctx, x + 80, y + 870 + i * 120, w - 160, 92, 46); ctx.fill(); ctx.fillStyle = '#ffffff'; ctx.fillText(this.fitText(ctx, wl, w - 220), x + w / 2, y + 932 + i * 120); });
                if (rare) { ctx.font = font(800, 38); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(rare, x + w / 2, y + h - 70); }
                ctx.textAlign = 'left';
                ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = font(750, 36); ctx.fillText('Logged with Dialed In', 90, 1850);
                return cv;
            },

