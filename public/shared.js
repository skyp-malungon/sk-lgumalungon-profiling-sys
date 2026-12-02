"use strict";
// ===============================================================
// SK YOUTH MANAGEMENT SYSTEM - SHARED TYPES, CONSTANTS & HELPERS
// Municipality of Malungon, Province of Sarangani
// ===============================================================
const BARANGAY_CODE_MAP = {
    'Alkikan': '01', 'Ampon': '02', 'Atlae': '03', 'Banahaw': '04', 'Banate': '05',
    'Blaan': '06', 'Datal Batong': '07', 'Datal Bila': '08', 'Datal Tampal': '09', 'J.P. Laurel': '10',
    'Kawayan': '11', 'Kibala': '12', 'Kiblat': '13', 'Kinabalan': '14', 'Lower Mainit': '15',
    'Lutay': '16', 'Malabod': '17', 'Malalag Cogon': '18', 'Malandag': '19', 'Malungon Gamay': '20',
    'Nagpan': '21', 'Panamin': '22', 'Poblacion': '23', 'San Juan': '24', 'San Miguel': '25',
    'San Roque': '26', 'Talus': '27', 'Tamban': '28', 'Upper Biangan': '29', 'Upper Lumabat': '30',
    'Upper Mainit': '31'
};
const BARANGAYS = Object.keys(BARANGAY_CODE_MAP);
function escapeHtml(str) {
    if (str === null || str === undefined)
        return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
/**
 * Parses YYYY-MM-DD in local calendar time to avoid UTC midnight off-by-one shifts.
 */
function parseLocalDateInput(dateStr) {
    const trimmed = dateStr.trim();
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (isoMatch) {
        const year = Number(isoMatch[1]);
        const month = Number(isoMatch[2]) - 1;
        const day = Number(isoMatch[3]);
        const dt = new Date(year, month, day);
        if (dt.getFullYear() === year && dt.getMonth() === month && dt.getDate() === day) {
            return dt;
        }
        return null;
    }
    const parsed = new Date(trimmed);
    return isNaN(parsed.getTime()) ? null : parsed;
}
function calculateAgeFromDob(dateOfBirth, referenceDate) {
    if (!dateOfBirth || typeof dateOfBirth !== 'string')
        return null;
    const birthDate = parseLocalDateInput(dateOfBirth);
    if (!birthDate)
        return null;
    const today = referenceDate || new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--;
    }
    return age >= 0 ? age : null;
}
function getAgeBracketLabel(age) {
    if (age === null || age === undefined || isNaN(age))
        return 'Unknown';
    if (age < 15)
        return 'Below 15';
    if (age >= 15 && age <= 17)
        return 'Youth (15–17)';
    if (age >= 18 && age <= 24)
        return 'Youth (18–24)';
    if (age >= 25 && age <= 29)
        return 'Youth (25–29)';
    return '30+';
}
function formatLocalDate(date) {
    const d = date || new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}
function formatDateTimeDisplay(value) {
    if (!value)
        return '-';
    let parsed = null;
    if (value instanceof Date) {
        parsed = value;
    }
    else if (typeof value === 'string' || typeof value === 'number') {
        parsed = new Date(value);
    }
    if (!parsed || isNaN(parsed.getTime()))
        return '-';
    return parsed.toLocaleString([], {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}
