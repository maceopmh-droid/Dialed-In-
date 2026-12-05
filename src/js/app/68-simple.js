            // ===================== v21.14: Simple mode for the Log =====================
            // Maceo, Dec 5, passing on a member's ask: "a simple mode where its super straight foward, not for coffee nerds, just
            // for somone with a brevel or instant, or buying a coffee, quick easy social media review". A switch at the top of
            // every Log, Simple | Detailed. Simple asks only what you had (the methods as tiles, Café first), a photo, stars, a few
            // words to tap and your own words; everything else is hidden, not cleared. The mode sticks per person: what they last
            // picked on this phone, else how their last session was logged (on another phone), else Detailed. Sign-up asks which
            // they'd like (wlLogMode); people who were here before see a small "Try Simple mode" bubble the next time they log,
            // once. A simple session is saved with simple: true (kept in the server's extras): the coach never treats it as a
            // best shot, and its page has no advice or comparison (there are no numbers to steer by).
            LOG_MODE_KEY: 'dialed_log_mode',
            SIMPLE_HINT_KEY: 'dialed_simple_hint',
            SIMPLE_FIRST: ['Café', 'Espresso', 'Instant'],
            SIMPLE_WORDS: {
                coffee: ['Smooth', 'Sweet', 'Strong', 'Creamy', 'Chocolatey', 'Nutty', 'Fruity', 'Bitter', 'Sour', 'Watery'],
                tea: ['Smooth', 'Sweet', 'Floral', 'Fruity', 'Grassy', 'Malty', 'Earthy', 'Smoky', 'Bitter', 'Weak']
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
                const lbl = document.getElementById('notes-label'); if (lbl) lbl.textContent = simple ? 'What did you think?' : 'Observations';
                const pl = document.querySelector('#brew-modal .photo-label'); if (pl) pl.textContent = simple ? 'Photo' : 'Session photo (optional)';
                if (form && form.notes) form.notes.placeholder = simple ? 'Tell your friends about it' : '';
                if (remember) { this.rememberLogMode(simple ? 'simple' : 'detailed'); this.closeSimpleHint(); }
                if (simple) this.paintSimple();
                else { const f = this.getBrewForm(); if (f && f.method) this.paintMethodFields(f.method.value); if (this.renderNotePicker) this.renderNotePicker(); }
            },
            paintSimple() { this.paintSimpleMethods(); this.paintSimpleStars(); this.paintSimpleWords(); },
            simpleMethodLabel(m) { return m === 'OXO Rapid Brewer' ? 'OXO' : this.methodMenuLabel(m); },
            paintSimpleMethods() {
                const box = document.getElementById('simple-methods'), form = this.getBrewForm(); if (!box || !form) return;
                const opts = [...form.method.options].map(o => o.value).filter(Boolean);
                const list = [...this.SIMPLE_FIRST.filter(m => opts.includes(m)), ...opts.filter(m => !this.SIMPLE_FIRST.includes(m))];
                const cur = form.method.value;
                box.innerHTML = list.map(m => `<button type="button" class="sm-method${/^\S{9,}$/.test(this.simpleMethodLabel(m)) ? ' tight' : ''}" role="radio" aria-checked="${m === cur}" data-m="${this.esc(m)}" onclick="app.simpleMethod(this.getAttribute('data-m'))"><svg class="icon" aria-hidden="true"><use href="${this.methodIconUse(m)}"/></svg><span>${this.esc(this.simpleMethodLabel(m))}</span></button>`).join('');
            },
            simpleMethod(m) {
                const form = this.getBrewForm(); if (!form || ![...form.method.options].some(o => o.value === m)) return;
                if (form.method.value !== m) { form.method.value = m; this.onMethodChange(m); }
                const box = document.getElementById('simple-methods'); if (box) box.classList.remove('sm-ask');
                this.paintSimpleMethods();
            },
            paintSimpleStars() {
                const box = document.getElementById('simple-stars'), form = this.getBrewForm(); if (!box || !form) return;
                const r = this.normalizeRating(form.rating.value);
                box.innerHTML = [1, 2, 3, 4, 5].map(i => `<button type="button" class="sm-star${i <= r ? ' on' : i - 0.5 === r ? ' half' : ''}" aria-label="${i} star${i > 1 ? 's' : ''}" aria-pressed="${i <= r}" onclick="app.simpleStar(${i})"><svg class="icon" aria-hidden="true"><use href="#i-star"/></svg></button>`).join('');
            },
            simpleStar(i) {
                const form = this.getBrewForm(); if (!form) return;
                const v = this.normalizeRating(form.rating.value) === i ? 0 : i;   // (the same star again takes it off)
                form.rating.value = v; this.updateRatingDisplay(v); this.paintSimpleStars();
            },
            paintSimpleWords() {
                const box = document.getElementById('simple-words'); if (!box) return;
                const picked = new Set((this.selFlavors || []).map(n => String(n).toLowerCase()));
                box.innerHTML = this.SIMPLE_WORDS[this.logKind === 'tea' ? 'tea' : 'coffee'].map(w => `<button type="button" class="sm-word" aria-pressed="${picked.has(w.toLowerCase())}" data-w="${w}" onclick="app.simpleWord(this.getAttribute('data-w'))">${w}</button>`).join('');
            },
            simpleWord(w) {
                this.selFlavors = this.selFlavors || [];
                const i = this.selFlavors.findIndex(n => String(n).toLowerCase() === String(w).toLowerCase());
                if (i >= 0) this.selFlavors.splice(i, 1); else this.selFlavors.push(w);
                this.paintSimpleWords();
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
                box.innerHTML = `<b>Try Simple mode</b><p>Just a photo, stars and a few words. Good for cafés, instant and quick cups.</p>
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
                        ${opt('simple', 'Simple', 'A photo, stars and a few words. For cafés, instant and quick cups.', '#i-camera')}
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

