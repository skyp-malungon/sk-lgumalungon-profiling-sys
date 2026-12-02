"use strict";
// ===============================================================
// SK YOUTH PROFILING SYSTEM - CLIENT-SIDE CSV INGESTION ENGINE
// Municipality of Malungon, Province of Sarangani
// ===============================================================
const MALUNGON_MAPS = {
    sex: { M: 'Male', F: 'Female', P: 'Prefer not to say' },
    civilStatus: { S: 'Single', M: 'Married', W: 'Widowed', D: 'Separated' },
    tribe: { BLA: 'Blaan', TAG: 'Tagakaulo' },
    educStatus: { ISY: 'In-School Youth', OSY: 'Out-of-School Youth' },
    highestEduc: {
        E: 'Elementary', JH: 'Junior HS', SH: 'Senior HS',
        V: 'Vocational', C: 'College', PG: 'Post-Graduate'
    },
    jobs: { ST: 'Student', E: 'Employed', SE: 'Self-Employed', U: 'Unemployed' },
    natureOfWork: {
        ADM: 'Administrative / Clerical', PRO: 'Professional / Technical',
        EDU: 'Education / Teaching', HLT: 'Health / Medical Services',
        SOC: 'Social & Community Development', SEC: 'Protective & Security Services',
        AGR: 'Agriculture / Forestry / Fisheries', SKL: 'Skilled Trades / Technical Services',
        MAN: 'Manufacturing / Production', SAL: 'Sales / Service / Hospitality',
        TRN: 'Transport / Logistics', ICT: 'ICT / Digital Services',
        CRE: 'Creative / Arts / Media', BUS: 'Business / Entrepreneurship',
        DOM: 'Domestic / Personal Services', OFW: 'Overseas / Contractual Work',
        STU: 'Student / Not Currently Employed'
    },
    languages: {
        BLA: 'Blaan', TAG: 'Tagakaulo', FIL: 'Filipino (Tagalog)', ENG: 'English',
        CEB: 'Cebuano (Bisaya)', HIL: 'Hiligaynon (Ilonggo)', ILO: 'Ilocano',
        WAR: 'Waray', KAP: 'Kapampangan', PAN: 'Pangasinense', BIC: 'Bicolano',
        CHA: 'Chavacano', MAR: 'Maranao', MAG: 'Maguindanaon', TAU: 'Tausug',
        SAM: 'Sama-Bajau', MAN: 'Manobo', TBO: "T'boli", HIG: 'Higaonon',
        SUB: 'Subanen', KAN: 'Kankanaey', IFU: 'Ifugao', KAL: 'Kalinga',
        IBA: 'Ibanag', IVA: 'Ivatan', AKL: 'Aklanon', MAS: 'Masbateño', SUR: 'Surigaonon'
    },
    income: {
        B1: 'Below ₱10,000', B2: '₱10,001–₱20,000',
        B3: '₱20,001–₱30,000', A3: 'Above ₱30,000'
    },
    internetAccess: { Y: 'Yes', N: 'No' },
    internetType: { MD: 'Mobile Data', WF: 'Wi-Fi', NO: 'None' },
    interest: {
        Educ: 'Education', Heal: 'Health', Envi: 'Environment', Spor: 'Sports',
        Arts: 'Arts & Culture', Live: 'Livelihood', Gove: 'Governance',
        Digi: 'Digital Innovation', Disa: 'Disaster Response', Gend: 'Gender Equality',
        Entr: 'Entrepreneurship'
    },
    sector: {
        OSY: 'Out-of-School Youth', ISY: 'In-School Youth', WRK: 'Working Youth',
        PWD: 'Youth with Disability (PWD)', IND: 'Indigenous Youth',
        SPY: 'Single Parent Youth', LGBT: 'LGBTQIA+ Youth',
        CICL: 'Youth in Conflict with the Law (CICL)'
    },
    announce: {
        TXT: 'Text Message', FBM: 'Facebook Messenger',
        BRG: 'Barangay Posting', EML: 'Email'
    },
    program: {
        SKL: 'Skills Training', SCH: 'Scholarships', JOB: 'Job Opportunities',
        SPA: 'Sports & Arts Activities', HLT: 'Health & Wellness',
        YLC: 'Youth Leadership Camps', MNT: 'Mental Health Support',
        ENT: 'Entrepreneurship / Livelihood', ENV: 'Environmental Programs'
    },
    participation: {
        VOL: 'As a Volunteer', LDR: 'As a Leader',
        PLN: 'As a Planner', PAR: 'As a Participant'
    }
};
function expandMultiCodes(str, map) {
    if (!str || typeof str !== 'string' || str.trim() === '')
        return typeof str === 'string' ? str : '';
    return str
        .split(';')
        .map(s => s.trim())
        .filter(s => s !== '')
        .map(code => map[code] || code)
        .join('; ');
}
function cleanCsvStr(val, maxLen) {
    const s = val === null || val === undefined ? '' : String(val).trim();
    return maxLen && s.length > maxLen ? s.slice(0, maxLen) : s;
}
/**
 * Parses raw CSV text exported from the Android App,
 * normalizes columns, and expands all shortcodes.
 */
