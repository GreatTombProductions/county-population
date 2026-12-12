// County Population Trends — Frontend
// Census 2020–2025 county population estimates

const DATA_BASE = "data/";
const NUM_LETTER_SHARDS = 26;
const NUM_DETAIL_SHARDS = 256;

// --- State ---
let mode = "search";
let currentDetail = null;
let indexCache = {};
let request = 0;
let stateFileCache = {};

function changeBadgeClass(pc) {
    if (pc > 0.5) return "change-up";
    if (pc < -0.5) return "change-down";
    return "change-flat";
}

function changeBigClass(pc) {
    if (pc > 0.5) return "up";
    if (pc < -0.5) return "down";
    return "neutral";
}

function fmtPop(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
    if (n >= 1000) return (n / 1000).toFixed(1) + "K";
    return n.toString();
}

function fmtChange(n) {
    const sign = n > 0 ? "+" : "";
    return sign + n.toFixed(1) + "%";
}

function fmtCount(n) {
    if (Math.abs(n) >= 1000000) return (n / 1000000).toFixed(1) + "M";
    if (Math.abs(n) >= 1000) return (n / 1000).toFixed(1) + "K";
    return n.toLocaleString();
}

// --- UI Mode ---
function setMode(m) {
    if (mode !== m) hideDetail();
    mode = m;
    document.getElementById("mode-search").classList.toggle("active", m === "search");
    document.getElementById("mode-state").classList.toggle("active", m === "state");
    document.getElementById("search-section").style.display = m === "search" ? "block" : "none";
    document.getElementById("state-section").style.display = m === "state" ? "block" : "none";
    if (m === "search") {
        document.getElementById("search-input").focus();
    } else if (m === "state") {
        loadStates();
    }
}

// --- Search ---
function handleSearch() {
    const token = ++request;
    hideDetail();
    const q = document.getElementById("search-input").value.trim();
    const container = document.getElementById("search-results");
    if (q.length === 0) { container.innerHTML = ""; return; }

    const letter = q[0].toUpperCase();
    const key = letter >= 'A' && letter <= 'Z' ? letter.toLowerCase() : "other";

    if (indexCache[key]) {
        renderSearchResults(searchIndex(indexCache[key], q), container);
        return;
    }

    container.innerHTML = '<div class="loading">Loading...</div>';
    fetchJson(`${DATA_BASE}index/${key}.json`).then(data => {
        indexCache[key] = data;
        if (token !== request) return;
        renderSearchResults(searchIndex(data, q), container);
    }).catch(() => {
        if (token !== request) return;
        container.innerHTML = '<div class="no-results">No data for this letter.</div>';
    });
}

function searchIndex(entries, q) {
    const ql = q.toLowerCase();
    return entries.filter(e => e.n.toLowerCase().includes(ql)).slice(0, 30);
}

function renderSearchResults(entries, container) {
    if (!entries || entries.length === 0) {
        container.innerHTML = '<div class="no-results">No counties match that name.</div>';
        return;
    }
    container.innerHTML = entries.map(e => {
        const cls = changeBadgeClass(e.pc);
        return `<div class="result-item" onclick="showDetail('${e.f}')">
            <div class="info">
                <div class="name">${esc(e.n)}</div>
                <div class="location">${esc(e.s)} — Population ${fmtPop(e.p)}</div>
            </div>
            <span class="change-badge ${cls}">${fmtChange(e.pc)}</span>
        </div>`;
    }).join('');
}

