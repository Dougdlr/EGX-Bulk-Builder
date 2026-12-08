'use strict';
/* ===================================================================
   MÓDULO: 📈 RELATÓRIO (manual)
   Estrutura igual à da Meta: campanha → anúncios. Para cada anúncio
   você digita Gasto, ROAS e IC; o EGX calcula os totais (ROAS geral
   ponderado pelo gasto), sugere a ação pela meta e monta o texto do
   WhatsApp na mesma estrutura.
   - Cada anúncio é único (LFRAD123, LFRAD123-V2 e -V3 são linhas diferentes).
   - Salvo por projeto em Projects/<projeto>/report.json.
   =================================================================== */
(function reportModule() {
    const $id = id => document.getElementById(id);
    const root = $id('module-report');
    if (!root) return;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const toast = (m, v = 'info', a) => showAppToast(m, v, a);
    const LS = 'egx_report_v2';
    const DEFAULT_GOOD = 1.9; // meta de ROAS confirmada pelo gestor

    /* ---------- Números ---------- */
    // Aceita "412,50", "412.50", "1.234,56", "R$ 1.234,56", "2,31"
    function num(v) {
        if (typeof v === 'number') return Number.isFinite(v) ? v : null;
        let s = String(v ?? '').trim();
        if (!s) return null;
        s = s.replace(/[^\d,.-]/g, '');
        if (!s || s === '-') return null;
        const lc = s.lastIndexOf(','),
            ld = s.lastIndexOf('.');
        if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
        else if (lc > -1) s = s.replace(',', '.');
        else if (ld > -1 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
        const n = Number(s);
        return Number.isFinite(n) ? n : null;
    }
    // Moeda do relatório: USD (como o RedTrack mostra: $7.61) ou BRL (R$ 7,61)
    const curSym = () => (st.currency === 'BRL' ? 'R$' : '$');
    const usd = n => (Number(n) < 0 ? '-$' : '$') + Math.abs(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const money = n => st.currency !== 'BRL' ? usd(n) : (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ');
    const dec2 = n => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(2).replace('.', ','));
    const int = n => (Number(n) || 0).toLocaleString('pt-BR');
    const today = () => {
        const d = new Date(),
            p = x => String(x).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    };
    const ddmm = k => (k ? k.split('-').reverse().slice(0, 2).join('/') : '');
    const ddmmyyyy = k => (k ? k.split('-').reverse().join('/') : '');
    const uid = () => Math.random().toString(36).slice(2, 9);
    const norm = s => String(s ?? '').trim().toUpperCase();

    /* ---------- Estado ---------- */
    const ACTIONS = {
        scale: { ico: '▲', label: 'Escalar' },
        keep: { ico: '=', label: 'Manter' },
        pause: { ico: '⏸', label: 'Pausar' },
        new: { ico: '🆕', label: 'Novo' },
        none: { ico: '', label: 'Sem ação' },
    };
    const defaults = () => ({
        goals: { good: DEFAULT_GOOD, warn: 1.5 },
        currency: 'USD', // a conta do RedTrack é em dólar
        // style 'simple' = formato do gestor: "AD - vendas - ROAS = 2.6 - IC = 28" (sem emojis)
        opts: { style: 'simple', summary: true, adCost: true, campTotals: false, actions: false, hideZero: false, compare: false, tasks: true },
        date: today(),
        camps: [], // [{ id, name, ads: [{ id, name, cost, roas, ic, action }] }]  (números como texto digitado)
        notes: '',
        history: [],
    });
    let st = defaults();
    let projectMode = false;
    let textEdited = false;

    function normalizeState(d) {
        const s = Object.assign(defaults(), d || {});
        s.goals = Object.assign(defaults().goals, s.goals || {});
        if (s.goals.good === 2) s.goals.good = DEFAULT_GOOD; // padrão antigo → meta confirmada
        s.opts = Object.assign(defaults().opts, s.opts || {});
        s.camps = Array.isArray(s.camps) ? s.camps : [];
        s.history = Array.isArray(s.history) ? s.history : [];
        return s;
    }
    let saveT = 0;
    function save() {
        clearTimeout(saveT);
        saveT = setTimeout(() => {
            if (projectMode) window.EGXModules?.changed('report');
            else
                try {
                    localStorage.setItem(LS, JSON.stringify(st));
                } catch (e) {
                    /* sem espaço */
                }
        }, 250);
    }
    function loadGeneral() {
        try {
            return normalizeState(JSON.parse(localStorage.getItem(LS) || 'null'));
        } catch (e) {
            return normalizeState(null);
        }
    }

    /* ---------- Cálculos ---------- */
    const adVals = a => ({ cost: num(a.cost), sales: num(a.sales), roas: num(a.roas), ic: num(a.ic) });
    function totals(ads) {
        let cost = 0,
            rev = 0,
            costWithRoas = 0,
            ic = 0,
            hasIc = false,
            sales = 0,
            hasSales = false;
        ads.forEach(a => {
            const v = adVals(a);
            if (v.sales != null) {
                sales += v.sales;
                hasSales = true;
            }
            if (v.cost) cost += v.cost;
            if (v.cost && v.roas != null) {
                rev += v.cost * v.roas; // receita implícita = gasto × ROAS
                costWithRoas += v.cost;
            }
            if (v.ic != null) {
                ic += v.ic;
                hasIc = true;
            }
        });
        return { cost, roas: costWithRoas > 0 ? rev / costWithRoas : null, ic: hasIc ? ic : null, sales: hasSales ? sales : null, count: ads.length };
    }
    const allAds = () => st.camps.flatMap(c => c.ads.map(a => ({ ...a, campaign: c.name })));
    // Gasto da linha da campanha do RedTrack: a soma dos anúncios (arredondados a
    // centavos) pode diferir por alguns centavos. Vale enquanto a soma estiver dentro
    // desse arredondamento — se você editar um gasto à mão, volta a valer a soma.
    function campTotals(c) {
        const t = totals(c.ads);
        if (c.rtCost != null && Math.abs(t.cost - c.rtCost) <= 0.005 * c.ads.length + 0.001) t.cost = c.rtCost;
        return t;
    }
    function grandTotals() {
        const camps = st.camps.map(c => campTotals({ ...c, ads: c.ads.filter(a => a.name.trim()) }));
        const t = totals(allAds().filter(a => a.name.trim()));
        t.cost = camps.reduce((s, x) => s + x.cost, 0);
        return t;
    }
    function classOf(roas) {
        if (roas == null) return 'none';
        if (roas >= st.goals.good) return 'good';
        if (roas >= st.goals.warn) return 'warn';
        return 'bad';
    }
    function suggestedAction(a) {
        const v = adVals(a);
        if (!v.cost || v.roas == null) return 'none';
        const c = classOf(v.roas);
        return c === 'good' ? 'scale' : c === 'warn' ? 'keep' : 'pause';
    }
    const actionOf = a => (a.action && a.action !== 'auto' ? a.action : suggestedAction(a));
    // Relatório salvo mais recente antes da data atual
    const previous = () => (st.history || []).filter(h => h.date < st.date).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
    const keyOf = (camp, ad) => `${norm(camp)}\u0001${norm(ad)}`;
    const arrow = d => (d == null || Math.abs(d) < 0.005 ? '' : d > 0 ? `↑${dec2(d)}` : `↓${dec2(-d)}`);

    /* ---------- Interface: campanhas e anúncios ---------- */
    const campsEl = $id('rp-camps');
    const dot = c => `<i class="rp-dot ${c}"></i>`;
    function adRowHtml(c, a) {
        const v = adVals(a);
        const cls = classOf(v.roas);
        const act = a.action || 'auto';
        const sug = suggestedAction(a);
        const opt = (val, text) => `<option value="${val}" ${act === val ? 'selected' : ''}>${text}</option>`;
        return `<div class="rp-ad" data-camp="${c.id}" data-ad="${a.id}">
            <span class="rp-ad-branch" aria-hidden="true">↳</span>
            <input class="fld rp-in rp-in-name" data-f="name" list="rp-dl-ads" value="${esc(a.name)}" placeholder="LFRAD123" aria-label="Anúncio" spellcheck="false">
            <span class="rp-money"><span>${curSym()}</span><input class="fld rp-in rp-in-num" data-f="cost" inputmode="decimal" value="${esc(a.cost)}" placeholder="0,00" aria-label="Gasto"></span>
            <input class="fld rp-in rp-in-num" data-f="sales" inputmode="numeric" value="${esc(a.sales ?? '')}" placeholder="0" aria-label="Vendas">
            <input class="fld rp-in rp-in-num rp-in-roas ${cls}" data-f="roas" inputmode="decimal" value="${esc(a.roas)}" placeholder="0,00" aria-label="ROAS">
            <input class="fld rp-in rp-in-num rp-in-ic" data-f="ic" inputmode="numeric" value="${esc(a.ic)}" placeholder="0" aria-label="IC">
            <select class="fld rp-in rp-in-act" data-f="action" aria-label="Ação">
                ${opt('auto', `Auto: ${ACTIONS[sug].ico} ${ACTIONS[sug].label}`)}
                ${opt('scale', '▲ Escalar')}${opt('keep', '= Manter')}${opt('pause', '⏸ Pausar')}${opt('new', '🆕 Novo')}${opt('none', '— Sem ação')}
            </select>
            <button type="button" class="rp-x" data-del-ad title="Remover anúncio" aria-label="Remover anúncio">✕</button>
        </div>`;
    }
    function campTotalsHtml(c) {
        const t = campTotals(c);
        return `<span>${money(t.cost)}</span><span class="rp-roas ${classOf(t.roas)}">ROAS ${dec2(t.roas)}</span><span>IC ${t.ic != null ? int(t.ic) : '—'}</span>`;
    }
    function renderCamps() {
        campsEl.innerHTML = st.camps
            .map(
                c => `<section class="rp-camp" data-camp="${c.id}">
                <header class="rp-camp-head">
                    <span class="rp-camp-ico" aria-hidden="true">📣</span>
                    <input class="fld rp-in rp-in-camp" data-f="campName" list="rp-dl-camps" value="${esc(c.name)}" placeholder="Nome da campanha (ex.: 04_12_26_BM221_CA01_TADS_ABO#1_LINFLORA_BR_DR)" aria-label="Campanha" spellcheck="false">
                    <span class="rp-camp-totals" data-totals="${c.id}">${campTotalsHtml(c)}</span>
                    <button type="button" class="rp-x" data-del-camp title="Remover campanha" aria-label="Remover campanha">🗑</button>
                </header>
                <div class="rp-ads-head" aria-hidden="true"><span></span><span>Anúncio</span><span>Gasto</span><span>Vendas</span><span>ROAS</span><span>IC</span><span>Ação</span><span></span></div>
                <div class="rp-ads">${c.ads.map(a => adRowHtml(c, a)).join('')}</div>
                <button type="button" class="rp-add-ad" data-add-ad="${c.id}">＋ Anúncio <span class="rp-muted">(Enter no último campo)</span></button>
            </section>`,
            )
            .join('');
        $id('rp-empty').hidden = st.camps.length > 0;
        $id('rp-btn-add-camp').hidden = st.camps.length === 0;
        const prev = latestStructure();
        $id('rp-empty-repeat').hidden = !prev;
        if (prev) $id('rp-empty-repeat').textContent = `⟳ Repetir estrutura de ${ddmm(prev.date)}`;
    }
    // Atualiza só o que muda ao digitar (sem redesenhar e perder o foco)
    function refreshLive(campId, adId) {
        const c = st.camps.find(x => x.id === campId);
        if (c) {
            const tEl = campsEl.querySelector(`[data-totals="${campId}"]`);
            if (tEl) tEl.innerHTML = campTotalsHtml(c);
            const a = c.ads.find(x => x.id === adId);
            const row = adId && campsEl.querySelector(`.rp-ad[data-ad="${adId}"]`);
            if (a && row) {
                const v = adVals(a);
                const r = row.querySelector('.rp-in-roas');
                r.classList.remove('good', 'warn', 'bad', 'none');
                r.classList.add(classOf(v.roas));
                const sel = row.querySelector('.rp-in-act');
                const sug = suggestedAction(a);
                sel.options[0].textContent = `Auto: ${ACTIONS[sug].ico} ${ACTIONS[sug].label}`;
            }
        }
        renderKpis();
        renderText();
    }
    function renderKpis() {
        const t = grandTotals();
        const prev = previous();
        const pT = prev?.totals;
        const delta = (cur, old, fmt) =>
            old == null || cur == null ? '' : `<small class="${cur >= old ? 'up' : 'down'}">${cur >= old ? '↑' : '↓'} ${fmt(Math.abs(cur - old))} vs ${ddmm(prev.date)}</small>`;
        const cls = classOf(t.roas);
        $id('rp-kpis').innerHTML = `
            <div class="rp-kpi"><span>Gasto</span><b>${money(t.cost)}</b>${delta(t.cost, pT?.cost, money)}</div>
            <div class="rp-kpi ${cls}"><span>ROAS geral</span><b>${dec2(t.roas)}</b>${delta(t.roas, pT?.roas, dec2) || `<small>meta ${dec2(st.goals.good)}</small>`}</div>
            <div class="rp-kpi"><span>IC</span><b>${t.ic != null ? int(t.ic) : '—'}</b>${delta(t.ic, pT?.ic, int)}</div>`;
    }

    /* ---------- Texto do WhatsApp (estrutura da Meta) ---------- */
    // ROAS com ponto e sem zeros sobrando: 2.6 · 1.62 · 3.14 (como o gestor escreve)
    const dot2 = n => (n == null || !Number.isFinite(n) ? '—' : String(Math.round(n * 100) / 100));
    // Estilo "Simples" — o formato do gestor, tudo no padrão "nome = valor":
    //   CAMPANHA
    //
    //   AD - Vendas = 10 - ROAS = 2.6 - IC = 28 - Gasto = R$ 52,30
    // Mesma ordem no resumo e nos totais da campanha.
    const metricsLine = (t, withCost) => {
        const p = [];
        if (t.sales != null) p.push(`Vendas = ${int(t.sales)}`);
        p.push(`ROAS = ${dot2(t.roas)}${t.roasDelta ? ` (${t.roasDelta})` : ''}`);
        if (t.ic != null) p.push(`IC = ${int(t.ic)}`);
        if (withCost) p.push(`Gasto = ${money(t.cost)}`);
        return p.join(' - ');
    };
    function buildSimple() {
        const o = st.opts;
        const project = window.EGXWorkspace?.activeProject?.()?.name;
        const visible = a => a.name.trim() && (!o.hideZero || num(a.cost) > 0);
        const prev = o.compare ? previous() : null;
        const prevMap = new Map((prev?.ads || []).map(a => [keyOf(a.campaign, a.ad), a]));
        const L = [];
        if (o.summary) {
            const t = grandTotals();
            L.push(`Relatório${project ? ' ' + project : ''} - ${ddmmyyyy(st.date)}`);
            L.push(metricsLine(t, true)); // o resumo sempre mostra o gasto total
        }
        st.camps.forEach(c => {
            const ads = c.ads.filter(visible);
            if (!c.name.trim() && !ads.length) return;
            if (L.length) L.push('');
            L.push(c.name.trim() || 'Campanha sem nome');
            if (o.campTotals) L.push(`Total da campanha: ${metricsLine(campTotals(c), true)}`);
            ads.forEach(a => {
                const v = adVals(a);
                const p = prevMap.get(keyOf(c.name, a.name));
                const d = p && v.roas != null && p.roas != null ? arrow(v.roas - p.roas) : '';
                let line = `${a.name.trim()} - ${metricsLine({ ...v, roasDelta: d ? d.replace(',', '.') : '' }, o.adCost && v.cost != null)}`;
                const act = actionOf(a);
                if (o.actions && act !== 'none') line += ` - ${ACTIONS[act].label}`;
                L.push('');
                L.push(line);
            });
        });
        if (o.tasks) {
            const done = window.EGXTasksBridge?.doneOn?.(st.date) || [];
            if (done.length) {
                L.push('', 'Ações do dia:');
                done.forEach(x => L.push(`- ${x}`));
            }
        }
        const notes = (st.notes || '').trim();
        if (notes) {
            L.push('', 'Observações:');
            notes.split('\n').forEach(l => l.trim() && L.push(/^[-•*]/.test(l.trim()) ? l.trim() : `- ${l.trim()}`));
        }
        return L.join('\n');
    }
    function buildText() {
        const o = st.opts;
        if (o.style !== 'detailed') return buildSimple();
        const prev = o.compare ? previous() : null;
        const prevMap = new Map((prev?.ads || []).map(a => [keyOf(a.campaign, a.ad), a]));
        const project = window.EGXWorkspace?.activeProject?.()?.name;
        const visible = a => a.name.trim() && (!o.hideZero || num(a.cost) > 0);
        const L = [`*Relatório${project ? ' ' + project : ''} — ${ddmmyyyy(st.date)}*`];
        if (o.summary) {
            const t = grandTotals();
            const dR = prev?.totals?.roas != null && t.roas != null ? arrow(t.roas - prev.totals.roas) : '';
            L.push('');
            L.push(`💰 Gasto: ${money(t.cost)}`);
            L.push(`📈 ROAS geral: ${dec2(t.roas)}${dR ? ` (${dR} vs ${ddmm(prev.date)})` : ''}`);
            if (t.ic != null) L.push(`🛒 IC: ${int(t.ic)}`);
        }
        const icons = { good: '🟢', warn: '🟡', bad: '🔴', none: '⚪' };
        st.camps.forEach(c => {
            const ads = c.ads.filter(visible);
            if (!c.name.trim() && !ads.length) return;
            L.push('');
            L.push(`📣 *${c.name.trim() || 'Campanha sem nome'}*`);
            if (o.campTotals) {
                const t = campTotals(c);
                L.push(`💰 ${money(t.cost)} | 📈 ROAS ${dec2(t.roas)}${t.ic != null ? ` | 🛒 IC ${int(t.ic)}` : ''}`);
            }
            ads.forEach(a => {
                const v = adVals(a);
                const p = prevMap.get(keyOf(c.name, a.name));
                const d = p && v.roas != null && p.roas != null ? arrow(v.roas - p.roas) : '';
                const parts = [`ROAS ${dec2(v.roas)}${d ? ` (${d})` : ''}`];
                if (v.ic != null) parts.push(`IC ${int(v.ic)}`);
                parts.push(money(v.cost));
                const act = actionOf(a);
                const actTxt = o.actions && act !== 'none' ? ` · ${ACTIONS[act].ico} ${ACTIONS[act].label}` : '';
                L.push(`↳ ${icons[classOf(v.roas)]} ${a.name.trim()} — ${parts.join(' | ')}${actTxt}`);
            });
        });
        if (o.tasks) {
            const done = window.EGXTasksBridge?.doneOn?.(st.date) || [];
            if (done.length) {
                L.push('');
                L.push('*✅ Ações do dia*');
                done.forEach(x => L.push(`• ${x}`));
            }
        }
        const notes = (st.notes || '').trim();
        if (notes) {
            L.push('');
            L.push('*📝 Observações*');
            notes.split('\n').forEach(l => {
                const s = l.trim();
                if (s) L.push(/^[•\-*]/.test(s) ? s.replace(/^[-*]\s*/, '• ') : `• ${s}`);
            });
        }
        return L.join('\n');
    }
    const textEl = $id('rp-text');
    function renderText(force) {
        if (textEdited && !force) {
            $id('rp-text-state').textContent = '✎ editado à mão — ↻ Refazer para atualizar';
            return;
        }
        textEl.value = buildText();
        textEdited = false;
        $id('rp-text-state').textContent = `${textEl.value.length} caracteres`;
    }

    /* ---------- Sugestões de nomes (já usados no projeto) ---------- */
    function renderSuggestions() {
        const camps = new Set(),
            ads = new Set();
        (window.EGXWorkspace?.exportsIndex?.() || []).forEach(e => {
            (e.campaigns || []).forEach(c => c && camps.add(String(c)));
            (e.ads || []).forEach(a => a && ads.add(String(a)));
        });
        (st.history || []).forEach(h => (h.ads || []).forEach(a => (a.campaign && camps.add(a.campaign), a.ad && ads.add(a.ad))));
        st.camps.forEach(c => (c.name && camps.add(c.name), c.ads.forEach(a => a.name && ads.add(a.name))));
        $id('rp-dl-camps').innerHTML = [...camps].slice(0, 400).map(v => `<option value="${esc(v)}">`).join('');
        $id('rp-dl-ads').innerHTML = [...ads].sort().slice(0, 800).map(v => `<option value="${esc(v)}">`).join('');
    }

    /* ---------- Histórico ---------- */
    // Estrutura mais recente salva (para "Repetir estrutura")
    function latestStructure() {
        return (st.history || []).slice().sort((a, b) => b.date.localeCompare(a.date)).find(h => (h.camps && h.camps.length) || (h.ads && h.ads.length)) || null;
    }
    function renderHistory() {
        const list = (st.history || []).slice().sort((a, b) => b.date.localeCompare(a.date));
        $id('rp-history-count').textContent = list.length ? `${list.length} salvo(s)` : '';
        const box = $id('rp-history-list');
        if (!list.length) {
            box.innerHTML = '<p class="rp-muted">Nada salvo ainda. Depois de enviar, use 💾 Salvar no histórico — amanhã o EGX compara (↑↓) e você pode repetir a estrutura.</p>';
            return;
        }
        box.innerHTML = list
            .map(
                h => `<div class="rp-h-row"><b>${ddmmyyyy(h.date)}</b><span>${money(h.totals.cost)} · ROAS ${dec2(h.totals.roas)}${h.totals.ic != null ? ` · IC ${int(h.totals.ic)}` : ''} · ${(h.ads || []).length} anúncios</span><span class="rp-h-actions"><button type="button" data-h-copy="${h.id}" class="rp-link">Copiar texto</button><button type="button" data-h-del="${h.id}" class="rp-link danger">Excluir</button></span></div>`,
            )
            .join('');
    }
    async function saveHistory() {
        const ads = allAds().filter(a => a.name.trim());
        if (!ads.length) return toast('Adicione ao menos um anúncio.', 'info');
        const same = (st.history || []).find(h => h.date === st.date);
        if (same && !(await EGXDialog.confirm(`Já existe um relatório salvo em ${ddmmyyyy(st.date)}. Substituir?`, { okLabel: 'Substituir' }))) return;
        const entry = {
            id: uid(),
            date: st.date,
            savedAt: new Date().toISOString(),
            totals: grandTotals(),
            camps: st.camps.map(c => ({ name: c.name, ads: c.ads.map(a => ({ name: a.name })) })),
            ads: ads.map(a => ({ campaign: a.campaign, ad: a.name, ...adVals(a) })),
            text: textEl.value,
        };
        st.history = [...(st.history || []).filter(h => h.date !== st.date), entry].sort((a, b) => a.date.localeCompare(b.date)).slice(-90);
        save();
        renderHistory();
        renderCamps();
        window.EGXWorkspace?.log?.('Relatório salvo', `${ddmmyyyy(st.date)} · ROAS ${dec2(entry.totals.roas)}`);
        toast(`Relatório de ${ddmmyyyy(st.date)} salvo. Amanhã dá para repetir a estrutura e comparar.`, 'success');
    }
    async function repeatStructure() {
        const h = latestStructure();
        if (!h) return toast('Ainda não há relatório salvo para repetir. Salve o de hoje no histórico depois de enviar.', 'info');
        const hasNumbers = allAds().some(a => a.cost || a.roas || a.ic);
        if (hasNumbers && !(await EGXDialog.confirm(`Substituir o que foi digitado pela estrutura de ${ddmmyyyy(h.date)}? Os números ficam em branco.`, { okLabel: 'Substituir' }))) return;
        let camps = h.camps;
        if (!camps?.length) {
            // histórico antigo (lista plana): agrupa por campanha
            const by = new Map();
            (h.ads || []).forEach(a => {
                const k = a.campaign || 'Sem campanha';
                if (!by.has(k)) by.set(k, []);
                by.get(k).push({ name: a.ad });
            });
            camps = [...by.entries()].map(([name, ads]) => ({ name, ads }));
        }
        st.camps = camps.map(c => ({ id: uid(), name: c.name, ads: c.ads.map(a => ({ id: uid(), name: a.name, cost: '', sales: '', roas: '', ic: '', action: 'auto' })) }));
        textEdited = false;
        save();
        renderAll();
        campsEl.querySelector('.rp-in[data-f="cost"]')?.focus();
        toast(`Estrutura de ${ddmmyyyy(h.date)} trazida: ${st.camps.length} campanha(s). É só digitar os números.`, 'success');
    }

    /* ---------- Copiar / WhatsApp ---------- */
    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
        } catch (e) {
            const ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
        }
    }

    /* ---------- Metas ---------- */
    async function openGoals() {
        const g = st.goals;
        const v = await EGXDialog.form({
            title: 'Metas do relatório',
            okLabel: 'Salvar',
            message: 'Definem as cores e a ação sugerida (▲ Escalar / = Manter / ⏸ Pausar). Valem para este projeto.',
            fields: [
                { id: 'good', type: 'number', step: 'any', label: '🟢 ROAS na meta (a partir de) → ▲ Escalar', value: g.good },
                { id: 'warn', type: 'number', step: 'any', label: '🟡 Atenção a partir de → = Manter (abaixo disso é 🔴 ⏸ Pausar)', value: g.warn },
                { id: 'currency', type: 'select', label: 'Moeda dos valores', value: st.currency === 'BRL' ? 'BRL' : 'USD', options: [{ value: 'USD', label: 'Dólar — $7.61 (como no RedTrack)' }, { value: 'BRL', label: 'Real — R$ 7,61' }] },
            ],
            validate: x => (!(Number(x.good) > 0) ? 'Informe o ROAS da meta.' : Number(x.warn) > Number(x.good) ? 'A atenção precisa ser menor ou igual à meta.' : ''),
        });
        if (!v) return;
        st.goals = { good: Number(v.good), warn: Number(v.warn) || 0 };
        st.currency = v.currency === 'BRL' ? 'BRL' : 'USD';
        save();
        renderAll();
        toast('Metas salvas.', 'success');
    }

    /* ---------- Ações de estrutura ---------- */
    function addCamp(focus = true) {
        const c = { id: uid(), name: '', ads: [{ id: uid(), name: '', cost: '', sales: '', roas: '', ic: '', action: 'auto' }] };
        st.camps.push(c);
        save();
        renderCamps();
        renderKpis();
        renderText();
        if (focus) campsEl.querySelector(`.rp-camp[data-camp="${c.id}"] .rp-in-camp`)?.focus();
        return c;
    }
    function addAd(campId, focus = true) {
        const c = st.camps.find(x => x.id === campId);
        if (!c) return;
        const a = { id: uid(), name: '', cost: '', sales: '', roas: '', ic: '', action: 'auto' };
        c.ads.push(a);
        save();
        renderCamps();
        if (focus) campsEl.querySelector(`.rp-ad[data-ad="${a.id}"] .rp-in-name`)?.focus();
    }

    /* ---------- Colar do RedTrack (uma campanha por vez) ----------
       O copy da tabela vem sem cabeçalho: cada linha da tabela vira um nome
       seguido de 17 valores, um por linha (ou separados por Tab). Ordem:
         0 ROAS ($1.43) · 1 IC · 2 Gasto · 3 Vendas · 4 ? · 5 ROAS% · 6–12 outras conversões
         13 Receita · 14 Lucro · 15 ROI · 16 EPC
       A 1ª linha é a campanha (totais); as seguintes são os anúncios. */
    const RT = { roas: 0, ic: 1, cost: 2, sales: 3, revenue: 13 };
    const isValue = s => /^[-+]?(?:R?\$|US\$)?\s?[-+]?[\d.,]+\s?%?$/i.test(s) || /^[-–—]$/.test(s);
    function parseRedTrack(text) {
        const rows = [];
        let cur = null;
        String(text || '')
            .replace(/\r/g, '')
            .split('\n')
            .forEach(raw => {
                const cells = raw.split('\t').map(x => x.trim()).filter(Boolean);
                cells.forEach(cell => {
                    if (isValue(cell)) {
                        if (cur) cur.vals.push(cell);
                    } else {
                        cur = { name: cell, vals: [] };
                        rows.push(cur);
                    }
                });
            });
        // Só conta linhas com números (descarta cabeçalhos e lixo do copy)
        const data = rows.filter(r => r.vals.length >= 4);
        if (!data.length) return null;
        const pick = r => {
            const v = i => num(r.vals[i]);
            const cost = v(RT.cost),
                rev = v(RT.revenue);
            // ROAS igual ao que o RedTrack mostra; receita ÷ gasto só se a coluna faltar
            const roas = v(RT.roas) ?? (cost > 0 && rev != null ? rev / cost : null);
            return { name: r.name, cost, sales: v(RT.sales), roas, ic: v(RT.ic) };
        };
        const [camp, ...ads] = data.map(pick);
        const currency = /R\$/.test(text) ? 'BRL' : /\$/.test(text) ? 'USD' : null;
        return { camp, ads, currency };
    }
    const fmtIn = n => (n == null ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
    function applyRedTrack(text) {
        const p = parseRedTrack(text);
        if (!p || !p.ads.length) {
            toast('Não encontrei a campanha e os anúncios nesse texto. Copie a tabela do RedTrack com a linha da campanha e as linhas dos anúncios.', 'error');
            return false;
        }
        if (p.currency) st.currency = p.currency;
        const ads = p.ads.map(a => ({ id: uid(), name: a.name, cost: fmtIn(a.cost), sales: a.sales == null ? '' : String(a.sales), roas: fmtIn(a.roas), ic: a.ic == null ? '' : String(a.ic), action: 'auto' }));
        // Mesma campanha já na lista → atualiza; senão reaproveita uma campanha vazia ou cria
        let c = st.camps.find(x => norm(x.name) === norm(p.camp.name));
        const replaced = !!c;
        if (!c) c = st.camps.find(x => !x.name.trim() && !x.ads.some(a => a.name || a.cost || a.roas || a.ic));
        if (!c) {
            c = { id: uid(), name: '', ads: [] };
            st.camps.push(c);
        }
        c.name = p.camp.name;
        c.ads = ads;
        c.rtCost = p.camp.cost;
        textEdited = false;
        save();
        renderAll();
        campsEl.querySelector(`.rp-camp[data-camp="${c.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        // Confere a soma dos anúncios com o total da linha da campanha
        const t = totals(c.ads);
        const okCost = p.camp.cost == null || Math.abs(t.cost - p.camp.cost) <= 0.005 * ads.length + 0.001;
        const okSales = p.camp.sales == null || t.sales === p.camp.sales;
        const check = okCost && okSales ? 'bate com o total do RedTrack ✓' : `⚠ a soma dos anúncios (${money(t.cost)}, ${int(t.sales)} vendas) não bate com o total do RedTrack (${money(p.camp.cost)}, ${int(p.camp.sales)} vendas) — confira se o copy veio inteiro`;
        toast(`${replaced ? 'Atualizada' : 'Adicionada'}: ${c.name} — ${ads.length} anúncios, ${money(campTotals(c).cost)}, ROAS ${dot2(t.roas)}. ${check}`, okCost && okSales ? 'success' : 'error');
        return true;
    }
    async function openPaste() {
        const v = await EGXDialog.form({
            title: '📋 Colar campanha do RedTrack',
            okLabel: 'Adicionar',
            wide: true,
            message: 'Copie no RedTrack a linha da campanha e as linhas dos anúncios dela (uma campanha por vez) e cole aqui. Se a campanha já estiver no relatório, os números dela são atualizados.',
            fields: [{ id: 'text', type: 'textarea', rows: 12, label: 'Texto copiado do RedTrack', placeholder: 'TEST 04_12_26_BM221_CA01_TADS_ABO#1_LINFLORA_BR_DR\n$1.43\n17\n$189.42\n6\n…\nLFRAD1005-V1\n$0.00\n…' }],
            validate: x => (!String(x.text || '').trim() ? 'Cole o texto do RedTrack.' : !parseRedTrack(x.text)?.ads.length ? 'Não encontrei campanha + anúncios nesse texto.' : ''),
        });
        if (v) applyRedTrack(v.text);
    }
    // Ctrl V direto na aba (fora de um campo) também cola a campanha
    document.addEventListener('paste', e => {
        if (root.classList.contains('hidden') || e.target.closest?.('input, textarea, select, [contenteditable="true"], .egx-dialog')) return;
        const text = e.clipboardData?.getData('text') || '';
        const p = parseRedTrack(text);
        if (!p?.ads.length) return;
        e.preventDefault();
        applyRedTrack(text);
    });

    /* ---------- Render geral ---------- */
    function renderAll() {
        $id('rp-date').value = st.date || today();
        $id('rp-notes').value = st.notes || '';
        root.querySelectorAll('[data-opt]').forEach(c => (c.checked = !!st.opts[c.dataset.opt]));
        if ($id('rp-style')) $id('rp-style').value = st.opts.style === 'detailed' ? 'detailed' : 'simple';
        renderCamps();
        renderKpis();
        renderHistory();
        renderSuggestions();
        renderText();
    }

    /* ---------- Eventos ---------- */
    campsEl.addEventListener('input', e => {
        const t = e.target;
        const f = t.dataset.f;
        if (!f) return;
        const campEl = t.closest('[data-camp]');
        const c = st.camps.find(x => x.id === campEl?.dataset.camp);
        if (!c) return;
        if (f === 'campName') c.name = t.value;
        else {
            const a = c.ads.find(x => x.id === t.closest('.rp-ad')?.dataset.ad);
            if (!a) return;
            a[f] = t.value;
        }
        save();
        refreshLive(c.id, t.closest('.rp-ad')?.dataset.ad);
    });
    campsEl.addEventListener('change', e => {
        if (e.target.dataset.f === 'action') {
            const c = st.camps.find(x => x.id === e.target.closest('[data-camp]')?.dataset.camp);
            const a = c?.ads.find(x => x.id === e.target.closest('.rp-ad')?.dataset.ad);
            if (a) {
                a.action = e.target.value;
                save();
                renderText();
            }
        }
    });
    // Enter: no anúncio → próximo anúncio (cria se for o último); no nome da campanha → primeiro anúncio
    campsEl.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.target.tagName === 'SELECT') return;
        const t = e.target;
        const campId = t.closest('[data-camp]')?.dataset.camp;
        if (!campId) return;
        e.preventDefault();
        if (t.dataset.f === 'campName') {
            campsEl.querySelector(`.rp-camp[data-camp="${campId}"] .rp-in-name`)?.focus();
            return;
        }
        const rows = [...campsEl.querySelectorAll(`.rp-camp[data-camp="${campId}"] .rp-ad`)];
        const i = rows.indexOf(t.closest('.rp-ad'));
        if (i < rows.length - 1) rows[i + 1].querySelector(`[data-f="${t.dataset.f}"]`)?.focus();
        else addAd(campId);
    });
    campsEl.addEventListener('click', async e => {
        const addBtn = e.target.closest('[data-add-ad]');
        if (addBtn) return addAd(addBtn.dataset.addAd);
        const delAd = e.target.closest('[data-del-ad]');
        if (delAd) {
            const c = st.camps.find(x => x.id === delAd.closest('[data-camp]').dataset.camp);
            const id = delAd.closest('.rp-ad').dataset.ad;
            c.ads = c.ads.filter(a => a.id !== id);
            save();
            renderCamps();
            renderKpis();
            renderText();
            return;
        }
        const delCamp = e.target.closest('[data-del-camp]');
        if (delCamp) {
            const c = st.camps.find(x => x.id === delCamp.closest('[data-camp]').dataset.camp);
            const filled = c.ads.some(a => a.name || a.cost || a.roas || a.ic);
            if (filled && !(await EGXDialog.confirm(`Remover a campanha${c.name ? ` “${c.name}”` : ''} e os ${c.ads.length} anúncio(s) dela?`, { okLabel: 'Remover', danger: true }))) return;
            st.camps = st.camps.filter(x => x !== c);
            save();
            renderAll();
        }
    });
    $id('rp-btn-add-camp').addEventListener('click', () => addCamp());
    $id('rp-empty-add').addEventListener('click', () => addCamp());
    $id('rp-empty-repeat').addEventListener('click', repeatStructure);
    $id('rp-btn-paste').addEventListener('click', openPaste);
    $id('rp-empty-paste').addEventListener('click', openPaste);
    $id('rp-btn-repeat').addEventListener('click', repeatStructure);
    $id('rp-btn-goals').addEventListener('click', openGoals);
    $id('rp-btn-clear').addEventListener('click', async () => {
        if (!st.camps.length && !st.notes) return toast('Não há nada para limpar.', 'info');
        if (!(await EGXDialog.confirm('Limpar o relatório de hoje? Campanhas, anúncios e observações saem; as metas e o histórico salvo continuam.', { okLabel: 'Limpar', danger: true }))) return;
        st.camps = [];
        st.notes = '';
        st.date = today();
        textEdited = false;
        save();
        renderAll();
        toast('Relatório limpo.', 'success');
    });
    $id('rp-date').addEventListener('change', e => {
        st.date = e.target.value || today();
        save();
        renderAll();
    });
    root.addEventListener('change', e => {
        if (e.target.id === 'rp-style') {
            st.opts.style = e.target.value;
            save();
            renderText(true);
            return;
        }
        if (!e.target.dataset.opt) return;
        st.opts[e.target.dataset.opt] = e.target.checked;
        save();
        renderText();
    });
    let notesT = 0;
    $id('rp-notes').addEventListener('input', () => {
        st.notes = $id('rp-notes').value;
        clearTimeout(notesT);
        notesT = setTimeout(() => {
            save();
            renderText();
        }, 250);
    });
    textEl.addEventListener('input', () => {
        textEdited = true;
        $id('rp-text-state').textContent = '✎ editado à mão — ↻ Refazer para atualizar';
    });
    $id('rp-btn-regen').addEventListener('click', () => renderText(true));
    async function doCopy() {
        if (!allAds().some(a => a.name.trim())) return toast('Adicione ao menos um anúncio.', 'info');
        await copyText(textEl.value);
        window.EGXFlash?.(textEl);
        toast('Texto copiado. É só colar no WhatsApp.', 'success');
    }
    $id('rp-btn-copy').addEventListener('click', doCopy);
    // Ctrl Enter em qualquer campo da aba = copiar o texto
    root.addEventListener('keydown', e => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target !== textEl) {
            e.preventDefault();
            doCopy();
        }
    });
    $id('rp-btn-wa').addEventListener('click', () => {
        if (!textEl.value.trim()) return toast('Nada para enviar ainda.', 'info');
        window.open('https://api.whatsapp.com/send?text=' + encodeURIComponent(textEl.value), '_blank', 'noopener');
    });
    $id('rp-btn-save').addEventListener('click', saveHistory);
    $id('rp-history-list').addEventListener('click', async e => {
        const c = e.target.closest('[data-h-copy]'),
            d = e.target.closest('[data-h-del]');
        if (c) {
            const h = st.history.find(x => x.id === c.dataset.hCopy);
            if (h?.text) {
                await copyText(h.text);
                toast(`Texto de ${ddmmyyyy(h.date)} copiado.`, 'success');
            }
        } else if (d) {
            const h = st.history.find(x => x.id === d.dataset.hDel);
            if (h && (await EGXDialog.confirm(`Excluir o relatório salvo de ${ddmmyyyy(h.date)}?`, { okLabel: 'Excluir', danger: true }))) {
                st.history = st.history.filter(x => x.id !== h.id);
                save();
                renderAll();
            }
        }
    });
    // Tarefas concluídas entram em "Ações do dia": atualiza ao voltar para a aba
    window.addEventListener('egx:section', e => {
        if (e.detail?.tab === 'nav-tab-report') {
            renderSuggestions();
            renderText();
        }
    });

    /* ---------- Projeto ---------- */
    const api = {
        file: 'report.json',
        exportData: () => (projectMode ? JSON.parse(JSON.stringify(st)) : null),
        importData: d => {
            projectMode = true;
            st = normalizeState(d);
            if (st.date !== today() && !st.camps.some(c => c.ads.some(a => a.cost || a.roas || a.ic))) st.date = today();
            textEdited = false;
            renderAll();
        },
        clear: () => api.importData(null),
        detach: () => {
            projectMode = false;
            st = loadGeneral();
            textEdited = false;
            renderAll();
        },
        addCampaign: () => addCamp(),
        paste: () => openPaste(),
        repeat: () => repeatStructure(),
    };
    window.EGXReportBridge = api;
    window.EGXModules?.register('report', api);
    st = loadGeneral();
    renderAll();
})();
