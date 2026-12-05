/* Barb Finder — original concept: Sophie "Shinko to Kuma".
 * Revised: explicit village context, outgoing command filtering,
 * LA pagination, scoped cache, error reporting, and live pink map highlights.
 * Read-only game requests; rally bookmarklet fills fields only.
 */
(function () {
    'use strict';
    const VERSION = '4.0-highlight';
    console.info('[Barb Finder] Version:', VERSION);
    const gd = window.game_data;
    const $ = window.jQuery;
    if (!gd || !$ || !gd.village) return alert('Open Tribal Wars first.');
    const urlFor = (screen, params = {}) => {
        const u = new URL(gd.link_base_pure + screen, location.href);
        u.searchParams.set('village', gd.village.id);
        Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
        return u.href;
    };
    if (new URL(location.href).searchParams.get('screen') !== 'map') {
        location.assign(urlFor('map'));
        return;
    }
    const scope = gd.world + ':' + gd.player.id;
    const excludedKey = 'barbFinderLossCoords:' + scope;
    const cacheKey = 'barbFinderVillageCache:' + gd.world;
    const initialExcluded = '459|553 454|546 457|560 441|547 446|553 451|557 446|551 462|568 443|551 462|567 438|549 465|570 441|554 449|562 450|566 447|567 452|570 458|573 465|578 435|559 440|563 439|561 452|576 444|582 453|587';
    const norm = text => [...new Set((String(text || '').match(/\b\d{1,3}\|\d{1,3}\b/g) || []).map(c => c.split('|').map(n => n.padStart(3, '0')).join('|')))];
    const home = [Number(gd.village.x), Number(gd.village.y)];
    const distance = c => { const [x,y] = c.split('|').map(Number); return Math.hypot(x-home[0], y-home[1]); };
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const store = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { console.warn('[Barb Finder] Storage:', e); } };
    const load = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
    let villages = [], byId = new Map(), found = [], busy = false;
    $('#barbScript').remove();
    const panel = $(`
      <div id="barbScript" style="background:#36393f;color:#ffffdf;padding:12px;text-align:center;border:1px solid #3e4147">
        <h2 style="color:#ffffdf">Barb finder v4.0</h2>
        <textarea id="script" rows="5" readonly style="width:95%;max-width:550px;resize:vertical;display:none" placeholder="Rally script"></textarea>
        <div style="margin:8px 0">
          <input id="inner" type="number" min="0" value="0" style="width:100px" placeholder="Inner radius">
          <input id="outer" type="number" min="0" step="any" style="width:100px" placeholder="Outer radius">
        </div>
        <label for="barbExcluded">Manual / loss exclusion list</label><br>
        <textarea id="barbExcluded" rows="4" style="width:95%;max-width:550px"></textarea>
        <p id="barbExcludedStatus"></p>
        <p id="barbHighlightStatus" style="color:#ff99ff;overflow-wrap:anywhere" role="status">Pink map highlights (#FF00FF): checked on each search.</p>
        <button type="button" class="btn" id="findCoords" disabled>Find barbs</button>
        <button type="button" class="btn" id="compareCoordsBtn" style="display:none">Remove LA barbs</button>
        <button type="button" class="btn" id="removeAllLA" style="display:none">Remove all LA listed</button>
        <p style="font-size:11px">Remove LA barbs: current village outgoing attacks (including LA).<br>Remove all LA listed: all villages shown in Loot Assistant.</p>
        <p id="barbStatus" role="status">Loading village data...</p>
        <div id="coords" style="overflow-wrap:anywhere;text-align:left"></div>
        <p style="font-size:11px">Original creator: Sophie “Shinko to Kuma”</p>
      </div>`);
    const mount = $('#minimap_whole');
    if (mount.length) mount.before(panel); else $('#content_value').prepend(panel);
    const el = id => panel.find('#' + id);
    const status = (msg, error = false) => el('barbStatus').text(msg).css('color', error ? '#ff9292' : '#ffffdf');
    el('barbExcluded').val(load(excludedKey) ?? initialExcluded);
    function saveExcluded() {
        const list = norm(el('barbExcluded').val());
        el('barbExcluded').val(list.join(' '));
        store(excludedKey, list.join(' '));
        el('barbExcludedStatus').text('Saved exclusions: ' + list.length);
        return new Set(list);
    }
    function clearOutput() {
        el('coords').empty();
        el('script').val('').hide();
    }
    function setBusy(value) {
        busy = value;
        ['findCoords','compareCoordsBtn','removeAllLA','inner','outer','barbExcluded'].forEach(id => el(id).prop('disabled', value));
    }
    function rallyBookmarklet(coords) {
        const key = 'barbFinderRally:' + scope + ':' + gd.village.id + ':' + coords.join(' ');
        return 'javascript:(' + function (coords, key) {
            const doc = window.main && window.main.document ? window.main.document : document;
            if (new URL(doc.URL).searchParams.get('screen') !== 'place') return alert('Use the rally point page!');
            const light = doc.querySelector('input[name="light"]');
            if (!light) return alert('Light cavalry input not found.');
            let i = Number(sessionStorage.getItem(key) || '0');
            if (!Number.isInteger(i) || i < 0 || i >= coords.length) i = 0;
            const [x,y] = coords[i].split('|');
            const form = light.form;
            if (form && form.elements.x && form.elements.y) { form.elements.x.value = x; form.elements.y.value = y; }
            const target = doc.querySelector('#place_target input:not([type="hidden"])');
            if (target) { target.value = x + '|' + y; target.dispatchEvent(new Event('input', {bubbles:true})); }
            if (!target && !(form && form.elements.x && form.elements.y)) return alert('Target input not found.');
            const spy = doc.querySelector('input[name="spy"]');
            if (spy) spy.value = 0;
            light.value = 2;
            sessionStorage.setItem(key, String(i + 1));
        }.toString() + ')(' + JSON.stringify(coords) + ',' + JSON.stringify(key) + ');void(0);';
    }
    function showResults(result, label) {
        const coords = [...new Set(result)];
        el('coords').empty().append($('<p>').text(label + ': ' + coords.length), $('<p>').text(coords.join(' ')));
        el('script').val(coords.length ? rallyBookmarklet(coords) : '').toggle(coords.length > 0);
    }
    function parseVillageData(text) {
        const rows = String(text).trim().split(/\r?\n/).map(line => line.split(','));
        const map = new Map();
        for (const row of rows) {
            if (row.length < 5 || !/^\d+$/.test(row[0]) || !/^\d{1,3}$/.test(row[2]) || !/^\d{1,3}$/.test(row[3]) || row[4] !== '0') continue;
            map.set(row[0], norm(row[2] + '|' + row[3])[0]);
        }
        return map;
    }
    async function init() {
        let text = '';
        try { const cache = JSON.parse(load(cacheKey) || 'null'); if (cache && Date.now()-cache.time < 86400000) text = cache.text; } catch (_) {}
        if (!text) { text = await $.ajax({url:'/map/village.txt', dataType:'text'}); store(cacheKey, JSON.stringify({time:Date.now(),text})); }
        byId = parseVillageData(text);
        if (!byId.size) throw new Error('No barbarian villages found in map data.');
        villages = [...new Set(byId.values())];
        saveExcluded();
        el('findCoords').prop('disabled', false);
        status('Ready: ' + villages.length + ' barbarian villages.');
    }
    // TWMap.villageColors: { "6257": [255, 0, 255], ... }
    // map/village.txt supplies the ID -> coordinate mapping for barb villages.
    // Do not persist highlights in the manual exclusion list.
    function getHighlightExclusions() {
        const colors = window.TWMap && window.TWMap.villageColors;
        if (!colors || typeof colors !== 'object' || Array.isArray(colors)) {
            throw new Error('Map highlight data is unavailable. Reload the Map page.');
        }
        const ids = new Set(), coords = new Set();
        for (const [id, rgb] of Object.entries(colors)) {
            if (!Array.isArray(rgb) || rgb.length !== 3 ||
                Number(rgb[0]) !== 255 || Number(rgb[1]) !== 0 || Number(rgb[2]) !== 255) continue;
            ids.add(String(id));
            if (byId.has(String(id))) coords.add(byId.get(String(id)));
        }
        console.log('[Barb Finder] Pink highlights:', {ids:[...ids], coords:[...coords], unmatchedIds:[...ids].filter(id => !byId.has(id))});
        return {ids, coords};
    }
    function findBarbs() {
        if (busy) return;
        found = [];
        clearOutput();
        el('compareCoordsBtn').hide();
        el('removeAllLA').hide();
        const a = Number(el('inner').val()), b = Number(el('outer').val());
        if (!String(el('outer').val()).trim() || !Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < a) return status('Enter valid radii: 0 <= inner <= outer.', true);
        try {
            const excluded = saveExcluded();
            const highlights = getHighlightExclusions();
            const inRange = villages.filter(c => distance(c) >= a && distance(c) <= b);
            const manualRemoved = inRange.filter(c => excluded.has(c));
            const highlightInRange = inRange.filter(c => highlights.coords.has(c));
            const highlightRemoved = highlightInRange.filter(c => !excluded.has(c));
            found = inRange.filter(c => !excluded.has(c) && !highlights.coords.has(c)).sort((x,y) => distance(x)-distance(y));
            el('barbExcludedStatus').text('Saved manual exclusions: ' + excluded.size + ' / Manual excluded in range: ' + manualRemoved.length);
            el('barbHighlightStatus').text('Pink highlights (#FF00FF): ' + highlights.ids.size + ' IDs / In range: ' + highlightInRange.length + ' / Additional exclusions: ' + highlightRemoved.length + (highlightInRange.length ? ' / Coordinates: ' + highlightInRange.join(' ') : ''));
            showResults(found, 'Total found');
            el('compareCoordsBtn').toggle(found.length > 0);
            el('removeAllLA').toggle(found.length > 0);
            status('v4.0 / In range: ' + inRange.length + ' / Manual excluded: ' + manualRemoved.length + ' / Highlight excluded: ' + highlightRemoved.length + ' / Remaining: ' + found.length);
            console.log('[Barb Finder] Search exclusions:', {manualRemoved, highlightInRange, highlightRemoved, remaining:found});
        } catch (e) {
            el('barbHighlightStatus').text('Highlight check failed. No search result generated.');
            console.error('[Barb Finder]', e);
            status(e.message || 'Highlight check failed.', true);
        }
    }
    async function getDoc(url) {
        const html = await $.ajax({url, dataType:'html', timeout:20000, cache:false});
        const doc = new DOMParser().parseFromString(html, 'text/html');
        if (doc.querySelector('#bot_check, #bot_check_form, #recaptcha-token, form#login_form')) throw new Error('Login or verification required.');
        return doc;
    }
    const attackSelector = '.command-attack, .command-attack-small, img[src*="/command/attack"], img[src*="/commands/attack"], [data-command-type="attack"]';
    const returnSelector = '.command-return, .command-back, img[src*="/command/return"], img[src*="/command/back"], [data-direction="back"], [data-direction="return"]';
    function targetCoords(row, allowRowText = false) {
        const links = row.querySelectorAll('a[href*="screen=info_village"], a[data-village-id]');
        for (const link of links) {
            const id = link.getAttribute('data-village-id') || new URL(link.getAttribute('href') || '', location.href).searchParams.get('id');
            if (id && byId.has(id)) return [byId.get(id)];
            const c = norm(link.textContent); if (c.length === 1) return c;
        }
        const cells = row.querySelector('.quickedit-label, .command-name, .quickedit-content');
        const fromLabel = norm(cells && cells.textContent);
        if (fromLabel.length === 1) return fromLabel;
        if (allowRowText) { const c = norm(row.textContent); if (c.length === 1) return c; }
        return [];
    }
    async function getOutgoingTargets() {
        const doc = await getDoc(urlFor('place'));
        const table = doc.querySelector('#commands_outgoings');
        if (!table) throw new Error('Outgoing command table not found. Check Rally Point HTML.');
        const rows = [...table.querySelectorAll('tr.command-row, tr[data-command-id], tr')].filter(r => r.querySelector('td') && (r.matches('.command-row, [data-command-id]') || r.querySelector('a[href*="screen=info_command"], .quickedit-label, ' + attackSelector)));
        const targets = new Set();
        let attackCount = 0, unknown = 0, unresolved = 0;
        for (const row of rows) {
            if (row.querySelector(returnSelector) || row.matches(returnSelector)) continue;
            if (!(row.querySelector(attackSelector) || row.matches(attackSelector))) {
                if (!row.querySelector('.command-support, img[src*="/command/support"]')) unknown++;
                continue;
            }
            attackCount++;
            const coords = targetCoords(row, true);
            if (!coords.length) unresolved++;
            coords.forEach(c => targets.add(c));
        }
        console.log('[Barb Finder] Outgoing:', {rows:rows.length, attackCount, unknown, unresolved, targets:[...targets]});
        if (unknown || unresolved) throw new Error('Some outgoing commands could not be classified (' + unknown + ' unknown, ' + unresolved + ' without coordinates). See console.');
        return {targets, detail: 'Outgoing attacks: ' + attackCount};
    }
    async function getLAList() {
        const first = urlFor('am_farm', {order:'distance', dir:'asc', Farm_page:'0'});
        const queue = [first], seen = new Set(), queued = new Set(['0']), targets = new Set();
        while (queue.length) {
            const url = queue.shift();
            const page = new URL(url).searchParams.get('Farm_page') || '0';
            if (seen.has(page)) continue;
            if (seen.size >= 200) throw new Error('LA pagination limit reached.');
            status('Reading Loot Assistant page ' + (Number(page)+1) + '...');
            const doc = await getDoc(url);
            const table = doc.querySelector('#plunder_list');
            if (!table) throw new Error('Loot Assistant table not found.');
            seen.add(page);
            for (const row of table.querySelectorAll('tr')) {
                const id = (row.id || '').match(/^village_(\d+)$/)?.[1];
                const cell = row.cells && row.cells[3];
                const coords = id && byId.has(id) ? [byId.get(id)] : norm(cell?.textContent || '');
                (coords.length ? coords : targetCoords(row)).forEach(c => targets.add(c));
            }
            for (const node of doc.querySelectorAll('#plunder_list_nav a[href], a[href*="Farm_page="], select[name="Farm_page"] option')) {
                const raw = node.getAttribute('href') || node.getAttribute('value');
                if (!raw) continue;
                let next;
                if (/^\d+$/.test(raw)) next = raw;
                else { const u = new URL(raw, url); if (u.origin !== location.origin || u.searchParams.get('screen') !== 'am_farm') continue; next = u.searchParams.get('Farm_page'); }
                if (next !== null && /^\d+$/.test(next) && !queued.has(next)) { queued.add(next); queue.push(urlFor('am_farm', {order:'distance',dir:'asc',Farm_page:next})); }
            }
            if (queue.length) await wait(300);
        }
        console.log('[Barb Finder] LA pages:', [...seen], 'targets:', [...targets]);
        return {targets, detail:'LA pages: ' + seen.size};
    }
    async function filterTargets(mode) {
        if (busy || !found.length) return;
        const baseline = found.slice();
        setBusy(true);
        clearOutput();
        status('Checking ' + (mode === 'all' ? 'Loot Assistant list' : 'outgoing attacks') + '...');
        try {
            const {targets, detail} = await (mode === 'all' ? getLAList() : getOutgoingTargets());
            // Refresh the live highlight snapshot before issuing new results.
            const highlights = getHighlightExclusions();
            const newlyHighlighted = baseline.filter(c => highlights.coords.has(c));
            const removed = baseline.filter(c => targets.has(c) || highlights.coords.has(c));
            const result = baseline.filter(c => !targets.has(c) && !highlights.coords.has(c));
            if (newlyHighlighted.length) el('barbHighlightStatus').text('Additional pink highlights excluded: ' + newlyHighlighted.join(' '));
            showResults(result, 'Total left (Removed: ' + removed.length + ')');
            status(detail + ' / Found: ' + baseline.length + ' / Removed: ' + removed.length + ' / Remaining: ' + result.length);
            console.log('[Barb Finder] Removed:', removed, 'Remaining:', result);
        } catch (e) {
            console.error('[Barb Finder]', e);
            status('Exclusion failed: ' + (e.message || e.statusText || 'Request failed') + '. No filtered result generated.', true);
        } finally { setBusy(false); }
    }
    el('barbExcluded').on('change', () => { saveExcluded(); found = []; clearOutput(); el('compareCoordsBtn, #removeAllLA').hide(); status('Exclusions changed. Run Find barbs again.'); });
    el('findCoords').on('click', findBarbs);
    el('compareCoordsBtn').on('click', () => filterTargets('outgoing'));
    el('removeAllLA').on('click', () => filterTargets('all'));
    init().catch(e => { console.error('[Barb Finder]',e); status('Initialization failed: ' + (e.message || e.statusText || 'Request failed'),true); });
})();