// --- State Browse ---
function loadStates() {
    const container = document.getElementById("state-list");
    container.innerHTML = '<div class="loading">Loading...</div>';

    // Collect states from letter indices
    fetchJson(`${DATA_BASE}summary.json`).then(async summary => {
        const stateMap = new Map();
        const letters = "abcdefghijklmnopqrstuvwxyz".split("");

        for (const l of letters) {
            try {
                const entries = await fetchJson(`${DATA_BASE}index/${l}.json`);
                if (!indexCache[l]) indexCache[l] = entries;
                for (const e of entries) {
                    if (!stateMap.has(e.s)) {
                        stateMap.set(e.s, { counties: 0, totalPop: 0, growing: 0, shrinking: 0 });
                    }
                    const st = stateMap.get(e.s);
                    st.counties++;
                    st.totalPop += e.p || 0;
                    if ((e.pc || 0) > 0.5) st.growing++;
                    else if ((e.pc || 0) < -0.5) st.shrinking++;
                }
            } catch (e) {}
        }

        // Also try "other"
        try {
            const entries = await fetchJson(`${DATA_BASE}index/other.json`);
            if (!indexCache["other"]) indexCache["other"] = entries;
            for (const e of entries) {
                if (!stateMap.has(e.s)) {
                    stateMap.set(e.s, { counties: 0, totalPop: 0, growing: 0, shrinking: 0 });
                }
                const st = stateMap.get(e.s);
                st.counties++;
                st.totalPop += e.p || 0;
                if ((e.pc || 0) > 0.5) st.growing++;
                else if ((e.pc || 0) < -0.5) st.shrinking++;
            }
        } catch (e) {}

        if ([...stateMap.values()].reduce((n, st) => n + st.counties, 0) !== summary.counties) throw new Error("Incomplete state index");
        const states = Array.from(stateMap.entries()).map(([name, info]) => ({
            name, counties: info.counties, totalPop: info.totalPop,
            growing: info.growing, shrinking: info.shrinking
        }));
        states.sort((a, b) => a.name.localeCompare(b.name));

        container.innerHTML = states.map(st => {
            const growthRatio = st.counties > 0 ? ((st.growing / st.counties) * 100).toFixed(0) : 0;
            return `<div class="state-card" onclick="showStateCounties('${esc(st.name)}')">
                <div class="st-name">${esc(st.name)}</div>
                <div class="st-stats">
                    <span>${st.counties} counties</span>
                    <span>${fmtPop(st.totalPop)} pop.</span>
                    <span>${growthRatio}% growing</span>
                </div>
            </div>`;
        }).join('');
    }).catch(() => {
        container.innerHTML = '<div class="no-results">Could not load data.</div>';
    });
}

function showStateCounties(stateName) {
    document.getElementById("state-list").style.display = "none";
    const container = document.getElementById("state-counties");
    container.style.display = "block";
    container.innerHTML = '<div class="loading">Loading...</div>';

    // Load state file
    const stateKey = stateName.toLowerCase().replace(/\s+/g, "-");
    fetchJson(`${DATA_BASE}state/${stateKey}.json`).then(data => {
        const counties = data.entries;
        container.innerHTML = `
            <div style="margin-bottom:14px">
                <button class="back" onclick="backToStates()">← Back to all states</button>
                <h3 style="display:inline;margin-left:10px">${esc(stateName)} — ${counties.length} counties, ${fmtPop(data.total_pop)} total pop.</h3>
            </div>
            ${counties.map(e => {
                const cls = changeBadgeClass(e.pc);
                return `<div class="result-item" onclick="showDetail('${e.f}')">
                    <div class="info">
                        <div class="name">${esc(e.n)}</div>
                        <div class="location">Population ${fmtPop(e.p)}</div>
                    </div>
                    <span class="change-badge ${cls}">${fmtChange(e.pc)}</span>
                </div>`;
            }).join('')}
        `;
    }).catch(() => {
        container.innerHTML = '<div class="no-results">Could not load state data.</div>';
    });
}

function backToStates() {
    document.getElementById("state-list").style.display = "grid";
    document.getElementById("state-counties").style.display = "none";
    document.getElementById("state-counties").innerHTML = "";
}