function parseAndNormalizeCsvText(csvText) {
    return new Promise((resolve, reject) => {
        Papa.parse(csvText, {
            skipEmptyLines: true,
            complete: (results) => {
                const rows = results.data;
                if (!rows || rows.length === 0) {
                    return reject(new Error('CSV file is empty.'));
                }
                const isHeader = (r) => {
                    if (!r || !r.length)
                        return false;
                    const col0 = String(r[0] || '').trim().toLowerCase();
                    const col1 = String(r[1] || '').trim().toLowerCase();
                    return col0.includes('timestamp') || col0.includes('time') || col1.includes('form');
                };
                const startIndex = isHeader(rows[0]) ? 1 : 0;
                const normalizedRecords = [];
                const authCtx = window.CURRENT_USER_CONTEXT;
                const sessionRole = authCtx?.role || 'Barangay User';
                const sessionBrgy = authCtx?.barangay || '';
                for (let i = startIndex; i < rows.length; i++) {
                    const rawRow = rows[i];
                    if (!rawRow || rawRow.length < 5)
                        continue;
                    const r = [...rawRow];
                    // Legacy 42-column alignment (insert Sitio at col 13)
                    if (r.length === 42) {
                        r.splice(13, 0, '');
                    }
                    const rawDob = r[6] ? String(r[6]).trim() : '';
                    const dobAge = calculateAgeFromDob(rawDob);
                    const colAge = r[7] !== undefined && r[7] !== null && String(r[7]).trim() !== ''
                        ? parseInt(String(r[7]).trim(), 10)
                        : null;
                    const rawAge = dobAge !== null ? dobAge : (colAge !== null && Number.isFinite(colAge) ? colAge : null);
                    const calculatedAge = rawAge !== null && Number.isFinite(rawAge) && rawAge >= 0 && rawAge <= 120
                        ? Math.floor(rawAge)
                        : null;
                    const rawBarangay = (r[2] || '').trim();
                    const rawName = (r[3] || '').trim();
                    if (!rawName || !rawBarangay)
                        continue;
                    const effectiveBarangay = sessionRole !== 'Admin' && sessionBrgy && sessionBrgy !== 'All'
                        ? sessionBrgy
                        : rawBarangay;
                    const safeUuid = typeof crypto !== 'undefined' && crypto.randomUUID
                        ? crypto.randomUUID().replace(/-/g, '')
                        : Date.now().toString(36) + Math.random().toString(36).substring(2);
                    const rawUid = r[43] ? String(r[43]).trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';
                    const rawFormNo = cleanCsvStr(r[1], 150);
                    const deterministicFormUid = rawFormNo
                        ? rawFormNo.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '')
                        : '';
                    const resolvedUid = rawUid
                        ? rawUid.slice(0, 128)
                        : (deterministicFormUid ? `FORM_${deterministicFormUid.slice(0, 120)}` : `YOUTH_${safeUuid}`);
                    const record = {
                        Timestamp: cleanCsvStr(r[0], 150) || new Date().toISOString(),
                        'FormNo.': rawFormNo,
                        Barangay: cleanCsvStr(effectiveBarangay, 100),
                        'Full Name': cleanCsvStr(rawName, 150),
                        Nickname: cleanCsvStr(r[4], 150),
                        Sex: cleanCsvStr(MALUNGON_MAPS.sex[r[5]] || r[5], 100),
                        'Date of Birth': cleanCsvStr(rawDob, 150),
                        Age: calculatedAge !== null ? calculatedAge : cleanCsvStr(r[7], 30),
                        calculatedAge,
                        ageBracket: getAgeBracketLabel(calculatedAge),
                        'Place of Birth': cleanCsvStr(r[8], 200),
                        'Civil Status': cleanCsvStr(MALUNGON_MAPS.civilStatus[r[9]] || r[9], 100),
                        Tribe: cleanCsvStr(MALUNGON_MAPS.tribe[r[10]] || r[10], 150) || 'Not Specified',
                        Citizenship: cleanCsvStr(r[11], 150) || 'Filipino',
                        Religion: cleanCsvStr(r[12], 150),
                        'Sitio/Purok': cleanCsvStr(r[13], 150),
                        'Complete Address': cleanCsvStr(r[14], 2000),
                        'Contact Number': cleanCsvStr(r[15], 100),
                        'Email Address': cleanCsvStr(r[16], 150),
                        'Educational Status': cleanCsvStr(MALUNGON_MAPS.educStatus[r[17]] || r[17], 150),
                        'Highest Educational Attainment': cleanCsvStr(MALUNGON_MAPS.highestEduc[r[18]] || r[18], 150),
                        'School/Institution': cleanCsvStr(r[19], 250),
                        'Course/Strand': cleanCsvStr(r[20], 200),
                        'Employment Status': cleanCsvStr(MALUNGON_MAPS.jobs[r[21]] || r[21], 150),
                        'Nature of Work': cleanCsvStr(MALUNGON_MAPS.natureOfWork[r[22]] || r[22], 200),
                        'Skills/Talents': cleanCsvStr(r[23], 2000),
                        'Languages Spoken': cleanCsvStr(expandMultiCodes(r[24], MALUNGON_MAPS.languages), 2000),
                        'Member of Youth Organization': cleanCsvStr(r[25], 200) || 'No',
                        Organizations: cleanCsvStr(r[26], 2000),
                        'Leadership Position': cleanCsvStr(r[27], 2000),
                        'Volunteer Activities': cleanCsvStr(r[28], 2000),
                        'Areas of Interest': cleanCsvStr(expandMultiCodes(r[29], MALUNGON_MAPS.interest), 2000),
                        'Youth Sector': cleanCsvStr(expandMultiCodes(r[30], MALUNGON_MAPS.sector), 2000),
                        'Total Household Members': cleanCsvStr(r[31], 50),
                        'Household Income': cleanCsvStr(MALUNGON_MAPS.income[r[32]] || r[32], 150),
                        'Internet Access': cleanCsvStr(MALUNGON_MAPS.internetAccess[r[33]] || r[33], 100),
                        'Internet Connection Type': cleanCsvStr(MALUNGON_MAPS.internetType[r[34]] || r[34], 150),
                        'Preferred Announcement Mode': cleanCsvStr(expandMultiCodes(r[35], MALUNGON_MAPS.announce), 2000),
                        '5-Year Goals': cleanCsvStr(r[36], 2000),
                        'Desired Programs': cleanCsvStr(expandMultiCodes(r[37], MALUNGON_MAPS.program), 2000),
                        'Participation Mode': cleanCsvStr(expandMultiCodes(r[38], MALUNGON_MAPS.participation), 2000),
                        'Data Consent': cleanCsvStr(r[39], 500) || 'Yes',
                        'Date Accomplished': cleanCsvStr(r[40], 150),
                        'SK Data Collector': cleanCsvStr(r[41], 200),
                        'Date Received': cleanCsvStr(r[42], 150),
                        uid: resolvedUid
                    };
                    normalizedRecords.push(record);
                }
                // Deduplicate within the same CSV by uid (prevents PostgreSQL ON CONFLICT batch errors)
                const dedupedByUid = new Map();
                normalizedRecords.forEach(rec => dedupedByUid.set(rec.uid, rec));
                resolve(Array.from(dedupedByUid.values()));
            },
            error: (err) => reject(err)
        });
    });
}
/**
 * Uploads normalized records to Supabase PostgreSQL using chunked upserts.
 */
