"use strict";
// ===============================================================
// SK YOUTH MANAGEMENT SYSTEM - SUPABASE CONTROLLER
// Municipality of Malungon, Province of Sarangani
// ===============================================================
let USER_ROLE = 'Barangay User';
let USER_BRGY = '';
let USERNAME = 'User';
let CURRENT_UID = null;
let authVerified = false;
let appBooted = false;
const APP_VERSION = 'v2.0.0';
let syncToastShown = false;
const safeGet = (obj, searchKey) => {
    if (!obj)
        return '';
    const target = searchKey.toLowerCase();
    const key = Object.keys(obj).find(k => k.trim().toLowerCase() === target);
    return key && obj[key] !== null && obj[key] !== undefined ? String(obj[key]) : '';
};
function logout() {
    authVerified = false;
    CURRENT_UID = null;
    window.CURRENT_USER_CONTEXT = null;
    if (supabaseClient?.auth) {
        supabaseClient.auth.signOut().catch(() => { }).finally(() => {
            window.location.replace('login.html');
        });
    }
    else {
        window.location.replace('login.html');
    }
}
function maybeBootDashboard() {
    if (authVerified && googleChartsLoaded && !appBooted) {
        appBooted = true;
        initializeApp();
    }
}
async function verifySupabaseSession(session) {
    if (!session?.user || !supabaseClient) {
        window.location.replace('login.html');
        return;
    }
    try {
        const { data: userRow, error } = await supabaseClient
            .from('users')
            .select('*')
            .eq('uid', session.user.id)
            .maybeSingle();
        if (error)
            throw error;
        if (!userRow) {
            console.warn('[Auth Monitor] User profile missing in database. Signing out.');
            logout();
            return;
        }
        const userData = mapUserFromDb(userRow);
        if (!userData || userData.status !== 'Approved' || userData.isApproved !== true) {
            console.warn(`[Auth Monitor] Account status is ${userData?.status || 'Unknown'}. Signing out.`);
            logout();
            return;
        }
        USER_ROLE = userData.role === 'Admin' ? 'Admin' : 'Barangay User';
        USER_BRGY = USER_ROLE === 'Admin' ? 'All' : (userData.barangay || '');
        USERNAME = userData.username || userData.email || session.user.email || 'User';
        CURRENT_UID = session.user.id;
        window.CURRENT_USER_CONTEXT = {
            uid: CURRENT_UID || '',
            role: USER_ROLE,
            barangay: USER_BRGY,
            username: USERNAME
        };
        if (USER_ROLE !== 'Admin' && !USER_BRGY) {
            console.warn('[Auth Monitor] Barangay user missing assigned jurisdiction. Signing out.');
            logout();
            return;
        }
        authVerified = true;
        maybeBootDashboard();
    }
    catch (err) {
        console.error('[Auth Monitor] Verification failed:', err);
        logout();
    }
}
if (supabaseClient?.auth) {
    supabaseClient.auth.getSession().then(({ data: { session } }) => {
        verifySupabaseSession(session);
    });
    supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT' || !session) {
            window.location.replace('login.html');
        }
    });
}
else {
    window.location.replace('login.html');
}
// --- Global State ---
let globalData = [];
let filteredData = [];
let filteredTableData = [];
let currentPage = 1;
let rowsPerPage = 10;
let currentSortField = null;
let currentSortAsc = true;
let googleChartsLoaded = false;
let currentReportType = 'masterlist';
let currentEditData = null;
let currentChartData = null;
let pendingCsvRecords = [];
// Clock
setInterval(() => {
    const now = new Date();
    const clockEl = document.getElementById('clock');
    const versionEl = document.getElementById('appVersionBadge');
    if (versionEl)
        versionEl.textContent = `Version ${APP_VERSION}`;
    if (clockEl) {
        clockEl.innerText = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
}, 1000);
if (typeof google !== 'undefined' && google.charts) {
    google.charts.load('current', { packages: ['corechart'] });
    google.charts.setOnLoadCallback(() => {
        googleChartsLoaded = true;
        maybeBootDashboard();
    });
}
document.addEventListener('DOMContentLoaded', () => {
    const dropZone = document.getElementById('dropZone');
    if (dropZone) {
        ['dragenter', 'dragover'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropZone.classList.add('dragover');
            }, false);
        });
        ['dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropZone.classList.remove('dragover');
            }, false);
        });
        dropZone.addEventListener('drop', (e) => {
            const files = e.dataTransfer?.files;
            if (files && files.length > 0) {
                handleCsvFileSelected(files[0]);
            }
        }, false);
    }
});
// --- CORE DATA ENGINE (SUPABASE) ---
function updateTotalRecordsLabel() {
    const totalRecordsLabel = document.getElementById('totalRecordsLabel');
    if (totalRecordsLabel) {
        totalRecordsLabel.textContent = `${globalData.length} total records in Supabase`;
    }
}
async function initializeApp() {
    if (!authVerified)
        return;
    const tbody = document.getElementById('registryTableBody');
    if (tbody) {
        tbody.innerHTML = Array(5)
            .fill('')
            .map(() => '<tr><td colspan="8" class="p-3"><div class="skeleton skeleton-text w-100"></div></td></tr>')
            .join('');
    }
    applyRoleBasedUI();
    try {
        const barangayFilter = USER_ROLE !== 'Admin' && USER_BRGY && USER_BRGY !== 'All' ? USER_BRGY : null;
        const rawRecords = await fetchAllYouthProfiles(barangayFilter);
        globalData = rawRecords.map(data => {
            const dob = data['Date of Birth'];
            if (dob) {
                const liveAge = calculateAgeFromDob(dob);
                if (liveAge !== null) {
                    data.calculatedAge = liveAge;
                    data.ageBracket = getAgeBracketLabel(liveAge);
                }
            }
            return data;
        });
        const filterOptions = extractFilterOptions(globalData);
        populateFilters(filterOptions, true);
        applyFilters();
        if (USER_ROLE === 'Admin') {
            checkPendingSync();
            checkPendingUsersCount();
        }
        updateTotalRecordsLabel();
    }
    catch (err) {
        console.error('[Supabase Error]:', err);
        uiAlert({ type: 'error', title: 'Connection Error', text: 'Could not fetch data from Supabase. ' + (err?.message || '') });
    }
}
function applyRoleBasedUI() {
    const roleBadge = document.getElementById('userRoleBadge');
    if (roleBadge) {
        if (USER_ROLE === 'Admin') {
            roleBadge.innerHTML = '<i class="bi bi-shield-check" aria-hidden="true"></i><span>Admin &bull; All Barangays</span>';
        }
        else {
            roleBadge.innerHTML = `<i class="bi bi-geo-alt-fill" aria-hidden="true"></i><span>SK Council &bull; ${escapeHtml(USER_BRGY || 'Barangay')}</span>`;
        }
    }
    const tabUsersNav = document.getElementById('tab-users-nav-item');
    const tabDatabaseNav = document.getElementById('tab-database-nav-item');
    if (USER_ROLE === 'Admin') {
        if (tabUsersNav)
            tabUsersNav.style.display = 'list-item';
        if (tabDatabaseNav)
            tabDatabaseNav.style.display = 'list-item';
        checkPendingUsersCount();
        loadCloudDbSettings();
    }
    else {
        if (tabUsersNav)
            tabUsersNav.style.display = 'none';
        if (tabDatabaseNav)
            tabDatabaseNav.style.display = 'none';
        const brgyHeader = document.querySelector('.brand-section p');
        if (brgyHeader)
            brgyHeader.innerText = `Barangay ${USER_BRGY}, Municipality of Malungon`;
        const filterBrgy = document.getElementById('barangayFilter');
        if (filterBrgy) {
            filterBrgy.innerHTML = '';
            const opt = document.createElement('option');
            opt.value = USER_BRGY;
            opt.textContent = USER_BRGY;
            filterBrgy.appendChild(opt);
            filterBrgy.disabled = true;
        }
        const reportBrgy = document.getElementById('reportBarangaySelect');
        if (reportBrgy) {
            reportBrgy.innerHTML = '';
            const opt = document.createElement('option');
            opt.value = USER_BRGY;
            opt.textContent = USER_BRGY;
            reportBrgy.appendChild(opt);
            reportBrgy.disabled = true;
        }
        const btnSyncWeb = document.getElementById('btnSyncWeb');
        if (btnSyncWeb)
            btnSyncWeb.style.setProperty('display', 'none', 'important');
    }
}
function extractFilterOptions(data) {
    const barangays = Array.from(new Set(data.map(r => String(r.Barangay || '').trim()).filter(Boolean))).sort();
    const tribes = Array.from(new Set(data.map(r => String(r.Tribe || '').trim()).filter(t => t && t !== 'Not Specified' && t !== 'none'))).sort();
    return { barangays, tribes };
}
function computeDashboardStats(data) {
    const stats = {
        totalRecords: data.length,
        qualifiedYouth: 0,
        totalYouth: 0,
        overAgedCount: 0,
        totalBarangays: new Set(data.map(r => r.Barangay).filter(Boolean)).size,
        genderCount: { Male: 0, Female: 0 },
        qualifiedGender: { Male: 0, Female: 0 },
        organizationMembers: 0,
        tribeCount: new Set(data.map(r => r.Tribe).filter(t => t && t !== 'Not Specified')).size
    };
    data.forEach(record => {
        const age = record.calculatedAge;
        if (age !== null && age >= 15 && age <= 30) {
            stats.qualifiedYouth++;
            if (record.Sex === 'Male')
                stats.qualifiedGender.Male++;
            if (record.Sex === 'Female')
                stats.qualifiedGender.Female++;
        }
        else if (age !== null && age > 30) {
            stats.overAgedCount++;
        }
        if (record.Sex === 'Male')
            stats.genderCount.Male++;
        if (record.Sex === 'Female')
            stats.genderCount.Female++;
        if (record['Member of Youth Organization'] && String(record['Member of Youth Organization']).toLowerCase().includes('yes')) {
            stats.organizationMembers++;
        }
    });
    stats.totalYouth = stats.qualifiedYouth;
    return stats;
}
function computeChartData(data) {
    const countByKey = (key) => {
        const counts = {};
        data.forEach(r => {
            const k = String(r[key] || 'Unknown');
            counts[k] = (counts[k] || 0) + 1;
        });
        return Object.entries(counts).sort((a, b) => b[1] - a[1]);
    };
    const countMultiKey = (key, maxItems = 8) => {
        const counts = {};
        data.forEach(r => {
            const raw = safeGet(r, key).trim();
            if (!raw || raw.toLowerCase() === 'none' || raw.toLowerCase() === 'n/a')
                return;
            raw.split(/[,;|/]+/).map(s => s.trim()).filter(Boolean).forEach(token => {
                counts[token] = (counts[token] || 0) + 1;
            });
        });
        return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, maxItems);
    };
    return {
        barangay: countByKey('Barangay'),
        education: countByKey('Highest Educational Attainment'),
        employment: countByKey('Employment Status'),
        ageBracket: countByKey('ageBracket'),
        tribe: countByKey('Tribe'),
        sector: countByKey('Youth Sector'),
        desiredPrograms: countMultiKey('Desired Programs', 8),
        announcementMode: countMultiKey('Preferred Announcement Mode', 6)
    };
}
function updateSitioDropdown(selectedBarangay = '') {
    const sitioSelect = document.getElementById('sitioFilter');
    if (!sitioSelect)
        return;
    const currentVal = sitioSelect.value;
    while (sitioSelect.options.length > 1)
        sitioSelect.remove(1);
    const sourceData = selectedBarangay
        ? globalData.filter(r => (r.Barangay || '').trim() === selectedBarangay.trim())
        : globalData;
    const uniqueSitios = Array.from(new Set(sourceData
        .map(r => safeGet(r, 'sitio/purok').trim())
        .filter(s => s !== '' && s.toLowerCase() !== 'unknown' && s.toLowerCase() !== 'n/a'))).sort();
    uniqueSitios.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item;
        opt.textContent = item;
        sitioSelect.appendChild(opt);
    });
    sitioSelect.value = uniqueSitios.includes(currentVal) ? currentVal : '';
}
function populateFilters(filters, preserveSelection = false) {
    const repopulateSelect = (id, items) => {
        const select = document.getElementById(id);
        if (!select)
            return;
        const prev = preserveSelection ? select.value : '';
        while (select.options.length > 1)
            select.remove(1);
        items.forEach(item => {
            const opt = document.createElement('option');
            opt.value = item;
            opt.textContent = item;
            select.appendChild(opt);
        });
        if (preserveSelection && prev && items.includes(prev)) {
            select.value = prev;
        }
    };
    if (USER_ROLE === 'Admin') {
        repopulateSelect('barangayFilter', filters.barangays);
        repopulateSelect('reportBarangaySelect', filters.barangays);
        const brgySelect = document.getElementById('barangayFilter');
        if (brgySelect && !brgySelect.dataset.hasChangeListener) {
            brgySelect.addEventListener('change', () => updateSitioDropdown(brgySelect.value));
            brgySelect.dataset.hasChangeListener = 'true';
        }
    }
    const activeBrgy = USER_ROLE === 'Admin'
        ? (document.getElementById('barangayFilter')?.value || '')
        : USER_BRGY;
    updateSitioDropdown(activeBrgy);
    bindFilterAutoApply();
    repopulateSelect('tribeFilter', filters.tribes);
    repopulateSelect('reportTribeSelect', filters.tribes);
}
function updateFilterSummary() {
    const resultBadge = document.getElementById('filterResultBadge');
    const chipsBar = document.getElementById('activeFiltersBar');
    if (resultBadge) {
        resultBadge.textContent = `Showing ${filteredData.length.toLocaleString()} of ${globalData.length.toLocaleString()} records`;
    }
    if (!chipsBar)
        return;
    const chips = [];
    const brgy = USER_ROLE === 'Admin'
        ? document.getElementById('barangayFilter')?.value
        : USER_BRGY;
    const sitio = document.getElementById('sitioFilter')?.value;
    const sex = document.getElementById('sexFilter')?.value;
    const tribe = document.getElementById('tribeFilter')?.value;
    const eligibilityEl = document.getElementById('eligibilityFilter');
    const eligibilityText = eligibilityEl?.options[eligibilityEl.selectedIndex]?.text;
    if (brgy)
        chips.push(`Barangay: ${brgy}`);
    if (sitio)
        chips.push(`Sitio/Purok: ${sitio}`);
    if (sex)
        chips.push(`Sex: ${sex}`);
    if (tribe)
        chips.push(`Tribe: ${tribe}`);
    if (eligibilityEl && eligibilityEl.value !== 'all' && eligibilityText)
        chips.push(`Eligibility: ${eligibilityText}`);
    if (chips.length === 0) {
        chipsBar.classList.add('d-none');
        chipsBar.innerHTML = '';
    }
    else {
        chipsBar.classList.remove('d-none');
        chipsBar.innerHTML = `<span class="small text-muted fw-semibold me-1">Active:</span>${chips.map(c => `<span class="filter-chip">${escapeHtml(c)}</span>`).join('')}`;
    }
}
function bindFilterAutoApply() {
    const filterIds = ['barangayFilter', 'sitioFilter', 'sexFilter', 'tribeFilter', 'eligibilityFilter'];
    filterIds.forEach(id => {
        const el = document.getElementById(id);
        if (!el || el.dataset.autoFilterBound)
            return;
        el.addEventListener('change', () => {
            if (id === 'barangayFilter') {
                updateSitioDropdown(el.value);
            }
            applyFilters();
        });
        el.dataset.autoFilterBound = 'true';
    });
}
function applyFilters() {
    const barangay = USER_ROLE === 'Admin'
        ? (document.getElementById('barangayFilter')?.value || '')
        : USER_BRGY;
    const sitio = document.getElementById('sitioFilter')?.value || '';
    const sex = document.getElementById('sexFilter')?.value || '';
    const tribe = document.getElementById('tribeFilter')?.value || '';
    const eligibility = document.getElementById('eligibilityFilter')?.value || 'all';
    filteredData = globalData.filter(record => {
        const age = record.calculatedAge;
        if (barangay && record.Barangay !== barangay)
            return false;
        if (sitio && safeGet(record, 'sitio/purok').trim() !== sitio)
            return false;
        if (sex && record.Sex !== sex)
            return false;
        if (tribe && record.Tribe !== tribe)
            return false;
        if (eligibility === 'qualified' && (age === null || age < 15 || age > 30))
            return false;
        if (eligibility === 'overaged' && (age === null || age <= 30))
            return false;
        return true;
    });
    const searchTerm = (document.getElementById('tableSearch')?.value || '').trim();
    if (searchTerm) {
        filterTable();
    }
    else {
        filteredTableData = [...filteredData];
        currentPage = 1;
        renderTable();
    }
    const stats = computeDashboardStats(filteredData);
    currentChartData = computeChartData(filteredData);
    renderDashboardStats(stats);
    renderCharts(currentChartData);
    updateFilterSummary();
}
function clearFilters() {
    if (USER_ROLE === 'Admin') {
        const b = document.getElementById('barangayFilter');
        if (b)
            b.value = '';
    }
    const sitioEl = document.getElementById('sitioFilter');
    const sexEl = document.getElementById('sexFilter');
    const tribeEl = document.getElementById('tribeFilter');
    const eligEl = document.getElementById('eligibilityFilter');
    if (sitioEl)
        sitioEl.value = '';
    if (sexEl)
        sexEl.value = '';
    if (tribeEl)
        tribeEl.value = '';
    if (eligEl)
        eligEl.value = 'qualified';
    updateSitioDropdown(USER_ROLE === 'Admin' ? '' : USER_BRGY);
    applyFilters();
}
function isIncompleteProfile(r) {
    return !safeGet(r, 'Date of Birth').trim() || !safeGet(r, 'Sex').trim() || !safeGet(r, 'Contact Number').trim();
}
function renderDashboardStats(stats) {
    const total = filteredData.length;
    let employedCount = 0;
    let unemployedCount = 0;
    let inSchoolCount = 0;
    let osyCount = 0;
    let incompleteCount = 0;
    const barangayCounts = {};
    const topBarangay = { name: 'N/A', count: 0 };
    const sitioCounts = {};
    const topSitio = { name: 'N/A', count: 0 };
    filteredData.forEach(r => {
        const empStatus = safeGet(r, 'employment status').toLowerCase();
        if (empStatus === 'employed' || empStatus === 'self-employed')
            employedCount++;
        else if (empStatus.includes('unemployed') || empStatus.includes('seeking'))
            unemployedCount++;
        const eduStatus = safeGet(r, 'educational status').toLowerCase();
        if (eduStatus.includes('in-school') || eduStatus.includes('in school'))
            inSchoolCount++;
        else if (eduStatus.includes('out-of-school') || eduStatus.includes('out of school') || eduStatus.includes('osy'))
            osyCount++;
        if (isIncompleteProfile(r))
            incompleteCount++;
        const brgy = r.Barangay || 'Unknown';
        barangayCounts[brgy] = (barangayCounts[brgy] || 0) + 1;
        if (barangayCounts[brgy] > topBarangay.count) {
            topBarangay.name = brgy;
            topBarangay.count = barangayCounts[brgy];
        }
        const sitio = safeGet(r, 'sitio/purok').trim();
        if (sitio !== '' && sitio.toLowerCase() !== 'unknown' && sitio.toLowerCase() !== 'n/a') {
            sitioCounts[sitio] = (sitioCounts[sitio] || 0) + 1;
            if (sitioCounts[sitio] > topSitio.count) {
                topSitio.name = sitio;
                topSitio.count = sitioCounts[sitio];
            }
        }
    });
    const employmentPercent = total > 0 ? `${((employedCount / total) * 100).toFixed(1)}%` : '0%';
    const topBrgyPercent = total > 0 ? `${((topBarangay.count / total) * 100).toFixed(1)}%` : '0%';
    const inSchoolPercent = total > 0 ? `${((inSchoolCount / total) * 100).toFixed(1)}%` : '0%';
    const topSitioPercent = total > 0 ? `${((topSitio.count / total) * 100).toFixed(1)}%` : '0%';
    const createCard = (title, value, subtext, icon, colorClass, bgClass) => `
    <div class="col-md-3">
      <div class="stat-card" style="border-left: 4px solid ${colorClass}">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <div class="stat-label">${title}</div>
          <div class="stat-icon-wrapper" style="background-color: ${bgClass}; color: ${colorClass}"><i class="bi ${icon}"></i></div>
        </div>
        <div class="stat-number">${value}</div>
        ${subtext ? `<div class="stat-subtext">${subtext}</div>` : ''}
      </div>
    </div>
  `;
    const genderSubtext = `Male: ${stats.qualifiedGender.Male} | Female: ${stats.qualifiedGender.Female}`;
    const cardsHtml = USER_ROLE === 'Admin'
        ? [
            createCard('Total Youth', stats.totalYouth, genderSubtext, 'bi-people-fill', '#2563eb', 'var(--primary-light)'),
            createCard('Educational Status', inSchoolPercent, `${inSchoolCount} In-School Youths`, 'bi-book-fill', '#10b981', 'var(--success-soft)'),
            createCard('Employment', employmentPercent, `${employedCount} out of ${total} Employed`, 'bi-briefcase-fill', '#f59e0b', 'var(--warning-soft)'),
            createCard('Top Brgy', topBrgyPercent, `${escapeHtml(topBarangay.name)} (${topBarangay.count} youths)`, 'bi-award-fill', '#ef4444', 'var(--danger-soft)')
        ].join('')
        : [
            createCard('Total Youth', stats.totalYouth, genderSubtext, 'bi-people-fill', '#2563eb', 'var(--primary-light)'),
            createCard('Educational Status', inSchoolPercent, `${inSchoolCount} In-School Youths`, 'bi-book-fill', '#10b981', 'var(--success-soft)'),
            createCard('Employment', employmentPercent, `${employedCount} out of ${total} Employed`, 'bi-briefcase-fill', '#f59e0b', 'var(--warning-soft)'),
            createCard('Top Sitio/Purok', topSitioPercent, `${escapeHtml(topSitio.name)} (${topSitio.count} youths)`, 'bi-house-heart-fill', '#ef4444', 'var(--danger-soft)')
        ].join('');
    const statsContainer = document.getElementById('dashboardStats');
    if (statsContainer)
        statsContainer.innerHTML = cardsHtml;
    const secondaryContainer = document.getElementById('dashboardSecondaryStats');
    if (secondaryContainer) {
        const osyPct = total > 0 ? `${((osyCount / total) * 100).toFixed(1)}%` : '0%';
        const unempPct = total > 0 ? `${((unemployedCount / total) * 100).toFixed(1)}%` : '0%';
        secondaryContainer.innerHTML = `
      <div class="col-md-4">
        <div class="stat-card py-3" style="border-left: 4px solid #6366f1;">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <div class="stat-label">Out-of-School Youth (OSY)</div>
              <div class="stat-number fs-4 mb-0">${osyCount.toLocaleString()} <small class="fs-6 text-muted fw-normal">(${osyPct})</small></div>
            </div>
            <div class="stat-icon-wrapper" style="background-color: var(--primary-light); color: #6366f1;"><i class="bi bi-mortarboard"></i></div>
          </div>
        </div>
      </div>
      <div class="col-md-4">
        <div class="stat-card py-3" style="border-left: 4px solid #ec4899;">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <div class="stat-label">Unemployed / Seeking Work</div>
              <div class="stat-number fs-4 mb-0">${unemployedCount.toLocaleString()} <small class="fs-6 text-muted fw-normal">(${unempPct})</small></div>
            </div>
            <div class="stat-icon-wrapper" style="background-color: var(--danger-soft); color: #ec4899;"><i class="bi bi-person-workspace"></i></div>
          </div>
        </div>
      </div>
      <div class="col-md-4">
        <div class="stat-card py-3" role="button" tabindex="0" onclick="filterIncompleteInRegistry()" title="Click to review incomplete profiles in Registry" style="border-left: 4px solid #f59e0b; cursor: pointer;">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <div class="stat-label">Incomplete Profiles <span class="text-primary small">(Review &rarr;)</span></div>
              <div class="stat-number fs-4 mb-0">${incompleteCount.toLocaleString()} <small class="fs-6 text-muted fw-normal">missing DOB/Sex/Contact</small></div>
            </div>
            <div class="stat-icon-wrapper" style="background-color: var(--warning-soft); color: #f59e0b;"><i class="bi bi-exclamation-triangle-fill"></i></div>
          </div>
        </div>
      </div>
    `;
    }
}
function renderCharts(charts) {
    if (!googleChartsLoaded || !charts || typeof google === 'undefined')
        return;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#475569';
    const gridColor = isDark ? '#1f2937' : '#e2e8f0';
    const commonOpts = {
        backgroundColor: 'transparent',
        chartArea: { width: '85%', height: '75%' },
        legend: { position: 'bottom', textStyle: { fontSize: 11, color: textColor } },
        hAxis: { textStyle: { color: textColor, fontSize: 11 }, gridlines: { color: gridColor } },
        vAxis: { textStyle: { color: textColor, fontSize: 11 }, gridlines: { color: gridColor }, baselineColor: gridColor },
        pieSliceBorderColor: isDark ? '#111827' : '#ffffff',
        colors: ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'],
        fontName: 'Public Sans'
    };
    const safeArray = (arr, header1, header2) => {
        if (!arr || arr.length === 0)
            return [[header1, header2], ['None', 0]];
        return [[header1, header2], ...arr];
    };
    const brgyEl = document.getElementById('barangayChart');
    if (brgyEl) {
        const brgyData = google.visualization.arrayToDataTable(safeArray(charts.barangay, 'Barangay', 'Count'));
        const brgyChart = new google.visualization.ColumnChart(brgyEl);
        brgyChart.draw(brgyData, {
            ...commonOpts,
            legend: { position: 'none' },
            colors: ['#3b82f6'],
            hAxis: { slantedText: true, slantedTextAngle: 45, textStyle: { fontSize: 10, color: textColor } }
        });
        if (USER_ROLE === 'Admin') {
            google.visualization.events.addListener(brgyChart, 'select', () => {
                const sel = brgyChart.getSelection();
                if (!sel || sel.length === 0 || sel[0].row === null)
                    return;
                const clickedBrgy = brgyData.getValue(sel[0].row, 0);
                if (!clickedBrgy || clickedBrgy === 'None')
                    return;
                const brgyFilterEl = document.getElementById('barangayFilter');
                if (brgyFilterEl) {
                    brgyFilterEl.value = brgyFilterEl.value === clickedBrgy ? '' : clickedBrgy;
                    updateSitioDropdown(brgyFilterEl.value);
                    applyFilters();
                }
            });
        }
    }
    const empEl = document.getElementById('employmentChart');
    if (empEl)
        new google.visualization.PieChart(empEl).draw(google.visualization.arrayToDataTable(safeArray(charts.employment, 'Status', 'Count')), { ...commonOpts, pieHole: 0.4 });
    const eduEl = document.getElementById('educationChart');
    if (eduEl)
        new google.visualization.PieChart(eduEl).draw(google.visualization.arrayToDataTable(safeArray(charts.education, 'Level', 'Count')), commonOpts);
    const ageEl = document.getElementById('ageChart');
    if (ageEl)
        new google.visualization.ColumnChart(ageEl).draw(google.visualization.arrayToDataTable(safeArray(charts.ageBracket, 'Age', 'Count')), { ...commonOpts, legend: { position: 'none' }, colors: ['#8b5cf6'] });
    const tribeEl = document.getElementById('tribeChart');
    if (tribeEl) {
        const tribeData = google.visualization.arrayToDataTable(safeArray(charts.tribe, 'Tribe', 'Count'));
        const tribeChart = new google.visualization.PieChart(tribeEl);
        tribeChart.draw(tribeData, { ...commonOpts, pieHole: 0.4 });
        google.visualization.events.addListener(tribeChart, 'select', () => {
            const sel = tribeChart.getSelection();
            if (!sel || sel.length === 0 || sel[0].row === null)
                return;
            const clickedTribe = tribeData.getValue(sel[0].row, 0);
            if (!clickedTribe || clickedTribe === 'None')
                return;
            const tribeFilterEl = document.getElementById('tribeFilter');
            if (tribeFilterEl && Array.from(tribeFilterEl.options).some(o => o.value === clickedTribe)) {
                tribeFilterEl.value = tribeFilterEl.value === clickedTribe ? '' : clickedTribe;
                applyFilters();
            }
        });
    }
    const sectorEl = document.getElementById('sectorChart');
    if (sectorEl)
        new google.visualization.PieChart(sectorEl).draw(google.visualization.arrayToDataTable(safeArray(charts.sector, 'Sector', 'Count')), { ...commonOpts, pieHole: 0.4, colors: ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e'] });
    const programsEl = document.getElementById('programsChart');
    if (programsEl) {
        new google.visualization.BarChart(programsEl).draw(google.visualization.arrayToDataTable(safeArray(charts.desiredPrograms, 'Program', 'Requests')), { ...commonOpts, legend: { position: 'none' }, colors: ['#0ea5e9'], chartArea: { width: '62%', height: '78%' } });
    }
    const outreachEl = document.getElementById('outreachChart');
    if (outreachEl) {
        new google.visualization.PieChart(outreachEl).draw(google.visualization.arrayToDataTable(safeArray(charts.announcementMode, 'Channel', 'Count')), { ...commonOpts, pieHole: 0.45, colors: ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899'] });
    }
}
function jumpToFilteredRegistry() {
    const registryTabBtn = document.getElementById('tab-registry');
    if (registryTabBtn)
        bootstrap.Tab.getOrCreateInstance(registryTabBtn).show();
}
function filterIncompleteInRegistry() {
    filteredTableData = filteredData.filter(isIncompleteProfile);
    currentPage = 1;
    renderTable();
    jumpToFilteredRegistry();
    uiToast('info', 'Incomplete Profiles', `Showing ${filteredTableData.length} profile(s) missing DOB, Sex, or Contact.`);
}
function openEprofilingShareModal() {
    const select = document.getElementById('shareBrgySelect');
    if (!select)
        return;
    select.innerHTML = '';
    if (USER_ROLE === 'Admin') {
        const allOpt = document.createElement('option');
        allOpt.value = '';
        allOpt.textContent = 'All Barangays (General Form)';
        select.appendChild(allOpt);
        BARANGAYS.forEach(name => {
            const opt = document.createElement('option');
            opt.value = BARANGAY_CODE_MAP[name];
            opt.textContent = `${BARANGAY_CODE_MAP[name]} - ${name}`;
            select.appendChild(opt);
        });
        select.disabled = false;
    }
    else {
        const code = BARANGAY_CODE_MAP[USER_BRGY] || '';
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code ? `${code} - ${USER_BRGY}` : USER_BRGY;
        select.appendChild(opt);
        select.disabled = true;
    }
    updateEprofilingShareLink();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('eprofilingShareModal')).show();
}
function updateEprofilingShareLink() {
    const select = document.getElementById('shareBrgySelect');
    const urlInput = document.getElementById('shareBrgyUrl');
    const openBtn = document.getElementById('openEprofilingLinkBtn');
    const qrContainer = document.getElementById('shareQrContainer');
    if (!select || !urlInput)
        return;
    const code = select.value;
    const baseUrl = `${window.location.origin}/profiling.html`;
    const fullUrl = code ? `${baseUrl}?brgy=${encodeURIComponent(code)}` : baseUrl;
    urlInput.value = fullUrl;
    if (openBtn)
        openBtn.href = fullUrl;
    if (qrContainer && typeof qrcode === 'function') {
        const qr = qrcode(0, 'M');
        qr.addData(fullUrl);
        qr.make();
        qrContainer.innerHTML = qr.createImgTag(5, 8);
        const img = qrContainer.querySelector('img');
        if (img)
            img.alt = 'Barangay eProfiling QR Code';
    }
}
function copyEprofilingLink() {
    const urlInput = document.getElementById('shareBrgyUrl');
    if (!urlInput)
        return;
    navigator.clipboard?.writeText(urlInput.value).then(() => {
        uiToast('success', 'Link Copied', 'eProfiling link copied to clipboard.');
    }).catch(() => {
        urlInput.select();
        document.execCommand('copy');
        uiToast('success', 'Link Copied', 'eProfiling link copied to clipboard.');
    });
}
function downloadEprofilingQr() {
    const img = document.querySelector('#shareQrContainer img');
    if (!img)
        return;
    const code = document.getElementById('shareBrgySelect')?.value || 'all';
    const a = document.createElement('a');
    a.href = img.src;
    a.download = `eprofiling-qr-brgy-${code}.png`;
    a.click();
}
window.addEventListener('sk-theme-changed', () => {
    if (googleChartsLoaded && currentChartData)
        renderCharts(currentChartData);
});
let resizeTimer;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
        if (googleChartsLoaded && currentChartData && document.getElementById('dashboard-view')?.classList.contains('active')) {
            renderCharts(currentChartData);
        }
    }, 250);
});
document.querySelector('button[data-bs-target="#dashboard-view"]')?.addEventListener('shown.bs.tab', () => {
    if (googleChartsLoaded && currentChartData)
        renderCharts(currentChartData);
});
// --- REGISTRY TABLE ---
function renderTable() {
    const tbody = document.getElementById('registryTableBody');
    if (!tbody)
        return;
    tbody.innerHTML = '';
    const start = (currentPage - 1) * rowsPerPage;
    const end = start + rowsPerPage;
    const pageData = filteredTableData.slice(start, end);
    const startIdxEl = document.getElementById('startIdx');
    const endIdxEl = document.getElementById('endIdx');
    const totalIdxEl = document.getElementById('totalIdx');
    if (pageData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center py-5 text-muted"><i class="bi bi-inbox fs-1 d-block mb-2 opacity-25"></i>No records found in Supabase</td></tr>';
        if (startIdxEl)
            startIdxEl.innerText = '0';
        if (endIdxEl)
            endIdxEl.innerText = '0';
        if (totalIdxEl)
            totalIdxEl.innerText = '0';
        renderPagination();
        return;
    }
    pageData.forEach(row => {
        const isOverAged = row.calculatedAge !== null && row.calculatedAge > 30;
        const tr = document.createElement('tr');
        if (isOverAged)
            tr.classList.add('row-overaged');
        tr.innerHTML = `
      <td class="text-secondary small font-monospace">${escapeHtml(row['FormNo.'] || '-')}</td>
      <td><div class="fw-semibold text-dark">${escapeHtml(row['Full Name'] || 'N/A')}</div>${isOverAged ? '<span class="badge bg-danger text-white py-1" style="font-size: 0.65rem;">OVER-AGED</span>' : ''}</td>
      <td>${escapeHtml(row.calculatedAge ?? '-')}</td>
      <td><span class="badge badge-modern ${row.Sex === 'Male' ? 'bg-info bg-opacity-10 text-info' : 'bg-danger bg-opacity-10 text-danger'}">${escapeHtml(row.Sex || '-')}</span></td>
      <td>${escapeHtml(row.Barangay || '')}</td>
      <td><span class="badge badge-modern bg-light text-dark border">${escapeHtml(row.Tribe || '-')}</span></td>
      <td class="small text-secondary">${escapeHtml(row['Civil Status'] || '-')}</td>
      <td class="text-end">
        <div class="btn-group">
          <button type="button" class="btn btn-sm btn-light border text-primary" data-action="view" data-uid="${escapeHtml(row.uid)}" title="View Profile"><i class="bi bi-eye"></i></button>
          <button type="button" class="btn btn-sm btn-light border text-warning" data-action="edit" data-uid="${escapeHtml(row.uid)}" title="Edit Record"><i class="bi bi-pencil"></i></button>
          <button type="button" class="btn btn-sm btn-light border text-danger" data-action="delete" data-uid="${escapeHtml(row.uid)}" title="Delete Record"><i class="bi bi-trash"></i></button>
        </div>
      </td>
    `;
        tbody.appendChild(tr);
    });
    if (!tbody.dataset.delegatedBound) {
        tbody.addEventListener('click', (e) => {
            const btn = e.target?.closest('button[data-action][data-uid]');
            if (!btn)
                return;
            const uid = btn.dataset.uid || '';
            const action = btn.dataset.action;
            if (action === 'view')
                openViewModal(uid);
            else if (action === 'edit')
                openEditModal(uid);
            else if (action === 'delete')
                confirmDelete(uid);
        });
        tbody.dataset.delegatedBound = 'true';
    }
    if (startIdxEl)
        startIdxEl.innerText = String(start + 1);
    if (endIdxEl)
        endIdxEl.innerText = String(Math.min(end, filteredTableData.length));
    if (totalIdxEl)
        totalIdxEl.innerText = String(filteredTableData.length);
    renderPagination();
}
function renderPagination() {
    const ul = document.getElementById('paginationControls');
    if (!ul)
        return;
    ul.innerHTML = '';
    const totalPages = Math.ceil(filteredTableData.length / rowsPerPage);
    const createBtn = (text, page, disabled) => {
        const li = document.createElement('li');
        li.className = `page-item ${disabled ? 'disabled' : ''}`;
        li.innerHTML = `<button class="page-link text-dark ${disabled ? 'bg-light' : ''}" onclick="changePage(${page})">${text}</button>`;
        ul.appendChild(li);
    };
    createBtn('Prev', currentPage - 1, currentPage <= 1);
    const li = document.createElement('li');
    li.className = 'page-item active';
    li.innerHTML = `<span class="page-link bg-primary border-primary">${currentPage}</span>`;
    ul.appendChild(li);
    createBtn('Next', currentPage + 1, currentPage >= totalPages || totalPages === 0);
}
function changePage(page) {
    currentPage = page;
    renderTable();
}
function changePageSize(newSize) {
    rowsPerPage = parseInt(newSize, 10) || 10;
    currentPage = 1;
    renderTable();
}
function toggleSort(field) {
    if (currentSortField === field) {
        currentSortAsc = !currentSortAsc;
    }
    else {
        currentSortField = field;
        currentSortAsc = true;
    }
    filteredTableData.sort((a, b) => {
        const valA = a[field] !== undefined && a[field] !== null ? a[field] : '';
        const valB = b[field] !== undefined && b[field] !== null ? b[field] : '';
        const numA = Number(valA);
        const numB = Number(valB);
        if (!isNaN(numA) && !isNaN(numB) && valA !== '' && valB !== '') {
            return currentSortAsc ? numA - numB : numB - numA;
        }
        const comp = String(valA).localeCompare(String(valB), undefined, { numeric: true, sensitivity: 'base' });
        return currentSortAsc ? comp : -comp;
    });
    document.querySelectorAll('.th-sort-btn').forEach(btn => {
        const btnField = btn.getAttribute('data-sort');
        const icon = btn.querySelector('i');
        if (btnField === field) {
            btn.classList.add('is-sorted');
            if (icon)
                icon.className = currentSortAsc ? 'bi bi-arrow-up text-primary small' : 'bi bi-arrow-down text-primary small';
        }
        else {
            btn.classList.remove('is-sorted');
            if (icon)
                icon.className = 'bi bi-arrow-down-up small opacity-50';
        }
    });
    currentPage = 1;
    renderTable();
}
function filterTable() {
    const term = (document.getElementById('tableSearch')?.value || '').toLowerCase().trim();
    filteredTableData = filteredData.filter(row => (row['Full Name'] && row['Full Name'].toLowerCase().includes(term)) ||
        (row.Barangay && row.Barangay.toLowerCase().includes(term)) ||
        (row['FormNo.'] && String(row['FormNo.']).toLowerCase().includes(term)) ||
        (row['Sitio/Purok'] && String(row['Sitio/Purok']).toLowerCase().includes(term)) ||
        (row.Tribe && String(row.Tribe).toLowerCase().includes(term)));
    currentPage = 1;
    renderTable();
}
function clearTableSearch() {
    const input = document.getElementById('tableSearch');
    if (input)
        input.value = '';
    filterTable();
}
function exportToCSV() {
    if (!filteredTableData || filteredTableData.length === 0) {
        uiToast('info', 'Nothing to Export', 'No matching youth records found for the current filters.');
        return;
    }
    const columns = ['FormNo.', 'Full Name', 'Sex', 'Date of Birth', 'calculatedAge', 'Barangay', 'Sitio/Purok', 'Tribe', 'Civil Status', 'Contact Number', 'Educational Status', 'Highest Educational Attainment', 'Employment Status', 'Youth Sector', 'Member of Youth Organization'];
    const headers = ['Form Number', 'Full Name', 'Sex', 'Date of Birth', 'Age', 'Barangay', 'Sitio/Purok', 'Tribe', 'Civil Status', 'Contact Number', 'Educational Status', 'Education', 'Employment', 'Sector', 'Org Member'];
    let csvContent = `${headers.map(h => `"${h}"`).join(',')}\n`;
    filteredTableData.forEach(row => {
        const rowData = columns.map(col => {
            let val = row[col];
            if (val === null || val === undefined || val === '')
                val = safeGet(row, col);
            const str = (val === null || val === undefined ? '' : String(val)).replace(/"/g, '""');
            return `"${str}"`;
        });
        csvContent += `${rowData.join(',')}\n`;
    });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `SK_Youth_Registry_${formatLocalDate()}.csv`;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}
// --- VIEW / EDIT / DELETE MODALS ---
function openViewModal(uid) {
    const data = globalData.find(r => r.uid === uid);
    if (!data)
        return;
    window.currentPrintData = data;
    const fields = [
        ['Form Number', 'FormNo.'], ['Full Name', 'Full Name'],
        ['Birth Date', 'Date of Birth'], ['Age', 'calculatedAge'],
        ['Sex', 'Sex'], ['Civil Status', 'Civil Status'],
        ['Tribe', 'Tribe'], ['Contact', 'Contact Number'],
        ['Barangay', 'Barangay'], ['Sitio/Purok', 'Sitio/Purok'],
        ['Education', 'Highest Educational Attainment'],
        ['Employment', 'Employment Status'], ['Sector', 'Youth Sector'],
        ['Org Member', 'Member of Youth Organization']
    ];
    let html = '<div class="row g-3">';
    fields.forEach(([label, key]) => {
        html += `<div class="col-md-6"><div class="p-2 border-bottom"><label class="d-block small text-secondary text-uppercase fw-bold" style="font-size: 0.7rem;">${label}</label><span class="text-dark fw-medium">${escapeHtml(safeGet(data, key) || '-')}</span></div></div>`;
    });
    html += '</div>';
    const bodyEl = document.getElementById('viewModalBody');
    if (bodyEl)
        bodyEl.innerHTML = html;
    new bootstrap.Modal(document.getElementById('viewModal')).show();
}
function formatDateForInput(rawDate) {
    if (!rawDate)
        return '';
    if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
        return rawDate.trim();
    }
    const parsed = rawDate instanceof Date ? rawDate : new Date(String(rawDate));
    if (isNaN(parsed.getTime()))
        return '';
    return formatLocalDate(parsed);
}
function openEditModal(uid) {
    const data = globalData.find(r => r.uid === uid);
    if (!data)
        return;
    currentEditData = data;
    const fields = [
        { label: 'Full Name', key: 'Full Name', type: 'text', col: 12, required: true },
        { label: 'Date of Birth', key: 'Date of Birth', type: 'date', col: 6 },
        { label: 'Sex', key: 'Sex', type: 'select', options: ['Male', 'Female', 'Prefer not to say'], col: 6 },
        { label: 'Civil Status', key: 'Civil Status', type: 'select', options: ['Single', 'Married', 'Widowed', 'Separated'], col: 6 },
        { label: 'Tribe', key: 'Tribe', type: 'text', col: 6 },
        { label: 'Contact', key: 'Contact Number', type: 'text', col: 6 },
        { label: 'Barangay', key: 'Barangay', type: 'text', col: 6, locked: USER_ROLE !== 'Admin', required: true },
        { label: 'Sitio/Purok', key: 'Sitio/Purok', type: 'text', col: 6 },
        { label: 'Educational Status', key: 'Educational Status', type: 'select', options: ['In-School Youth', 'Out-of-School Youth'], col: 6 },
        { label: 'Employment', key: 'Employment Status', type: 'select', options: ['Employed', 'Unemployed', 'Student', 'Self-Employed'], col: 6 },
        { label: 'Sector', key: 'Youth Sector', type: 'text', col: 6 }
    ];
    let html = '<form id="editForm"><div class="row g-3">';
    fields.forEach(field => {
        let input = '';
        const cleanId = `edit_${field.key.replace(/[^a-zA-Z0-9]/g, '_')}`;
        const currentVal = safeGet(data, field.key).trim();
        if (field.type === 'select' && field.options) {
            const normalizedCurrent = currentVal.toLowerCase();
            const matchedOption = field.options.find(opt => opt.toLowerCase() === normalizedCurrent);
            input = `<select class="form-select form-control-modern" data-field-key="${escapeHtml(field.key)}" id="${cleanId}">`;
            input += `<option value="" ${!currentVal ? 'selected' : ''}>-- Not Specified --</option>`;
            if (currentVal && !matchedOption) {
                input += `<option value="${escapeHtml(currentVal)}" selected>${escapeHtml(currentVal)}</option>`;
            }
            field.options.forEach(opt => {
                input += `<option value="${escapeHtml(opt)}" ${matchedOption === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`;
            });
            input += '</select>';
        }
        else {
            const val = field.type === 'date' ? formatDateForInput(data[field.key] || currentVal) : currentVal;
            const disabledState = field.locked ? 'disabled' : '';
            const reqAttr = field.required ? 'required' : '';
            input = `<input type="${field.type}" class="form-control form-control-modern" data-field-key="${escapeHtml(field.key)}" id="${cleanId}" value="${escapeHtml(val)}" ${disabledState} ${reqAttr}>`;
        }
        html += `<div class="col-md-${field.col}"><label class="form-label-modern" for="${cleanId}">${field.label}</label>${input}</div>`;
    });
    html += '</div></form>';
    const bodyEl = document.getElementById('editModalBody');
    if (bodyEl)
        bodyEl.innerHTML = html;
    new bootstrap.Modal(document.getElementById('editModal')).show();
}
async function saveEditedRecord() {
    if (!currentEditData || !supabaseClient)
        return;
    const updatedData = {};
    document.querySelectorAll('#editForm input, #editForm select').forEach(el => {
        const input = el;
        const fieldKey = input.getAttribute('data-field-key') || input.id.replace('edit_', '');
        updatedData[fieldKey] = (input.value || '').trim();
    });
    if (USER_ROLE !== 'Admin') {
        updatedData.Barangay = USER_BRGY;
    }
    const fullName = String(updatedData['Full Name'] || '').trim();
    const barangay = String(updatedData.Barangay || '').trim();
    if (!fullName) {
        uiAlert({ type: 'warning', title: 'Full Name Required', text: 'Please enter the youth full name before saving.' });
        return;
    }
    if (!barangay) {
        uiAlert({ type: 'warning', title: 'Barangay Required', text: 'Please enter a valid Barangay before saving.' });
        return;
    }
    updatedData['Full Name'] = fullName.slice(0, 150);
    updatedData.Barangay = barangay.slice(0, 100);
    updatedData.updatedAt = new Date().toISOString();
    const dobStr = String(updatedData['Date of Birth'] || '').trim();
    if (dobStr) {
        const rawAge = calculateAgeFromDob(dobStr);
        const calculatedAge = rawAge !== null && Number.isFinite(rawAge) && rawAge >= 0 && rawAge <= 120
            ? Math.floor(rawAge)
            : null;
        updatedData.calculatedAge = calculatedAge;
        updatedData.ageBracket = getAgeBracketLabel(calculatedAge);
        if (calculatedAge !== null) {
            updatedData.Age = calculatedAge;
        }
    }
    else {
        // Preserve existing numeric age when editing records that lack a Date of Birth
        updatedData.calculatedAge = currentEditData.calculatedAge ?? null;
        updatedData.ageBracket = currentEditData.ageBracket || 'Unknown';
    }
    updatedData.updatedBy = (USERNAME || 'User').slice(0, 100);
    const editModalEl = document.getElementById('editModal');
    const modalInst = bootstrap.Modal.getInstance(editModalEl);
    if (modalInst)
        modalInst.hide();
    uiLoading('Saving Changes', 'Updating youth profile in Supabase...');
    try {
        const ignoreAuditKeys = new Set(['updatedAt', 'updatedBy', 'calculatedAge', 'ageBracket']);
        const fieldChanges = [];
        Object.keys(updatedData).forEach(key => {
            if (ignoreAuditKeys.has(key))
                return;
            const oldVal = currentEditData[key] !== undefined && currentEditData[key] !== null
                ? String(currentEditData[key]).trim()
                : '';
            const newVal = updatedData[key] !== undefined && updatedData[key] !== null
                ? String(updatedData[key]).trim()
                : '';
            if (oldVal !== newVal) {
                fieldChanges.push(`${key}: ${oldVal || '(empty)'} \u2192 ${newVal || '(empty)'}`);
            }
        });
        const auditDetails = (fieldChanges.length > 0
            ? fieldChanges.join('; ')
            : `No field changes saved for ${fullName}`).slice(0, 2000);
        const mergedProfile = { ...currentEditData, ...updatedData, uid: currentEditData.uid };
        const dbRow = mapProfileToDb(mergedProfile);
        const { error: saveErr } = await supabaseClient
            .from('youth_profiles')
            .upsert(dbRow, { onConflict: 'uid' });
        if (saveErr)
            throw saveErr;
        try {
            await supabaseClient.from('audit_logs').insert({
                action: 'EDIT',
                record_name: fullName.slice(0, 200),
                details: auditDetails,
                barangay: (barangay || USER_BRGY || 'All').slice(0, 100),
                user_name: (USERNAME || 'User').slice(0, 100)
            });
        }
        catch (logErr) {
            console.warn('[Audit Log] Failed to record edit log:', logErr);
        }
        // Update in-memory cache without re-fetching the entire table
        const idx = globalData.findIndex(r => r.uid === mergedProfile.uid);
        if (idx >= 0)
            globalData[idx] = mergedProfile;
        populateFilters(extractFilterOptions(globalData), true);
        applyFilters();
        updateTotalRecordsLabel();
        uiClose();
        uiToast('success', 'Profile Saved', `${fullName} has been updated.`);
    }
    catch (err) {
        console.error('[Edit Save Error]', err);
        uiAlert({ type: 'error', title: 'Update Failed', text: 'Failed to update record in Supabase: ' + (err?.message || '') });
    }
}
async function confirmDelete(uid) {
    if (!supabaseClient)
        return;
    const target = globalData.find(r => r.uid === uid);
    const result = await uiConfirm({
        type: 'warning',
        title: 'Delete Youth Profile?',
        html: `Permanently delete the profile of <strong>${escapeHtml(target ? target['Full Name'] : 'this youth')}</strong>? This action cannot be undone.`,
        confirmText: 'Yes, Delete Profile',
        danger: true
    });
    if (result.isConfirmed) {
        uiLoading('Deleting Profile', 'Removing record from Supabase...');
        try {
            const { error: delErr } = await supabaseClient
                .from('youth_profiles')
                .delete()
                .eq('uid', uid);
            if (delErr)
                throw delErr;
            await supabaseClient.from('audit_logs').insert({
                action: 'DELETE',
                record_name: target ? target['Full Name'] : 'Unknown',
                details: 'Record was permanently deleted from database.',
                barangay: target ? (target.Barangay || 'All') : (USER_BRGY || 'All'),
                user_name: USERNAME
            });
            globalData = globalData.filter(r => r.uid !== uid);
            populateFilters(extractFilterOptions(globalData), true);
            applyFilters();
            updateTotalRecordsLabel();
            uiClose();
            uiToast('success', 'Profile Deleted', 'The record has been permanently removed.');
        }
        catch (err) {
            uiAlert({ type: 'error', title: 'Delete Failed', text: 'Could not delete record: ' + (err?.message || '') });
        }
    }
}
// --- AUDIT TRAIL LOGS ---
let allLogs = [];
async function loadLogs() {
    const tbody = document.getElementById('logsTableBody');
    if (!tbody || !supabaseClient)
        return;
    tbody.innerHTML = '<tr><td colspan="4" class="text-center py-5"><div class="spinner-border text-primary" role="status"></div></td></tr>';
    try {
        let query = supabaseClient
            .from('audit_logs')
            .select('*')
            .order('timestamp', { ascending: false })
            .limit(100);
        if (USER_ROLE !== 'Admin' && USER_BRGY) {
            query = query.eq('barangay', USER_BRGY);
        }
        const { data, error } = await query;
        if (error)
            throw error;
        allLogs = (data || []).map(row => ({
            id: row.id,
            action: row.action,
            recordName: row.record_name,
            details: row.details,
            barangay: row.barangay,
            user: row.user_name,
            timestamp: row.timestamp
        }));
        filterLogs();
    }
    catch (err) {
        tbody.innerHTML = `<tr><td colspan="4" class="text-center py-5 text-danger">Failed to load logs from Supabase: ${escapeHtml(err?.message || '')}</td></tr>`;
    }
}
function filterLogs() {
    const tbody = document.getElementById('logsTableBody');
    if (!tbody)
        return;
    const searchTerm = (document.getElementById('logSearchInput')?.value || '').toLowerCase().trim();
    const actionFilter = document.getElementById('logActionFilter')?.value || '';
    const filtered = allLogs.filter(log => {
        const matchesAction = !actionFilter || log.action === actionFilter;
        const matchesSearch = !searchTerm ||
            (log.recordName && String(log.recordName).toLowerCase().includes(searchTerm)) ||
            (log.details && String(log.details).toLowerCase().includes(searchTerm)) ||
            (log.user && String(log.user).toLowerCase().includes(searchTerm)) ||
            (log.action && String(log.action).toLowerCase().includes(searchTerm));
        return matchesAction && matchesSearch;
    });
    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center py-5 text-muted"><i class="bi bi-inbox fs-1 d-block mb-2 opacity-25"></i>No matching audit logs found</td></tr>';
        return;
    }
    let html = '';
    filtered.forEach(log => {
        let actionClass = 'bg-secondary text-white';
        if (log.action === 'DELETE' || log.action === 'USER_DELETE' || log.action === 'USER_REJECT')
            actionClass = 'bg-danger text-white';
        else if (log.action === 'CSV_IMPORT' || log.action === 'USER_APPROVE')
            actionClass = 'bg-success text-white';
        else if (log.action === 'EDIT' || log.action === 'SYNC')
            actionClass = 'bg-primary text-white';
        else if (log.action === 'USER_DEACTIVATE')
            actionClass = 'bg-warning text-dark';
        const dateStr = formatDateTimeDisplay(log.timestamp);
        html += `<tr>
      <td class="small text-secondary fw-medium">${escapeHtml(dateStr)}</td>
      <td><span class="badge badge-modern ${actionClass}">${escapeHtml(log.action || '-')}</span></td>
      <td><div class="fw-semibold text-dark">${escapeHtml(log.recordName || '-')}</div>${log.user ? `<small class="text-muted">By: ${escapeHtml(log.user)}</small>` : ''}</td>
      <td class="text-secondary small">${escapeHtml(log.details || '-')}</td>
    </tr>`;
    });
    tbody.innerHTML = html;
}
// --- DRAG AND DROP CSV UPLOADER ---
function handleCsvFileSelected(file) {
    if (!file)
        return;
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            uiLoading('Parsing CSV File', 'Expanding Malungon shortcodes and validating rows...');
            const records = await parseAndNormalizeCsvText(String(e.target?.result || ''));
            uiClose();
            pendingCsvRecords = records;
            const detectedBrgy = records[0]?.Barangay || 'Unknown';
            const fileNameEl = document.getElementById('fileName');
            const fileStatsEl = document.getElementById('fileStats');
            const brgyBadgeEl = document.getElementById('detectedBrgyBadge');
            const fileInfoEl = document.getElementById('csvFileInfo');
            const startBtn = document.getElementById('btnStartImport');
            if (fileNameEl)
                fileNameEl.textContent = file.name;
            if (fileStatsEl)
                fileStatsEl.textContent = `${records.length} valid youth records found (${(file.size / 1024).toFixed(1)} KB)`;
            if (brgyBadgeEl)
                brgyBadgeEl.textContent = `Barangay: ${detectedBrgy}`;
            if (fileInfoEl)
                fileInfoEl.style.display = 'flex';
            if (startBtn)
                startBtn.disabled = false;
        }
        catch (err) {
            uiAlert({ type: 'error', title: 'Error Parsing CSV', text: err?.message || 'Unable to parse CSV.' });
        }
    };
    reader.readAsText(file);
}
async function startCsvImport() {
    if (!pendingCsvRecords.length)
        return;
    const btn = document.getElementById('btnStartImport');
    if (!btn)
        return;
    // Guard against silent overwrites when two profiles share the same FormNo. / UID
    const existingByUid = new Map();
    globalData.forEach(r => existingByUid.set(r.uid, r));
    const collidingRecords = pendingCsvRecords.filter(rec => {
        const existing = existingByUid.get(rec.uid);
        return existing && existing['Full Name'].trim().toLowerCase() !== rec['Full Name'].trim().toLowerCase();
    });
    if (collidingRecords.length > 0) {
        const sampleNames = collidingRecords
            .slice(0, 3)
            .map(c => `${escapeHtml(c['FormNo.'] || c.uid)}: ${escapeHtml(existingByUid.get(c.uid)?.['Full Name'] || '')} \u2192 ${escapeHtml(c['Full Name'])}`)
            .join('<br>');
        const confirmOverwrite = await uiConfirm({
            type: 'warning',
            title: `${collidingRecords.length} Form Number Collision${collidingRecords.length === 1 ? '' : 's'} Detected`,
            html: `<p class="small mb-2">These incoming CSV rows share a FormNo./UID with different existing profiles and will overwrite them:</p><div class="small text-muted">${sampleNames}</div>`,
            confirmText: 'Overwrite & Import',
            danger: true
        });
        if (!confirmOverwrite.isConfirmed)
            return;
    }
    btn.disabled = true;
    const progressSection = document.getElementById('uploadProgressSection');
    if (progressSection)
        progressSection.style.display = 'block';
    try {
        const importCount = pendingCsvRecords.length;
        await uploadRecordsToSupabase(pendingCsvRecords, (processed, total) => {
            const pct = Math.round((processed / total) * 100);
            const bar = document.getElementById('uploadProgressBar');
            const pctEl = document.getElementById('uploadProgressPercent');
            if (bar)
                bar.style.width = `${pct}%`;
            if (pctEl)
                pctEl.textContent = `${pct}% (${processed}/${total})`;
        });
        bootstrap.Modal.getInstance(document.getElementById('csvModal'))?.hide();
        uiToast('success', 'CSV Import Complete', `Successfully imported ${importCount} youth records into Supabase.`);
        pendingCsvRecords = [];
        const fileInput = document.getElementById('csvFileInput');
        const fileInfo = document.getElementById('csvFileInfo');
        if (fileInput)
            fileInput.value = '';
        if (fileInfo)
            fileInfo.style.display = 'none';
        if (progressSection)
            progressSection.style.display = 'none';
        btn.disabled = false;
        initializeApp();
    }
    catch (err) {
        uiAlert({ type: 'error', title: 'Import Error', text: 'Failed to save to Supabase: ' + (err?.message || '') });
        btn.disabled = false;
    }
}
let lastKnownSyncCount = 0;
let syncMonitorStarted = false;
function startPendingSyncMonitor() {
    if (syncMonitorStarted || USER_ROLE !== 'Admin')
        return;
    syncMonitorStarted = true;
    setInterval(() => {
        if (!document.hidden && authVerified && USER_ROLE === 'Admin') {
            checkPendingSync();
        }
    }, 30000);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && authVerified && USER_ROLE === 'Admin') {
            checkPendingSync();
        }
    });
}
function updateSyncNotification(count) {
    const num = Number(count) || 0;
    const navBadge = document.getElementById('registrySyncBadge');
    const btnBadge = document.getElementById('syncBtnBadge');
    const banner = document.getElementById('syncNoticeBanner');
    const bannerText = document.getElementById('syncNoticeText');
    if (num > lastKnownSyncCount)
        syncToastShown = false;
    lastKnownSyncCount = num;
    if (USER_ROLE !== 'Admin' || num <= 0) {
        navBadge?.classList.add('d-none');
        btnBadge?.classList.add('d-none');
        banner?.classList.add('d-none');
        return;
    }
    const label = num > 99 ? '99+' : String(num);
    if (navBadge) {
        navBadge.textContent = label;
        navBadge.classList.remove('d-none');
    }
    if (btnBadge) {
        btnBadge.textContent = label;
        btnBadge.classList.remove('d-none');
    }
    if (banner && bannerText) {
        bannerText.innerHTML = `<strong>${num.toLocaleString()}</strong> new web form ${num === 1 ? 'submission is' : 'submissions are'} available to sync to Master Registry.`;
        banner.classList.remove('d-none');
    }
    if (!syncToastShown) {
        syncToastShown = true;
        uiToast('info', 'Pending Web Submissions', `${num.toLocaleString()} new web form ${num === 1 ? 'record is' : 'records are'} ready to sync.`, 4500);
    }
}
async function checkPendingSync() {
    if (USER_ROLE !== 'Admin' || !supabaseClient)
        return;
    startPendingSyncMonitor();
    try {
        const { count, error } = await supabaseClient
            .from('online_submissions')
            .select('*', { count: 'exact', head: true });
        if (error)
            throw error;
        updateSyncNotification(count || 0);
    }
    catch (err) {
        console.warn('Could not check online submissions:', err);
    }
}
// --- ONLINE SUBMISSIONS SYNC (eProfiling) ---
function normSyncKey(val) {
    return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
function buildSubmissionIdentity(fullName, barangay, dob) {
    const nameKey = normSyncKey(fullName);
    const brgyKey = normSyncKey(barangay);
    const dobKey = normSyncKey(dob);
    return dobKey ? `${nameKey}|${brgyKey}|${dobKey}` : `${nameKey}|${brgyKey}`;
}
async function triggerWebSync() {
    if (USER_ROLE !== 'Admin') {
        uiAlert({ type: 'error', title: 'Access Denied', text: 'Only the System Admin can sync web forms.' });
        return;
    }
    if (!supabaseClient)
        return;
    uiLoading('Checking Online Submissions', 'Querying pending eProfiling registrations...');
    try {
        const { data: submissions, error: fetchErr } = await supabaseClient
            .from('online_submissions')
            .select('id, barangay, full_name, payload')
            .order('created_at', { ascending: true });
        if (fetchErr)
            throw fetchErr;
        const rows = (submissions || []);
        if (rows.length === 0) {
            uiClose();
            updateSyncNotification(0);
            uiToast('info', 'Up to Date', 'No new online self-registrations waiting in the intake queue.');
            return;
        }
        const existingIdentities = new Set();
        const existingNameBrgy = new Set();
        const existingForms = new Set();
        globalData.forEach(r => {
            const fn = r['Full Name'];
            const brgy = r.Barangay;
            const dob = r['Date of Birth'];
            if (fn && brgy) {
                existingIdentities.add(buildSubmissionIdentity(fn, brgy, dob));
                existingNameBrgy.add(`${normSyncKey(fn)}|${normSyncKey(brgy)}`);
            }
            const fno = normSyncKey(r['FormNo.']);
            if (fno)
                existingForms.add(fno);
        });
        const uniqueSubmissions = [];
        const duplicateSubmissions = [];
        const seenBatchIdentities = new Set();
        const seenBatchForms = new Set();
        rows.forEach(sub => {
            const payload = sub.payload && typeof sub.payload === 'object' ? sub.payload : {};
            const fullName = String(sub.full_name || payload['Full Name'] || payload.fullName || '');
            const barangay = String(sub.barangay || payload.Barangay || payload.barangay || '');
            const dob = payload['Date of Birth'] || payload.dateOfBirth || '';
            const formNo = normSyncKey(payload['FormNo.'] || payload.formNo || '');
            const exactKey = buildSubmissionIdentity(fullName, barangay, dob);
            const fallbackKey = `${normSyncKey(fullName)}|${normSyncKey(barangay)}`;
            let dupReason = '';
            if (formNo && existingForms.has(formNo)) {
                dupReason = 'FormNo. already in Master Registry';
            }
            else if (existingIdentities.has(exactKey) || (!dob && existingNameBrgy.has(fallbackKey))) {
                dupReason = 'Already in Master Registry';
            }
            else if ((formNo && seenBatchForms.has(formNo)) || seenBatchIdentities.has(exactKey)) {
                dupReason = 'Duplicate in intake queue';
            }
            if (dupReason) {
                duplicateSubmissions.push({ ...sub, fullName, barangay, dupReason });
            }
            else {
                uniqueSubmissions.push(sub);
                seenBatchIdentities.add(exactKey);
                if (formNo)
                    seenBatchForms.add(formNo);
            }
        });
        const totalCount = rows.length;
        uiClose();
        let approveIds = [];
        let discardIds = [];
        if (duplicateSubmissions.length === 0) {
            const result = await uiConfirm({
                type: 'question',
                title: `Found ${totalCount} Online Submission${totalCount === 1 ? '' : 's'}`,
                text: `Approve and merge ${totalCount} new youth registration${totalCount === 1 ? '' : 's'} into the Master Database?`,
                confirmText: 'Yes, Approve All'
            });
            if (!result.isConfirmed)
                return;
            approveIds = rows.map(s => s.id);
        }
        else {
            const previewList = duplicateSubmissions.slice(0, 5).map(d => `<li class="mb-1"><strong>${escapeHtml(d.fullName || 'Unknown')}</strong> (${escapeHtml(d.barangay || '-')}) &mdash; <span class="text-muted">${escapeHtml(d.dupReason)}</span></li>`).join('');
            const extraCount = duplicateSubmissions.length - 5;
            const confirmPrimaryText = uniqueSubmissions.length > 0
                ? `Approve ${uniqueSubmissions.length} New & Discard ${duplicateSubmissions.length} Duplicate${duplicateSubmissions.length === 1 ? '' : 's'}`
                : `Discard ${duplicateSubmissions.length} Duplicate${duplicateSubmissions.length === 1 ? '' : 's'}`;
            const modalRes = await Swal.fire(getSwalBaseConfig({
                title: `Duplicates Detected (${duplicateSubmissions.length} of ${totalCount})`,
                html: `
          <div class="sk-swal-badge is-warning" aria-hidden="true"><i class="bi bi-exclamation-triangle-fill"></i></div>
          <div class="text-start small">
            <p class="mb-2">Found <strong>${uniqueSubmissions.length}</strong> new record${uniqueSubmissions.length === 1 ? '' : 's'} and <strong>${duplicateSubmissions.length}</strong> potential duplicate${duplicateSubmissions.length === 1 ? '' : 's'}:</p>
            <ul class="ps-3 mb-2">${previewList}</ul>
            ${extraCount > 0 ? `<p class="text-muted mb-0">...and ${extraCount} more duplicate${extraCount === 1 ? '' : 's'}.</p>` : ''}
          </div>
        `,
                showCancelButton: true,
                showDenyButton: true,
                confirmButtonText: confirmPrimaryText,
                denyButtonText: `Approve All (${totalCount}) Anyway`,
                cancelButtonText: 'Cancel'
            }));
            if (modalRes.isConfirmed) {
                approveIds = uniqueSubmissions.map(s => s.id);
                discardIds = duplicateSubmissions.map(d => d.id);
            }
            else if (modalRes.isDenied) {
                approveIds = rows.map(s => s.id);
            }
            else {
                return;
            }
        }
        uiLoading('Syncing Submissions', 'Updating Master Registry in Supabase...');
        if (approveIds.length > 0) {
            const { error: rpcErr } = await supabaseClient.rpc('approve_online_submissions', { p_ids: approveIds });
            if (rpcErr)
                throw rpcErr;
        }
        if (discardIds.length > 0) {
            const { error: delErr } = await supabaseClient
                .from('online_submissions')
                .delete()
                .in('id', discardIds);
            if (delErr)
                throw delErr;
        }
        await supabaseClient.from('audit_logs').insert({
            action: 'SYNC',
            record_name: 'Web Forms Batch',
            details: `Approved ${approveIds.length} new submission(s)${discardIds.length > 0 ? `; discarded ${discardIds.length} duplicate(s)` : ''}.`,
            barangay: 'All',
            user_name: USERNAME
        });
        uiClose();
        updateSyncNotification(0);
        uiToast('success', 'Web Sync Complete', `Approved ${approveIds.length} record${approveIds.length === 1 ? '' : 's'}${discardIds.length > 0 ? ` and skipped ${discardIds.length} duplicate(s)` : ''}.`);
        initializeApp();
    }
    catch (err) {
        uiAlert({ type: 'error', title: 'Sync Error', text: err?.message || 'Failed to sync submissions.' });
    }
}
// --- OFFICIAL REPORT GENERATION ---
function setReportType(type, btn) {
    currentReportType = type;
    document.querySelectorAll('#reports-view button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
}
function generateReportPreview() {
    const barangay = USER_ROLE === 'Admin'
        ? (document.getElementById('reportBarangaySelect')?.value || '')
        : USER_BRGY;
    const eligibility = document.getElementById('reportEligibilitySelect')?.value || 'qualified';
    const employment = document.getElementById('reportEmploymentSelect')?.value || 'all';
    const tribe = document.getElementById('reportTribeSelect')?.value || '';
    const previewArea = document.getElementById('reportPreviewArea');
    if (!previewArea)
        return;
    let data = barangay ? globalData.filter(r => r.Barangay === barangay) : globalData;
    if (eligibility === 'qualified')
        data = data.filter(r => r.calculatedAge !== null && r.calculatedAge >= 15 && r.calculatedAge <= 30);
    else if (eligibility === 'overaged')
        data = data.filter(r => r.calculatedAge !== null && r.calculatedAge > 30);
    if (employment !== 'all')
        data = data.filter(r => r['Employment Status'] === employment);
    if (tribe !== '')
        data = data.filter(r => r.Tribe === tribe);
    const filterLabels = [
        eligibility === 'all' ? 'ALL AGES' : eligibility.toUpperCase(),
        employment === 'all' ? 'ALL EMPLOYMENT' : employment.toUpperCase()
    ];
    if (tribe)
        filterLabels.push(tribe.toUpperCase());
    const subtitleText = filterLabels.join(' • ');
    const pageSize = 20;
    const totalPages = currentReportType === 'summary' ? 1 : (Math.ceil(data.length / pageSize) || 1);
    let fullHtml = '';
    for (let i = 0; i < totalPages; i++) {
        const start = i * pageSize;
        const pageData = data.slice(start, start + pageSize);
        const isLast = i === totalPages - 1;
        fullHtml += `
      <div class="print-page ${!isLast ? 'page-break' : ''}">
        ${i === 0 ? getOfficialHeader(barangay) : ''}
        <div class="text-center mb-4">
          <h5 class="fw-bold text-uppercase mb-1" style="color: #000; letter-spacing: 1px;">
            ${currentReportType === 'masterlist' ? 'YOUTH MASTER LIST' : 'DEMOGRAPHIC SUMMARY'}
          </h5>
          <div class="small fw-bold text-secondary">${escapeHtml(subtitleText)}</div>
          <small class="text-muted fst-italic">Page ${i + 1} of ${totalPages}</small>
        </div>
        ${currentReportType === 'masterlist' ? getMasterListTable(pageData, start) : getSummaryContent(data)}
        ${isLast ? getSignatureBlock() : '<div class="text-center small mt-4 text-muted fst-italic">... Continued on next page</div>'}
      </div>
    `;
    }
    previewArea.innerHTML = fullHtml;
}
function getOfficialHeader(barangay) {
    const brgyText = barangay ? `BARANGAY ${barangay.toUpperCase()}` : 'MUNICIPAL WIDE REPORT';
    return `
    <div class="d-flex justify-content-center align-items-center gap-4 mb-4 border-bottom border-dark border-2 pb-3">
      <img src="favicon_LGUMalungon/android-chrome-512x512.png" style="width: 80px; height: 80px; object-fit: contain;" alt="LGU Malungon Seal">
      <div class="text-center text-dark">
        <div class="small text-uppercase">Republic of the Philippines</div>
        <div class="small text-uppercase">Province of Sarangani</div>
        <div class="fw-bold">MUNICIPALITY OF MALUNGON</div>
        <div class="fw-bold fs-5 mt-1">${escapeHtml(brgyText)}</div>
      </div>
      <img src="favicon_SKFED/android-chrome-512x512.png" style="width: 80px; height: 80px; object-fit: contain;" alt="SK Federation Malungon Logo">
    </div>
  `;
}
function getMasterListTable(data, startIndex) {
    if (!data.length)
        return '<p class="text-center fst-italic">No records found.</p>';
    const rows = data.map((r, i) => `
    <tr style="font-size: 11px;">
      <td class="text-center border border-dark p-1">${startIndex + i + 1}</td>
      <td class="border border-dark p-1 fw-bold">${escapeHtml(r['Full Name'] || '')}</td>
      <td class="text-center border border-dark p-1">${escapeHtml(r.Sex?.charAt(0) || '')}</td>
      <td class="text-center border border-dark p-1">${escapeHtml(r.calculatedAge ?? '')}</td>
      <td class="border border-dark p-1">${escapeHtml(r.Tribe || '')}</td>
      <td class="border border-dark p-1">${escapeHtml(r['Youth Sector'] || '')}</td>
      <td class="border border-dark p-1">${escapeHtml(r['Employment Status'] || '')}</td>
    </tr>
  `).join('');
    return `<table class="w-100 border-collapse border border-dark mb-3"><thead class="bg-light text-uppercase fw-bold" style="font-size: 10px;"><tr><th class="border border-dark p-2 text-center" style="width:30px">#</th><th class="border border-dark p-2">Name</th><th class="border border-dark p-2 text-center" style="width:30px">Sex</th><th class="border border-dark p-2 text-center" style="width:30px">Age</th><th class="border border-dark p-2">Tribe</th><th class="border border-dark p-2">Sector</th><th class="border border-dark p-2">Employment</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function getSummaryContent(data) {
    const stats = {
        total: data.length,
        males: data.filter(r => r.Sex === 'Male').length,
        females: data.filter(r => r.Sex === 'Female').length,
        employed: data.filter(r => r['Employment Status'] === 'Employed').length,
        students: data.filter(r => r['Employment Status'] === 'Student').length
    };
    return `
    <div class="row g-3 mb-4">
      <div class="col-4 text-center p-3 border border-dark rounded"><div class="display-6 fw-bold text-primary">${stats.total}</div><div class="small fw-bold text-uppercase">Total Records</div></div>
      <div class="col-4 text-center p-3 border border-dark rounded"><div class="display-6 fw-bold text-success">${stats.males}</div><div class="small fw-bold text-uppercase">Males</div></div>
      <div class="col-4 text-center p-3 border border-dark rounded"><div class="display-6 fw-bold text-danger">${stats.females}</div><div class="small fw-bold text-uppercase">Females</div></div>
      <div class="col-6 text-center p-3 border border-dark rounded"><div class="fs-2 fw-bold text-dark">${stats.employed}</div><div class="small fw-bold text-uppercase">Employed</div></div>
      <div class="col-6 text-center p-3 border border-dark rounded"><div class="fs-2 fw-bold text-dark">${stats.students}</div><div class="small fw-bold text-uppercase">Students</div></div>
    </div>
  `;
}
function getSignatureBlock() {
    return '<div class="d-flex justify-content-between mt-5 pt-5"><div class="text-center" style="width: 200px;"><div class="border-top border-dark fw-bold pt-1">SK SECRETARY</div><div class="small fst-italic">Prepared By</div></div><div class="text-center" style="width: 200px;"><div class="border-top border-dark fw-bold pt-1">SK CHAIRPERSON</div><div class="small fst-italic">Attested By</div></div></div>';
}
function printReport() {
    const content = document.getElementById('reportPreviewArea')?.innerHTML || '';
    if (!content.includes('print-page')) {
        uiToast('info', 'Preview Required', 'Please generate a report preview before printing.');
        return;
    }
    const printArea = document.getElementById('printArea');
    if (!printArea)
        return;
    printArea.innerHTML = content;
    document.body.classList.add('is-printing');
    setTimeout(() => {
        window.print();
        setTimeout(() => {
            document.body.classList.remove('is-printing');
            printArea.innerHTML = '';
        }, 500);
    }, 150);
}
function printProfile() {
    const data = window.currentPrintData;
    if (!data)
        return;
    const printHtml = `
    <div class="print-page">
      ${getOfficialHeader(data.Barangay)}
      <h3 class="text-center fw-bold mb-5 text-decoration-underline">INDIVIDUAL PROFILE</h3>
      <div class="px-5">
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">NAME:</div><div class="col-8">${escapeHtml(safeGet(data, 'Full Name') || '-')}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">SEX / AGE:</div><div class="col-8">${escapeHtml(safeGet(data, 'Sex') || '-')} / ${escapeHtml(data.calculatedAge ?? '-')}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">ADDRESS:</div><div class="col-8">${escapeHtml(safeGet(data, 'Barangay') || '-')}${safeGet(data, 'sitio/purok') ? `, ${escapeHtml(safeGet(data, 'sitio/purok'))}` : ''}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">TRIBE:</div><div class="col-8">${escapeHtml(safeGet(data, 'Tribe') || '-')}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">CIVIL STATUS:</div><div class="col-8">${escapeHtml(safeGet(data, 'Civil Status') || '-')}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">CONTACT:</div><div class="col-8">${escapeHtml(safeGet(data, 'Contact Number') || '-')}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">EDUC. STATUS:</div><div class="col-8">${escapeHtml(safeGet(data, 'Educational Status') || '-')}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">EDUCATION:</div><div class="col-8">${escapeHtml(safeGet(data, 'Highest Educational Attainment') || '-')}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">EMPLOYMENT:</div><div class="col-8">${escapeHtml(safeGet(data, 'Employment Status') || '-')}</div></div>
        <div class="row mb-3 border-bottom pb-2"><div class="col-4 fw-bold">YOUTH SECTOR:</div><div class="col-8">${escapeHtml(safeGet(data, 'Youth Sector') || '-')}</div></div>
      </div>
      ${getSignatureBlock()}
    </div>
  `;
    bootstrap.Modal.getInstance(document.getElementById('viewModal'))?.hide();
    setTimeout(() => {
        const printArea = document.getElementById('printArea');
        if (!printArea)
            return;
        printArea.innerHTML = printHtml;
        document.body.classList.add('is-printing');
        setTimeout(() => {
            window.print();
            setTimeout(() => {
                document.body.classList.remove('is-printing');
                printArea.innerHTML = '';
            }, 500);
        }, 150);
    }, 400);
}
// ===============================================================
// USER MANAGEMENT & ACCOUNT APPROVALS (MUNICIPAL ADMIN)
// ===============================================================
let allUsersList = [];
async function checkPendingUsersCount() {
    if (USER_ROLE !== 'Admin' || !supabaseClient)
        return;
    try {
        const { count, error } = await supabaseClient
            .from('users')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'Pending');
        if (error)
            throw error;
        const pendingCount = count || 0;
        const badge = document.getElementById('pendingUsersBadge');
        const banner = document.getElementById('pendingUsersBanner');
        const bannerText = document.getElementById('pendingUsersBannerText');
        if (badge) {
            if (pendingCount > 0) {
                badge.textContent = pendingCount > 99 ? '99+' : String(pendingCount);
                badge.classList.remove('d-none');
            }
            else {
                badge.classList.add('d-none');
            }
        }
        if (banner && bannerText) {
            if (pendingCount > 0) {
                bannerText.innerHTML = `<strong>${pendingCount}</strong> account registration ${pendingCount === 1 ? 'is' : 'are'} pending your review and approval.`;
                banner.classList.remove('d-none');
            }
            else {
                banner.classList.add('d-none');
            }
        }
    }
    catch (err) {
        console.warn('[Users] Error checking pending users:', err);
    }
}
async function loadUsers() {
    if (USER_ROLE !== 'Admin' || !supabaseClient)
        return;
    const tbody = document.getElementById('usersTableBody');
    if (!tbody)
        return;
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5"><div class="spinner-border text-primary" role="status"></div></td></tr>';
    try {
        const { data, error } = await supabaseClient
            .from('users')
            .select('*')
            .order('created_at', { ascending: false });
        if (error)
            throw error;
        allUsersList = (data || []).reduce((acc, row) => {
            const mapped = mapUserFromDb(row);
            if (mapped) {
                mapped.id = row.uid;
                acc.push(mapped);
            }
            return acc;
        }, []);
        allUsersList.sort((a, b) => {
            const aPending = a.status === 'Pending' ? 1 : 0;
            const bPending = b.status === 'Pending' ? 1 : 0;
            if (aPending !== bPending)
                return bPending - aPending;
            const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return bTime - aTime;
        });
        checkPendingUsersCount();
        filterUsersTable();
    }
    catch (err) {
        console.error('[Users] Load Error:', err);
        tbody.innerHTML = `<tr><td colspan="7" class="text-center py-5 text-danger">Failed to load accounts from Supabase: ${escapeHtml(err?.message || '')}</td></tr>`;
    }
}
function filterUsersTable() {
    const tbody = document.getElementById('usersTableBody');
    if (!tbody)
        return;
    const searchTerm = (document.getElementById('userSearchInput')?.value || '').toLowerCase().trim();
    const statusFilter = document.getElementById('userStatusFilter')?.value || '';
    const roleFilter = document.getElementById('userRoleFilter')?.value || '';
    const filtered = allUsersList.filter(u => {
        const status = u.status || 'Approved';
        const role = u.role || 'Barangay User';
        if (statusFilter && status !== statusFilter)
            return false;
        if (roleFilter && role !== roleFilter)
            return false;
        if (searchTerm) {
            const username = (u.username || '').toLowerCase();
            const fullName = (u.fullName || '').toLowerCase();
            const brgy = (u.barangay || '').toLowerCase();
            const contact = (u.contactNumber || '').toLowerCase();
            if (!username.includes(searchTerm) && !fullName.includes(searchTerm) && !brgy.includes(searchTerm) && !contact.includes(searchTerm)) {
                return false;
            }
        }
        return true;
    });
    renderUsersTable(filtered);
}
function filterUsersByStatus(status) {
    const sel = document.getElementById('userStatusFilter');
    if (sel)
        sel.value = status;
    filterUsersTable();
}
function clearUsersFilters() {
    const searchInput = document.getElementById('userSearchInput');
    const statusFilter = document.getElementById('userStatusFilter');
    const roleFilter = document.getElementById('userRoleFilter');
    if (searchInput)
        searchInput.value = '';
    if (statusFilter)
        statusFilter.value = '';
    if (roleFilter)
        roleFilter.value = '';
    filterUsersTable();
}
function renderUsersTable(users) {
    const tbody = document.getElementById('usersTableBody');
    if (!tbody)
        return;
    if (!users || users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-muted"><i class="bi bi-people fs-1 d-block mb-2 opacity-25"></i>No matching user accounts found.</td></tr>';
        return;
    }
    let html = '';
    users.forEach(u => {
        const status = u.status || 'Approved';
        const userDisplayName = u.username || u.email || 'User';
        const isGoogleUser = u.authProvider === 'google';
        const providerBadge = isGoogleUser
            ? '<span class="badge bg-danger bg-opacity-10 text-danger border border-danger-subtle ms-1" style="font-size:0.7rem;" title="Signed in with Google"><i class="bi bi-google me-1"></i>Google</span>'
            : '';
        let badgeHtml = '';
        if (status === 'Pending')
            badgeHtml = '<span class="badge bg-warning text-dark py-1 px-2"><i class="bi bi-clock-history me-1"></i>Pending Approval</span>';
        else if (status === 'Approved')
            badgeHtml = '<span class="badge bg-success py-1 px-2"><i class="bi bi-check-circle me-1"></i>Approved</span>';
        else if (status === 'Rejected')
            badgeHtml = '<span class="badge bg-danger py-1 px-2"><i class="bi bi-x-circle me-1"></i>Rejected</span>';
        else if (status === 'Deactivated')
            badgeHtml = '<span class="badge bg-secondary py-1 px-2"><i class="bi bi-slash-circle me-1"></i>Deactivated</span>';
        const dateStr = formatDateTimeDisplay(u.createdAt);
        const contactDetails = [u.fullName, u.email, u.contactNumber].filter(Boolean);
        const contactInfo = contactDetails.length > 0
            ? contactDetails.map(escapeHtml).join(' &bull; ')
            : '<span class="text-muted fst-italic">Not specified</span>';
        let actionsHtml = '<div class="btn-group btn-group-sm">';
        const brgyVal = u.barangay || '';
        const userId = u.id || u.uid;
        if (status === 'Pending') {
            actionsHtml += `
        <button type="button" class="btn btn-sm btn-success" data-user-action="approve" data-user-id="${escapeHtml(userId)}" data-username="${escapeHtml(userDisplayName)}" data-barangay="${escapeHtml(brgyVal)}" title="Approve Account">
          <i class="bi bi-check-lg me-1"></i>Approve
        </button>
        <button type="button" class="btn btn-sm btn-outline-danger" data-user-action="reject" data-user-id="${escapeHtml(userId)}" data-username="${escapeHtml(userDisplayName)}" data-barangay="${escapeHtml(brgyVal)}" title="Reject Request">
          <i class="bi bi-x-lg me-1"></i>Reject
        </button>
      `;
        }
        else if (status === 'Approved') {
            actionsHtml += `
        <button type="button" class="btn btn-sm btn-light border text-warning" data-user-action="deactivate" data-user-id="${escapeHtml(userId)}" data-username="${escapeHtml(userDisplayName)}" title="Deactivate User">
          <i class="bi bi-pause-circle"></i> Deactivate
        </button>
        <button type="button" class="btn btn-sm btn-light border text-danger" data-user-action="delete" data-user-id="${escapeHtml(userId)}" data-username="${escapeHtml(userDisplayName)}" title="Delete User">
          <i class="bi bi-trash"></i>
        </button>
      `;
        }
        else if (status === 'Rejected' || status === 'Deactivated') {
            actionsHtml += `
        <button type="button" class="btn btn-sm btn-outline-success" data-user-action="approve" data-user-id="${escapeHtml(userId)}" data-username="${escapeHtml(userDisplayName)}" data-barangay="${escapeHtml(brgyVal)}" title="Reactivate & Approve">
          <i class="bi bi-check2-circle me-1"></i>Reactivate
        </button>
        <button type="button" class="btn btn-sm btn-light border text-danger" data-user-action="delete" data-user-id="${escapeHtml(userId)}" data-username="${escapeHtml(userDisplayName)}" title="Delete User">
          <i class="bi bi-trash"></i>
        </button>
      `;
        }
        actionsHtml += '</div>';
        html += `<tr>
      <td class="fw-bold text-dark font-monospace">${escapeHtml(userDisplayName)}${providerBadge}</td>
      <td class="small">${contactInfo}</td>
      <td><span class="badge bg-light text-dark border">${escapeHtml(u.barangay || 'All')}</span></td>
      <td><span class="badge ${u.role === 'Admin' ? 'bg-primary' : 'bg-info bg-opacity-10 text-primary border'}">${escapeHtml(u.role || 'Barangay User')}</span></td>
      <td class="small text-secondary">${escapeHtml(dateStr)}</td>
      <td>${badgeHtml}</td>
      <td class="text-end">${actionsHtml}</td>
    </tr>`;
    });
    tbody.innerHTML = html;
    if (!tbody.dataset.delegatedBound) {
        tbody.addEventListener('click', (e) => {
            const btn = e.target?.closest('button[data-user-action][data-user-id]');
            if (!btn)
                return;
            const action = btn.dataset.userAction;
            const userId = btn.dataset.userId || '';
            const uname = btn.dataset.username || 'User';
            const brgy = btn.dataset.barangay || '';
            if (action === 'approve')
                approveUser(userId, uname, brgy);
            else if (action === 'reject')
                rejectUser(userId, uname, brgy);
            else if (action === 'deactivate')
                toggleUserDeactivate(userId, uname, 'Approved');
            else if (action === 'delete')
                deleteUserAccount(userId, uname);
        });
        tbody.dataset.delegatedBound = 'true';
    }
}
async function approveUser(userId, username, barangay) {
    if (USER_ROLE !== 'Admin' || !supabaseClient)
        return;
    const result = await uiConfirm({
        type: 'success',
        title: 'Approve User Account?',
        html: `Approve and activate the account for <strong>${escapeHtml(username)}</strong> (${escapeHtml(barangay ? `Barangay ${barangay}` : 'Admin')})?`,
        confirmText: 'Yes, Approve Account'
    });
    if (result.isConfirmed) {
        uiLoading('Activating Account', `Approving ${username}...`);
        try {
            const { error: updErr } = await supabaseClient
                .from('users')
                .update({
                status: 'Approved',
                is_approved: true,
                approved_by: USERNAME,
                approved_at: new Date().toISOString()
            })
                .eq('uid', userId);
            if (updErr)
                throw updErr;
            await supabaseClient.from('audit_logs').insert({
                action: 'USER_APPROVE',
                record_name: username,
                details: `Approved account for ${username} (${barangay || 'All'})`,
                barangay: barangay || 'All',
                user_name: USERNAME
            });
            uiClose();
            uiToast('success', 'Account Approved', `${username} is now active.`);
            loadUsers();
        }
        catch (err) {
            uiAlert({ type: 'error', title: 'Approval Failed', text: 'Failed to approve user: ' + (err?.message || '') });
        }
    }
}
async function rejectUser(userId, username, barangay) {
    if (USER_ROLE !== 'Admin' || !supabaseClient)
        return;
    const result = await uiConfirm({
        type: 'warning',
        title: 'Reject Registration?',
        html: `Decline the account registration request for <strong>${escapeHtml(username)}</strong>?`,
        confirmText: 'Yes, Reject',
        danger: true
    });
    if (result.isConfirmed) {
        uiLoading('Updating Status', `Rejecting registration for ${username}...`);
        try {
            const { error: updErr } = await supabaseClient
                .from('users')
                .update({
                status: 'Rejected',
                is_approved: false,
                rejected_by: USERNAME,
                rejected_at: new Date().toISOString()
            })
                .eq('uid', userId);
            if (updErr)
                throw updErr;
            await supabaseClient.from('audit_logs').insert({
                action: 'USER_REJECT',
                record_name: username,
                details: `Rejected registration request for ${username} (${barangay || 'All'})`,
                barangay: barangay || 'All',
                user_name: USERNAME
            });
            uiClose();
            uiToast('info', 'Registration Rejected', `Request for ${username} has been declined.`);
            loadUsers();
        }
        catch (err) {
            uiAlert({ type: 'error', title: 'Action Failed', text: 'Failed to reject user: ' + (err?.message || '') });
        }
    }
}
async function toggleUserDeactivate(userId, username, currentStatus) {
    if (USER_ROLE !== 'Admin' || !supabaseClient)
        return;
    const newStatus = currentStatus === 'Approved' ? 'Deactivated' : 'Approved';
    const actionLabel = newStatus === 'Deactivated' ? 'Deactivate' : 'Reactivate';
    const result = await uiConfirm({
        type: newStatus === 'Deactivated' ? 'warning' : 'question',
        title: `${actionLabel} Account?`,
        html: `Are you sure you want to ${actionLabel.toLowerCase()} the account for <strong>${escapeHtml(username)}</strong>?`,
        confirmText: `Yes, ${actionLabel}`,
        danger: newStatus === 'Deactivated'
    });
    if (result.isConfirmed) {
        uiLoading('Updating Account', `${actionLabel}ing ${username}...`);
        try {
            const { error: updErr } = await supabaseClient
                .from('users')
                .update({
                status: newStatus,
                is_approved: newStatus === 'Approved',
                updated_at: new Date().toISOString()
            })
                .eq('uid', userId);
            if (updErr)
                throw updErr;
            await supabaseClient.from('audit_logs').insert({
                action: newStatus === 'Deactivated' ? 'USER_DEACTIVATE' : 'USER_APPROVE',
                record_name: username,
                details: `${actionLabel}d account for ${username}`,
                barangay: 'All',
                user_name: USERNAME
            });
            uiClose();
            uiToast('success', `Account ${actionLabel}d`, `${username} has been ${actionLabel.toLowerCase()}d.`);
            loadUsers();
        }
        catch (err) {
            uiAlert({ type: 'error', title: 'Update Failed', text: 'Failed to update user: ' + (err?.message || '') });
        }
    }
}
async function deleteUserAccount(userId, username) {
    if (USER_ROLE !== 'Admin' || !supabaseClient)
        return;
    if (userId === CURRENT_UID) {
        uiAlert({ type: 'warning', title: 'Action Blocked', text: 'You cannot delete your own active administrator account.' });
        return;
    }
    const result = await uiConfirm({
        type: 'warning',
        title: 'Delete Account?',
        html: `Permanently delete user <strong>${escapeHtml(username)}</strong> from the database? This cannot be undone.`,
        confirmText: 'Yes, Delete Permanently',
        danger: true
    });
    if (result.isConfirmed) {
        uiLoading('Deleting Account', `Removing ${username} from database...`);
        try {
            const { error: rpcErr } = await supabaseClient.rpc('delete_user_account', { p_uid: userId });
            if (rpcErr) {
                // Fallback if migration 002 has not been applied yet
                const msg = String(rpcErr.message || '').toLowerCase();
                if (rpcErr.code === 'PGRST202' || msg.includes('delete_user_account')) {
                    const { error: delErr } = await supabaseClient.from('users').delete().eq('uid', userId);
                    if (delErr)
                        throw delErr;
                }
                else {
                    throw rpcErr;
                }
            }
            await supabaseClient.from('audit_logs').insert({
                action: 'USER_DELETE',
                record_name: username,
                details: `Permanently deleted user account for ${username}`,
                barangay: 'All',
                user_name: USERNAME
            });
            uiClose();
            uiToast('success', 'User Deleted', `${username} has been permanently deleted.`);
            loadUsers();
        }
        catch (err) {
            uiAlert({ type: 'error', title: 'Delete Failed', text: 'Failed to delete user: ' + (err?.message || '') });
        }
    }
}
// ===============================================================
// SUPABASE CLOUD DATABASE CONNECTION PANEL (MUNICIPAL ADMIN)
// ===============================================================
function setCloudDbStatus(state, label) {
    const badge = document.getElementById('cloudDbStatusBadge');
    const textEl = document.getElementById('cloudDbStatusText');
    if (badge) {
        badge.classList.remove('is-testing', 'is-error');
        if (state === 'testing')
            badge.classList.add('is-testing');
        else if (state === 'error')
            badge.classList.add('is-error');
    }
    if (textEl)
        textEl.textContent = label;
}
function loadCloudDbSettings() {
    if (USER_ROLE !== 'Admin')
        return;
    const cfg = getSupabaseConfig();
    const urlInput = document.getElementById('cloudDbUrlInput');
    const keyInput = document.getElementById('cloudDbKeyInput');
    const sourceEl = document.getElementById('cloudDbSourceLabel');
    if (urlInput)
        urlInput.value = cfg.url;
    if (keyInput)
        keyInput.value = cfg.anonKey;
    if (sourceEl)
        sourceEl.textContent = `SOURCE: ${cfg.source}`;
    setCloudDbStatus('connected', 'CLOUD CONNECTED');
}
function toggleCloudDbKeyVisibility() {
    const keyInput = document.getElementById('cloudDbKeyInput');
    const btn = document.getElementById('cloudDbToggleKeyBtn');
    const icon = btn?.querySelector('i');
    if (!keyInput || !btn || !icon)
        return;
    if (keyInput.type === 'password') {
        keyInput.type = 'text';
        icon.classList.replace('bi-eye', 'bi-eye-slash');
        btn.setAttribute('aria-label', 'Hide anon public key');
    }
    else {
        keyInput.type = 'password';
        icon.classList.replace('bi-eye-slash', 'bi-eye');
        btn.setAttribute('aria-label', 'Show anon public key');
    }
}
async function handleTestCloudDbConnection() {
    if (USER_ROLE !== 'Admin')
        return;
    const url = document.getElementById('cloudDbUrlInput')?.value || '';
    const key = document.getElementById('cloudDbKeyInput')?.value || '';
    const btn = document.getElementById('btnTestCloudDb');
    if (btn)
        btn.disabled = true;
    setCloudDbStatus('testing', 'TESTING CONNECTION...');
    try {
        const result = await testSupabaseConnection(url, key);
        if (result.ok) {
            setCloudDbStatus('connected', 'CLOUD CONNECTED');
            uiToast('success', 'Supabase Connected', result.message);
        }
        else {
            setCloudDbStatus('error', 'CONNECTION FAILED');
            uiAlert({ type: 'error', title: 'Connection Test Failed', text: result.message });
        }
    }
    finally {
        if (btn)
            btn.disabled = false;
    }
}
async function handleSaveCloudDbConnection() {
    if (USER_ROLE !== 'Admin')
        return;
    const url = document.getElementById('cloudDbUrlInput')?.value || '';
    const key = document.getElementById('cloudDbKeyInput')?.value || '';
    const btn = document.getElementById('btnSaveCloudDb');
    if (btn)
        btn.disabled = true;
    setCloudDbStatus('testing', 'VERIFYING...');
    try {
        const testRes = await testSupabaseConnection(url, key);
        if (!testRes.ok) {
            setCloudDbStatus('error', 'CONNECTION FAILED');
            uiAlert({ type: 'error', title: 'Cannot Save Connection', text: testRes.message });
            return;
        }
        const saved = saveSupabaseConfigOverride(url, key);
        const sourceEl = document.getElementById('cloudDbSourceLabel');
        if (sourceEl)
            sourceEl.textContent = `SOURCE: ${saved.source}`;
        setCloudDbStatus('connected', 'CLOUD CONNECTED');
        const confirmReload = await uiConfirm({
            type: 'success',
            title: 'Supabase Configuration Saved',
            text: `Verified connection (${testRes.message}). Reload dashboard now to bind all live sessions to this Supabase project?`,
            confirmText: 'Reload Now',
            cancelText: 'Later'
        });
        if (confirmReload.isConfirmed) {
            window.location.reload();
        }
    }
    catch (err) {
        setCloudDbStatus('error', 'INVALID CONFIG');
        uiAlert({ type: 'warning', title: 'Invalid Configuration', text: err?.message || 'Unable to save settings.' });
    }
    finally {
        if (btn)
            btn.disabled = false;
    }
}
async function handleResetCloudDbOverride() {
    if (USER_ROLE !== 'Admin')
        return;
    const current = getSupabaseConfig();
    if (current.source === 'BUILD ENVIRONMENT') {
        loadCloudDbSettings();
        uiToast('info', 'Already Default', 'Using Build Environment Supabase configuration.');
        return;
    }
    const res = await uiConfirm({
        type: 'warning',
        title: 'Reset Supabase Override?',
        text: 'Remove your local browser override and revert to the Build Environment Supabase configuration?',
        confirmText: 'Reset & Reload',
        danger: true
    });
    if (res.isConfirmed) {
        clearSupabaseConfigOverride();
        window.location.reload();
    }
}