// --- Detail ---
async function showDetail(fips) {
    const token = ++request;
    if (mode !== "search") setMode("search");
    const prefix = countyShard(fips);
    const panel = document.getElementById("detail-panel");
    panel.innerHTML = '<div class="loading">Loading...</div>';
    panel.classList.add("active");
    document.getElementById("search-results").innerHTML = "";
    document.getElementById("state-counties").innerHTML = "";
    document.getElementById("state-list").style.display = "grid";
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
        const shard = await fetchJson(`${DATA_BASE}detail/${prefix}.json`);
        if (token !== request) return;
        const d = shard[fips];
        if (!d) { panel.innerHTML = '<div class="no-results">County not found.</div>'; return; }
        currentDetail = d;
        renderDetail(d);
    } catch (e) {
        if (token !== request) return;
        panel.innerHTML = '<div class="no-results">Could not load county data.</div>';
    }
}

function renderDetail(d) {
    const panel = document.getElementById("detail-panel");
    const changeCls = changeBigClass(d.pc);
    const changeIcon = d.pc > 0.5 ? "↗" : d.pc < -0.5 ? "↘" : "→";

    // Yearly trend
    const years = Object.keys(d.yr || {}).sort();
    const pops = years.map(y => d.yr[y].p || 0);
    const maxPop = Math.max(...pops, 1);
    const minPop = Math.min(...pops, 1);
    const range = maxPop - minPop || 1;

    // Components summary
    const totalB = d.b || 0;
    const totalD = d.d || 0;
    const totalNM = d.nm || 0;
    const maxComp = Math.max(Math.abs(totalB), Math.abs(totalD), Math.abs(totalNM), 1);

    panel.innerHTML = `
        <button class="back" onclick="hideDetail()">← Back to search</button>
        <h2>${esc(d.n)}, ${esc(d.s)}</h2>
        <div class="subtitle">Population trend 2020–2025</div>

        <div class="stats-grid">
            <div class="stat-card">
                <div class="big">${d.p.toLocaleString("en-US")}</div>
                <div class="small">2025 Population</div>
            </div>
            <div class="stat-card">
                <div class="big ${changeCls}">${changeIcon} ${fmtChange(d.pc)}</div>
                <div class="small">Change 2020–2025</div>
            </div>
            <div class="stat-card">
                <div class="big">${fmtCount(totalB)}</div>
                <div class="small">Births (2020–2025)</div>
            </div>
            <div class="stat-card">
                <div class="big">${fmtCount(totalD)}</div>
                <div class="small">Deaths (2020–2025)</div>
            </div>
            <div class="stat-card">
                <div class="big ${totalNM > 0 ? 'up' : totalNM < 0 ? 'down' : 'neutral'}">${totalNM > 0 ? '+' : ''}${fmtCount(totalNM)}</div>
                <div class="small">Net Migration</div>
            </div>
        </div>

        <div class="section">
            <h3>Population Trend</h3>
            <div class="trend-chart">
                ${years.map(y => {
                    const pop = d.yr[y].p || 0;
                    const h = Math.max(((pop - minPop) / range) * 100, 4);
                    return `<div class="trend-bar-wrap">
                        <div class="trend-bar" style="height:${h}px;background:var(--accent)" title="${y}: ${fmtPop(pop)}"></div>
                        <div class="trend-pop">${fmtPop(pop)}</div>
                        <div class="trend-label">${y}</div>
                    </div>`;
                }).join('')}
            </div>
        </div>

        <div class="section">
            <h3>Components of Change (2020–2025 cumulative)</h3>
            <div class="cat-breakdown">
                <div class="component-row">
                    <div class="label">Births</div>
                    <div class="bar-track"><div class="bar-fill" style="width:${Math.max(Math.abs(totalB) / maxComp * 100, 1)}%;background:#4ecca3"></div></div>
                    <div class="count">${totalB >= 0 ? '+' : ''}${fmtCount(totalB)}</div>
                </div>
                <div class="component-row">
                    <div class="label">Deaths</div>
                    <div class="bar-track"><div class="bar-fill" style="width:${Math.max(Math.abs(totalD) / maxComp * 100, 1)}%;background:#e74c3c"></div></div>
                    <div class="count">${totalD >= 0 ? '−' : '+'}${fmtCount(totalD)}</div>
                </div>
                <div class="component-row">
                    <div class="label">Net Migration</div>
                    <div class="bar-track"><div class="bar-fill" style="width:${Math.max(Math.abs(totalNM) / maxComp * 100, 1)}%;background:${totalNM >= 0 ? '#4fa0cf' : '#f39c12'}"></div></div>
                    <div class="count">${totalNM >= 0 ? '+' : ''}${fmtCount(totalNM)}</div>
                </div>
            </div>
            <div style="font-size:0.75em;color:var(--text2);margin-top:8px">
                Natural change (births − deaths): <b>${totalB - totalD >= 0 ? '+' : ''}${fmtCount(totalB - totalD)}</b>
                ${Math.abs(totalNM) > Math.abs(totalB - totalD) ? ' — migration is the dominant driver of population change' : ' — natural change is the dominant driver of population change'}
            </div>
        </div>

        <div class="section">
            <h3>Year-by-Year Detail</h3>
            <div style="font-size:0.8em;color:var(--text2)">
                ${years.map(y => {
                    const yr = d.yr[y];
                    const yChange = yr.p - (d.yr[String(parseInt(y)-1)] ? d.yr[String(parseInt(y)-1)].p : yr.p);
                    const ySign = yChange >= 0 ? '+' : '';
                    return `<div style="margin-bottom:4px">
                        <b>${y}:</b> Pop ${yr.p.toLocaleString("en-US")} ${y === "2020" ? "(baseline)" : `(${ySign}${fmtCount(yChange)})`},
                        ${fmtCount(yr.b)} births, ${fmtCount(yr.d)} deaths,
                        net migration ${yr.m >= 0 ? '+' : ''}${fmtCount(yr.m)}
                    </div>`;
                }).join('')}
            </div>
        </div>

        <div class="section">
            <h3>About This Data</h3>
            <p style="font-size:0.85em;color:var(--text2)">
                Population estimates from the U.S. Census Bureau's Population Estimates Program.
                Estimates are as of July 1 each year. Components of change reflect births, deaths,
                and net migration (domestic + international) between July 1 of the previous year
                and July 1 of the estimate year. For 2020 the components start April 1, not the previous July. Cumulative components therefore start three months before the July 2020 population baseline.
                Data covers all 3,144 counties and county equivalents in the United States.
            </p>
        </div>
    `;
}