async function uploadRecordsToSupabase(records, onProgress) {
    if (!supabaseClient)
        throw new Error('Supabase client is not initialized.');
    if (!records || records.length === 0) {
        throw new Error('No records to upload.');
    }
    const CHUNK_SIZE = 100;
    const total = records.length;
    let processed = 0;
    for (let i = 0; i < total; i += CHUNK_SIZE) {
        const chunk = records.slice(i, i + CHUNK_SIZE).map(mapProfileToDb);
        const { error } = await supabaseClient
            .from('youth_profiles')
            .upsert(chunk, { onConflict: 'uid' });
        if (error) {
            console.error(`[CSV Import] Failed at batch starting row ${i + 1}:`, error);
            throw new Error(`Batch starting row ${i + 1}: ${error.message}`);
        }
        processed += chunk.length;
        if (typeof onProgress === 'function') {
            onProgress(Math.min(processed, total), total);
        }
    }
    try {
        const authCtx = window.CURRENT_USER_CONTEXT;
        const currentUser = authCtx?.username || authCtx?.barangay || 'Admin';
        const distinctBrgys = Array.from(new Set(records.map(r => r.Barangay).filter(Boolean)));
        const detectedBrgy = distinctBrgys.length === 1 ? distinctBrgys[0] : (authCtx?.barangay || 'All');
        await supabaseClient.from('audit_logs').insert({
            action: 'CSV_IMPORT',
            record_name: `Batch (${total} profiles)`,
            details: `Imported ${total} youth records for ${distinctBrgys.length > 1 ? distinctBrgys.join(', ') : `Barangay ${detectedBrgy}`}`,
            barangay: detectedBrgy.slice(0, 100),
            user_name: currentUser.slice(0, 100)
        });
    }
    catch (logErr) {
        console.warn('[Audit Log] Failed to write CSV import log:', logErr);
    }
    return { success: true, count: total, barangay: records[0]?.Barangay || 'Various' };
}
