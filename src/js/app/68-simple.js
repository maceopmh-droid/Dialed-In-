            // ===================== v21.14: Simple mode for the Log =====================
            // Maceo, Dec 5, passing on a member's ask: "a simple mode where its super straight foward, not for coffee nerds, just
            // for somone with a brevel or instant, or buying a coffee, quick easy social media review". Then, on the first
            // screenshots: "i still want the shape and the flavor wheal, but maybe a simplified wheel and keep the slider for the
            // stars" and "have options for type of coffees from a cafe get rif of like the oxo and phin here".
            // A switch at the top of every Log, Simple | Detailed. Simple asks what you had (a few everyday methods as tiles,
            // Café first, with what you ordered), a photo, the taste shape and its sliders, a simpler wheel (its families, then
            // a few plain notes each, no strength dots), your words and the rating slider. The timer, grind, roast date, recipe
            // numbers, gear and favorite-recipe switch are hidden, not cleared. The mode sticks per person: what they last
            // picked on this phone, else how their last session was logged (on another phone), else Detailed. Sign-up asks which
            // they'd like (wlLogMode); people who were here before see a small "Try Simple mode" bubble the next time they log,
            // once. A simple session is saved with simple: true (kept in the server's extras): the coach never treats it as a
            // best shot, and its page has no next-shot advice or comparison (there are no numbers to steer by).
            LOG_MODE_KEY: 'dialed_log_mode',
            SIMPLE_HINT_KEY: 'dialed_simple_hint',
            SIMPLE_METHODS: ['Café', 'Espresso', 'Instant', 'Pour Over', 'French Press', 'Cold Brew'],   // (the rest stay in Detailed)
            // Simple's wheel: a few everyday notes per family (all on the full wheel, so they keep its colors and count the same)
            SIMPLE_NOTES: {
                coffee: { 'Fruity': ['Berry', 'Citrus', 'Cherry', 'Apple', 'Tropical', 'Raisin'], 'Floral': ['Jasmine', 'Rose', 'Black tea'],
                    'Sweet': ['Caramel', 'Honey', 'Brown sugar', 'Vanilla', 'Toffee'], 'Nutty & cocoa': ['Milk chocolate', 'Dark chocolate', 'Hazelnut', 'Almond', 'Peanut'],
                    'Spice': ['Cinnamon', 'Clove', 'Black pepper'], 'Roasted & earthy': ['Toast', 'Smoke', 'Earthy'], 'Fermented': ['Red wine', 'Rum', 'Boozy'],
                    'Tastes off': ['Sour', 'Bitter', 'Burnt', 'Thin', 'Flat'] },
                tea: { 'Floral': ['Jasmine', 'Rose', 'Orchid'], 'Fruity': ['Peach', 'Lemon', 'Apple', 'Lychee'], 'Vegetal': ['Fresh grass', 'Seaweed', 'Hay'],
                    'Sweet': ['Honey', 'Malt', 'Caramel', 'Vanilla'], 'Nutty & toasty': ['Chestnut', 'Toasted rice', 'Biscuit'], 'Spice & wood': ['Cinnamon', 'Ginger', 'Cedar'],
                    'Earthy & smoky': ['Wet earth', 'Smoky', 'Mushroom'], 'Herbal': ['Peppermint', 'Chamomile', 'Hibiscus'], 'Tastes off': ['Bitter', 'Drying', 'Watery', 'Flat'] }
            },
            logModeMap() {
                try { const m = JSON.parse(safeGet(this.LOG_MODE_KEY) || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; }
            },
            rememberLogMode(mode, who = this.user) {
                if (!who || (mode !== 'simple' && mode !== 'detailed')) return;
                const m = this.logModeMap(); m[String(who)] = mode; safeSet(this.LOG_MODE_KEY, JSON.stringify(m));
            },
            logModeFor(who = this.user) {
                const m = this.logModeMap()[String(who || '')];
                if (m === 'simple' || m === 'detailed') return m;
                let last = null;
                this.brews.forEach(b => { if (this.getBrewOwner(b) === who && (!last || this.toTime(b.date) > this.toTime(last.date))) last = b; });
                return last && last.simple ? 'simple' : 'detailed';
            },
            // a session with nothing to steer by: logged in Simple, or a method with no numbers (Café)
            isPlainBrew(b) { return !!(b && (b.simple || (!this.isTeaBrew(b) && this.methodProfile(b.method).noNumbers))); },

            // the Log has opened (new, a clone, a draft, an edit): its mode. An edit or a draft keeps its own; a Shot Logger shot
            // is Detailed; anything else is this person's mode. Simple picks the method you last had on this coffee for you.
            applyLogMode(src) {
                const form = this.getBrewForm(); if (!form) return;
                const editing = !!form.elements.id.value;
                const mode = src && typeof src.simple === 'boolean' ? (src.simple ? 'simple' : 'detailed')
                    : editing ? (src && src.simple ? 'simple' : 'detailed') : this.logModeFor();
                this.simpleFam = null;
                this.setLogMode(mode, false);
                if (mode === 'simple' && !editing && !form.method.value) {
                    const opts = [...form.method.options].map(o => o.value);
                    let last = null;
                    (this.detailBrews || []).forEach(b => { if (this.getBrewOwner(b) === this.user && opts.includes(b.method) && (!last || this.toTime(b.date) > this.toTime(last.date))) last = b; });
                    if (last) this.simpleMethod(last.method);
                }
                this.maybeSimpleHint(editing);
            },
            setLogMode(mode, remember = true) {
                const simple = mode === 'simple';
                this.logSimple = simple;
                const modal = document.getElementById('brew-modal'), form = this.getBrewForm();
                if (modal) modal.classList.toggle('is-simple', simple);
                document.querySelectorAll('#log-mode [data-mode]').forEach(b => b.setAttribute('aria-checked', String(b.getAttribute('data-mode') === (simple ? 'simple' : 'detailed'))));
                if (form) form.noValidate = simple;   // (hidden boxes aren't asked for; Save checks what Simple asks)
                const say = (id, a, b) => { const el = document.getElementById(id); if (el) el.textContent = simple ? a : b; };
                say('notes-label', 'What did you think?', 'Observations');
                say('notes-help', 'Tap a family, then what you tasted.', 'Family, then group, then the exact note. Tap the dots for how strong it was.');
                const pl = document.querySelector('#brew-modal .photo-label'); if (pl) pl.textContent = simple ? 'Photo' : 'Session photo (optional)';
                if (form && form.notes) form.notes.placeholder = simple ? 'Tell your friends about it' : '';
                if (remember) { this.rememberLogMode(simple ? 'simple' : 'detailed'); this.closeSimpleHint(); }
                if (simple) this.paintSimpleMethods();
                else if (form && form.method) this.paintMethodFields(form.method.value);
                this.wheelFam = null; this.wheelGroup = null;
                if (this.renderNotePicker) this.renderNotePicker();
            },

            // ---- what you had: everyday methods as tiles (and the one you're on, if it isn't one of them); Café: what you ordered
            paintSimpleMethods() {
                const box = document.getElementById('simple-methods'), form = this.getBrewForm(); if (!box || !form) return;
                const opts = [...form.method.options].map(o => o.value).filter(Boolean), cur = form.method.value;
                const list = this.logKind === 'tea' ? opts : [...this.SIMPLE_METHODS.filter(m => opts.includes(m)), ...(cur && !this.SIMPLE_METHODS.includes(cur) ? [cur] : [])];
                box.innerHTML = list.map(m => `<button type="button" class="sm-method" role="radio" aria-checked="${m === cur}" data-m="${this.esc(m)}" onclick="app.simpleMethod(this.getAttribute('data-m'))"><svg class="icon" aria-hidden="true"><use href="${this.methodIconUse(m)}"/></svg><span>${this.esc(this.methodMenuLabel(m))}</span></button>`).join('');
                const kinds = document.getElementById('simple-kinds'), drinks = cur === 'Café' ? (METHOD_KINDS['Café'] || []) : [];
                if (kinds) {
                    const sub = (this.methodExtras || {}).sub || '';
                    kinds.hidden = !drinks.length;
                    kinds.innerHTML = drinks.length ? `<label>What did you get?</label><div class="sm-kind-row">${drinks.map(k => `<button type="button" class="sm-kind" aria-pressed="${k === sub}" data-k="${this.esc(k)}" onclick="app.simpleKind(this.getAttribute('data-k'))">${this.esc(k)}</button>`).join('')}</div>` : '';
                }
            },
            simpleMethod(m) {
                const form = this.getBrewForm(); if (!form || ![...form.method.options].some(o => o.value === m)) return;
                if (form.method.value !== m) { form.method.value = m; this.onMethodChange(m); }
                const box = document.getElementById('simple-methods'); if (box) box.classList.remove('sm-ask');
                this.paintSimpleMethods();
            },
            simpleKind(k) {
                this.methodExtras = this.methodExtras || {};
                this.methodExtras.sub = this.methodExtras.sub === k ? '' : k;   // (tap it again to take it off)
                const sel = document.querySelector('#method-extras select[name=sub]'); if (sel) sel.value = this.methodExtras.sub;
                this.paintSimpleMethods();
            },

            // ---- Simple's wheel: the families; tap one for a few notes; picked notes without strength dots
            renderSimpleNotes() {
                const wheel = document.getElementById('note-wheel'); if (!wheel) return;
                const lk = this.logKind === 'tea' ? 'tea' : 'coffee', WH = this.wheelFor(lk), counts = {};
                this.selFlavors.forEach(n => { const at = this.noteLocate(n, lk); if (at && at.wheel === lk) counts[at.f] = (counts[at.f] || 0) + 1; });
                const pick = this.simpleFam != null && WH[this.simpleFam] ? this.simpleFam : null;
                wheel.innerHTML = this.wheelSvg({ fam: null, interactive: true, counts, wheel: WH, pick, famAct: i => `app.simpleFamily(${i}, event)` });
                const tray = document.getElementById('note-tray');
                if (tray) {
                    if (pick == null) tray.innerHTML = '';
                    else {
                        const fam = WH[pick], notes = (this.SIMPLE_NOTES[lk] || {})[fam.fam] || fam.groups.map(g => g[1][0]);
                        tray.innerHTML = `<div class="note-group">${this.esc(fam.fam)}</div><div class="note-chips">${notes.map(nm => `<button type="button" class="note-chip" aria-pressed="${this.selFlavors.includes(nm)}" onclick="app.pickNote('${app.escJs(nm)}', event)">${this.esc(nm)}</button>`).join('')}</div>`;
                    }
                }
                const picked = document.getElementById('note-picked');
                if (picked) picked.innerHTML = this.selFlavors.length ? `<div class="note-group">Your notes</div><div class="note-picked">${this.selFlavors.map(nm => {
                    const at = this.noteLocate(nm, lk), color = at ? at.color : 'var(--text-muted)';
                    return `<span class="pick fam-pick" style="--fc:${color};${this.famVars(/^#/.test(color) ? color : '#7D8984')}"><i class="pick-dot"></i>${this.esc(nm)}<button type="button" class="x" onclick="app.pickNote('${app.escJs(nm)}', event)" aria-label="Remove ${this.esc(nm)}">×</button></span>`;
                }).join('')}</div>` : '';
            },
            simpleFamily(i, event) {
                if (event) event.stopPropagation();
                this.simpleFam = this.simpleFam === i ? null : i;
                this.renderNotePicker();
            },

            // Save in Simple: the one thing it asks is what you had
            simpleReady(form) {
                if (!this.logSimple || (form && form.method && form.method.value)) return true;
                const box = document.getElementById('simple-methods');
                if (box) { box.classList.remove('sm-ask'); void box.offsetWidth; box.classList.add('sm-ask'); box.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
                this.showToast(this.logKind === 'tea' ? 'Pick how you made it.' : 'Pick what you had.');
                return false;
            },

            // ---- the one-time bubble for people who were here before simple mode
            maybeSimpleHint(editing) {
                const box = document.getElementById('simple-hint'); if (!box) return;
                box.hidden = true;
                if (editing || this.logSimple || safeGet(this.SIMPLE_HINT_KEY) || this.logModeMap()[String(this.user || '')] || !this.user) return;
                if (typeof window !== 'undefined' && (window.__storeShots || window.__tapProbe)) return;   // (the simulator's screenshot and tap runs)
                safeSet(this.SIMPLE_HINT_KEY, String(Date.now()));   // shown once, whatever they answer
                box.innerHTML = `<b>Try Simple mode</b><p>Fewer boxes: what you had, a photo, how it tasted and a rating. Good for cafés, instant and quick cups.</p>
                    <div class="sh-actions"><button type="button" class="btn-primary sh-try" onclick="app.simpleHintTry()">Try it</button><button type="button" class="sh-later" onclick="app.closeSimpleHint()">Not now</button></div>`;
                box.hidden = false;
            },
            simpleHintTry() { this.setLogMode('simple'); },
            closeSimpleHint() { const box = document.getElementById('simple-hint'); if (box) box.hidden = true; },

            // ---- sign-up: Simple or Detailed (wl step 'logmode', after the name)
            wlLogModeHtml(s) {
                const pick = s.logMode || '', esc = v => this.esc(v);
                const opt = (k, title, line, icon) => `<button type="button" class="wl-mode${pick === k ? ' on' : ''}" role="radio" aria-checked="${pick === k}" data-k="${k}" onclick="app.wlLogMode(this.getAttribute('data-k'))">
                    <span class="wl-mode-ic"><svg class="icon" aria-hidden="true"><use href="${icon}"/></svg></span><span class="wl-mode-t"><b>${esc(title)}</b><small>${esc(line)}</small></span></button>`;
                return `<div class="wl-step wl-logmode">
                    ${this.wlTop(2, 'name')}
                    <h2 class="wl-h2">How do you want to log?</h2>
                    <p class="wl-sub">You can switch any time at the top of the Log.</p>
                    <div class="wl-modes" role="radiogroup" aria-label="How you want to log">
                        ${opt('simple', 'Simple', 'What you had, a photo, how it tasted and a rating. For cafés, instant and quick cups.', '#i-camera')}
                        ${opt('detailed', 'Detailed', 'Grind, dose, time and taste, with a coach that tells you what to change next.', '#i-target')}
                    </div>
                    <div class="wl-actions"><button type="button" class="btn-primary wl-main" id="wl-mode-next" onclick="app.wlGo('gear')"${pick ? '' : ' disabled'}>Continue</button></div>
                </div>`;
            },
            wlLogMode(k) {
                const s = this.wl; if (!s || (k !== 'simple' && k !== 'detailed')) return;
                s.logMode = k;
                document.querySelectorAll('.wl-mode').forEach(b => { const on = b.getAttribute('data-k') === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
                const next = document.getElementById('wl-mode-next'); if (next) next.disabled = false;
            },