function hideDetail() {
    document.getElementById("detail-panel").classList.remove("active");
    currentDetail = null;
}

// --- Utilities ---
async function fetchJson(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
}

function esc(s) {
    if (!s) return "";
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// First MD5 byte for a five-digit ASCII county FIPS. One padded block.
// Compared with every generated detail key by scripts/check_county_routes.py.
function countyShard(fips) {
    if (!/^\d{5}$/.test(fips)) throw new Error('Expected a five-digit county code');
    const words = new Int32Array(16);
    for (let i = 0; i < 5; i++) words[i >> 2] |= fips.charCodeAt(i) << (8 * (i % 4));
    words[1] |= 0x8000;
    words[14] = 40;
    const shifts = [7,12,17,22, 5,9,14,20, 4,11,16,23, 6,10,15,21];
    let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
    for (let i = 0; i < 64; i++) {
        const round = i >> 4;
        const k = [i, 5*i+1, 3*i+5, 7*i][round] % 16;
        const f = [(b & c) | (~b & d), (b & d) | (c & ~d), b ^ c ^ d, c ^ (b | ~d)][round];
        const sum = (a + f + words[k] + Math.floor(2**32 * Math.abs(Math.sin(i+1)))) | 0;
        const s = shifts[4*round + i%4];
        [a,b,c,d] = [d, (b + ((sum << s) | (sum >>> (32-s)))) | 0, b, c];
    }
    return ((a + 0x67452301) & 255).toString(16).padStart(2, '0');
}

// Init
setMode("search");
