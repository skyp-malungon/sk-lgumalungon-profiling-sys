"use strict";
// ===============================================================
// SK YOUTH PROFILING PORTAL (PUBLIC ePROFILING FORM)
// Municipality of Malungon, Province of Sarangani
// ===============================================================
(() => {
    const IS_FORM_OPEN = true;
    const OFFLINE_QUEUE_KEY = 'sk_pending_submissions_v1';
    const toastEl = document.getElementById('toast');
    const toastText = document.getElementById('toastText');
    function showToast(msg) {
        if (!toastEl || !toastText)
            return;
        toastText.textContent = msg;
        toastEl.classList.add('show');
        setTimeout(() => toastEl.classList.remove('show'), 3000);
    }
    const stepForm = document.getElementById('step-form');
    const stepQR = document.getElementById('step-qr');
    const stepClosed = document.getElementById('step-closed');
    function showStep(step) {
        stepForm?.classList.add('hidden');
        stepQR?.classList.add('hidden');
        stepClosed?.classList.add('hidden');
        if (!IS_FORM_OPEN) {
            stepClosed?.classList.remove('hidden');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        if (step === 'form')
            stepForm?.classList.remove('hidden');
        if (step === 'qr')
            stepQR?.classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    function loadOfflineQueue() {
        try {
            const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
            if (!raw)
                return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        }
        catch {
            return [];
        }
    }
    function saveOfflineQueue(queue) {
        try {
            if (queue.length === 0) {
                localStorage.removeItem(OFFLINE_QUEUE_KEY);
            }
            else {
                localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
            }
        }
        catch (err) {
            console.warn('[Offline Queue] Failed to persist queue:', err);
        }
    }
    async function syncOfflineSubmissions() {
        if (!supabaseClient || !navigator.onLine)
            return;
        const queue = loadOfflineQueue();
        if (queue.length === 0)
            return;
        const remaining = [];
        let syncedCount = 0;
        for (const item of queue) {
            try {
                const trackingNumber = await getNextFormNumber(item.barangayCode || '01');
                const payload = { ...item.payload, 'FormNo.': trackingNumber };
                const { error } = await supabaseClient.from('online_submissions').insert({
                    barangay: String(item.barangay || 'Unknown').slice(0, 100),
                    full_name: String(item.fullName || 'Unknown').slice(0, 150),
                    payload
                });
                if (error)
                    throw error;
                syncedCount++;
            }
            catch {
                remaining.push(item);
            }
        }
        saveOfflineQueue(remaining);
        if (syncedCount > 0) {
            showToast(`Synced ${syncedCount} offline registration${syncedCount === 1 ? '' : 's'} to cloud.`);
        }
    }
    const collegesList = [
        'AB Community Development', 'AB Economics', 'AB English', 'AB Filipino', 'AB History',
        'AB Human Resource Managament', 'AB Literary and Cultural Studies', 'AB Political Science',
        'AB Psychology', 'AB Sociology', 'AB Theology', 'Aircraft Maintenance Technology',
        'B Christian Ministry', 'B Early Childhood Education', 'B Elementary Education',
        'B English Education', 'B English Language', 'B Forensic Science', 'B Human Services',
        'B Library and Information Science', 'B Multimedia Arts', 'B Physical Education',
        'B Public Administration', 'B Secondary Education', 'B Special Needs Education',
        'B Technical Vocational Education', 'B Technology and Livelihood Education',
        'Bachelor of Science in Fine Arts Major in Painting', 'BS Accountancy',
        'BS Accounting Information System', 'BS Aeronautical Engineering', 'BS Agribusiness Management',
        'BS Agricultural Technology', 'BS Agriculture', 'BS Agriculture Agronomy',
        'BS Agriculture and Biosystems Engineering', 'BS Agriculture Economics', 'BS Agroforestry',
        'BS Anthropology', 'Bs Architecture', 'BS Arts in Psychology', 'BS Biology',
        'BS Business Administration', 'BS Business Administration Human Resource Management',
        'BS Business Administration Operational Management', 'BS Chemical Engineering',
        'BS Civil Engineering', 'BS Community Development', 'BS Computer Engineering',
        'BS Computer Science', 'BS Criminology', 'BS Culinary Management', 'BS Customs Administration',
        'BS Economics', 'BS Electrical Engineering', 'BS Electronics and Communication Engineering',
        'BS Electronics Engineering', 'BS Engineering Technology', 'BS Entrepreneurship',
        'BS Environmental Science', 'BS Exercise and Sports Science', 'BS Fisheries',
        'BS Forestry', 'BS Geodetic Engineering', 'BS Hospitality Management',
        'BS Hotel and Restaurant Management', 'BS Hotel Management', 'BS Industrial Engineering',
        'BS Information System and Arts', 'BS Information Technology', 'BS International Culinary',
        'BS Legal Management', 'BS Management Accounting', 'BS Marine Biology',
        'BS Marine Engineering', 'BS Marine Transportation', 'BS Mathematics',
        'BS Mechanical Engineering', 'BS Medical Technology', 'BS Midwifery', 'BS Nursing',
        'BS Occupation Therapy', 'BS Office Administration', 'BS Pertroleum Engineering',
        'BS Pharmacy', 'BS Psychology', 'BS Radiologic Technology', 'BS Social Work',
        'BS Technology and Livelihood Education', 'BS Tourism Management', 'BS Veterinary Technology',
        'Certificate of Agricultural Science', 'College of Arts and Sciences',
        'DIPLOMA IN FISH PROCESSING', 'DIPLOMA IN FISH TECH - AQUACULTURE',
        'Diploma in Information Technology', 'Diploma of Automotive', 'Diploma of Midwifery',
        'BA Communication', 'BS Entertainment and Multimedia'
    ];
    const schoolsList = [
        'Adventist College of Technology, Inc.', 'AMYA Polytechnic College. Inc', 'Arriesgado college Foundation Inc',
        'Assumption College of Davao', 'Aviation Institute of General Santos City', 'AVS Aeroviation School of Mindanao Inc.',
        'Brokenshire College - Davao City', 'Brokenshire College SOCSKSARGEN, Inc.',
        'Carmelo C. Delos Cientos Sr. National trade school (CCNTS- TESDA)', 'Central Mindanao University',
        'Cor Jesu College, Inc.', 'Cronasia Foundation College Inc.', 'Davao Central College',
        'Davao del Sur State College', 'Davao Doctors College', 'Davao Medical School Foundation',
        'Davao Merchant Marine Academy College of Southern Philippines', 'Envirogreen School of Technology',
        'Filipino Canadian Community College', 'General Santos Academy, INC.',
        'General Santos Doctors Medical School Foundation, INC.', 'GENSAN COLLEGE OF TECHNOLOGY',
        'Gensantos Foundation College, Inc.', 'GLAN INSTITUTE TECHNOLOGY', 'Goldenstate College - GSC',
        'Goldenstate College - Malandag', 'Green Valley College Foundation', 'Holy Child College of Davao',
        'Holy Cross of Davao College, Inc.', 'Holy Trinity College of General Santos City',
        'i-Link College of Science and Technology, INC', 'INTERNATIONAL SCHOOL OF ARTS AND CULINARY OF DAVAO CITY',
        'Joji Ilagan International School', 'Lyceum of the Philippines - Davao', 'MATS College of Technology',
        'MINDANAO KOKUSAI DAIGKKU', 'Mindanao Medical Foundation College', 'Mindanao Polytechnic College',
        'Mindanao Regional Bible College', 'Mindanao State University - GSC', 'Mindanao State University - IIT',
        'MMG College', 'Mountain View College of Bukidnon', 'New Brighton School of the Philippines, INC',
        'Notre Dame of Dadiangas University', 'Pacific Southbay College, INC', 'Palawan State University',
        'Polytechnic College of Davao del Sur, Inc.', 'Polytechnic College of General Santos City, Inc.',
        'Primasia Foundation College, Inc.', 'Ramon Magsaysay Memorial Colleges', 'Regency Polytechnic College INC.',
        'South East Asian Institute of Technology, Inc.', 'South Philippine Adventist College',
        'Southeastern College of Padada', 'Southpoint College of Arts and Technology, Inc.',
        'SPAMAST - Matti, Digos', 'St. Alexius College, INC', 'St. John Paul II College of Davao City',
        "St. Peter's College of Toril, INC", 'STI College General Santos City', 'Stratford International School',
        'Sultan Kudarat State University', 'The Rizal Memorial Colleges, Inc.', 'University of Immaculate Conception',
        'University of Mindanao - Davao', 'University of Mindanao - Tagum Branch', 'University of Mindanao Digos College',
        'University of Science and Technology of Southern Philippines', 'University of Southeastern Philippines',
        'University of Southern Mindanao', 'University of the Philippines Mindanao', 'Villamor College of Business and Arts',
        'MSU-MAGUINDANAO', 'Agro Industrial Foundation', 'UP Manila-School of Health Sciences (Koronadal)',
        'Notre Dame Of Marbel University', 'Adventist Medical Center College', 'CAGAYAN DE ORO COLLEGE',
        'University of the Philippines - Cebu', 'University of Santo Thomas-Gensan', 'CARAGA STATE UNIVERSITY',
        'North Valley College'
    ];
    const MALUNGON_SITIOS = {
        'Alkikan': ['Proper', 'Crossing', 'Bulok Calon', 'Bago', 'Datalta Spring', 'Balite', 'Constantino', 'Nian'],
        'Ampon': ['Anunang', 'Crossing', 'Proper', 'Katipunan', 'Cape', 'Abrason', 'Doldol', 'Malalag Tubig', 'Balayong', 'Saboy', 'Bagong Silang', 'Galang'],
        'Atlae': ['Purok 1', 'Purok 2', 'Purok 3', 'Purok 4', 'Purok 5', 'Orchids', 'Lupa', 'Alcantara', 'Daisy', 'Alwas', 'Almaray', 'Mateo'],
        'Blaan': ['Purok 1', 'Purok 2', 'Purok 3', 'Purok 4', 'Blago', 'Datal Lutay', 'Datal Bago', 'Samlang', 'Magbo', 'Magbok'],
        'Banahaw': ['Proper', 'Paraiso', 'Narra', 'Katipunan', 'Balite', 'Kalubihan', 'Sabidla', 'Pagang', 'Karay-a', 'West Consolacion', 'San Miguel', 'Santol', 'Langka', 'Eucalyptus', 'East Consolacion', 'Acacia', 'Macupa', 'Santan', 'Foxtrot', 'Mahugani'],
        'Banate': ['Calinan', 'New Bankerohan', 'Sta. Cruz', 'Purok 1', 'Purok 2', 'San Agustin', 'Doldol', 'Purok 3', 'Kalisig', 'Purok 4', 'Purok 5', 'Tagaytay 1', 'Tagaytay 2'],
        'Datal Batong': ['Proper West', 'Proper East', 'Lapla', 'Centro 1', 'Centro 2', 'Lantubo', 'Gumelo', 'Liburon', 'Atmurok', 'Luz', 'Kilil Datal', 'Kugang', 'Maligaya', 'Labtong', 'Gumulen', 'Datal Baca'],
        'Datal Bila': ['Proper', 'Talfu', 'Sumalfa', 'Sampaguita', 'Dalhia', 'Upper Datal Bila', 'Duranta', 'Daisy', 'Mangga', 'Samlang'],
        'Datal Tampal': ['Proper-North', 'JLC', 'Sampaguita', 'Daisy', 'Rosas', 'Mansanilla', 'Paradise', 'Proper-South', 'Galleon', 'Alcantara', 'Lupa', 'Mauswagon', 'Gusaslang', 'Falwenawa', 'Cabugaw', 'Babogowan', 'Waling-waling North', 'Jabonillo', 'Ulo Malandag', 'Baguil', 'Flume', 'Purok 1', 'Purok 2', 'Purok 3', 'Lamlifew', 'Katlong', 'Boni', 'Supan', 'Datal Bulol', 'Sano', 'Almaray', 'Landilis'],
        'J.P. Laurel': ['Proper East', 'Tribal Village', 'Proper West', 'Lagas', 'Kurbada', 'New Visayas', 'Sagrada', 'Sto. Niño', 'Tagbungan', 'Sabangan East', 'Sabangan West'],
        'Kawayan': ['Tama', 'Bagong Silang', 'Sampaguita', 'Akos', 'Samaringa', 'Pag-asa', 'Mamacao', 'Gumamela', 'Bogo', 'Balite', 'Docientos-Southwest', 'Puting Lihaw Panamin', 'Matanggo', 'Docientos-Southeast', 'Pinetree'],
        'Kibala': ['Proper', 'Sampaguita', 'Orchids', 'Santan', 'Cosmos', 'Calachuchi', 'Gumamela', 'Rosal', 'Water lily', 'El Kalon', 'Bago', 'Datal Muling'],
        'Kiblat': ['Proper', 'Crossing', 'Pinagpala', 'Pag-asa', 'Masayahon', 'Malipayon', 'Mabinuligon', 'Makugihon', 'Bongfongol', 'New Alcantara', 'Nian', 'Kamdaat North', 'Lower Kiblat', 'Kamdaat South', 'Quiblatin', 'Roaman', 'Kapatagan'],
        'Kinabalan': ['Proper', 'Upper', 'Lower', 'Riverside', 'San Vicente', 'Busay', 'Sto. Niño', 'Libwa', 'Kalisig', 'Landayan', 'Tugas', 'Aircon', 'Manga', 'Mahayahay', 'Baliton', 'Patulang', 'Tambulang', 'Bungaran'],
        'Lower Mainit': ['Purok 1', 'Purok 2', 'Purok 3', 'Purok 4', 'Kawayan', 'Tuna', 'Calcam', 'Pagasawan', 'Malinao', 'Banganga', 'Campo'],
        'Lutay': ['Proper', 'Honkera', 'Campua', 'Cambudlot', 'Duay Abo', 'Capandungan', 'Upper Cabingkol', 'Lower Cabingkol', 'Dalamuan', 'Kitook', 'Maluwaan', 'Malacabo', 'Lemonso', 'Mayla', 'Salingkumot', 'Kasayan', 'Tugal', 'Langkuas', 'Laginan', 'Banahaw-Baloy', 'Kisalama', 'Lablabon', 'Sampaw', 'Makalong'],
        'Malabod': ['Proper', 'Malinao', 'Panuan', 'Carillo', 'Tinago', 'Lamkling', 'Beoy', 'Sunflower', 'Sampaguita', 'Centenial', 'Datal Bago', 'Balnigue', 'Balngulos', 'Maglirong', 'Malbulig', 'Linay', 'Samling', 'Lamlangil', 'Siman'],
        'Malalag Cogon': ['Crossing Coronado', 'Masagana', 'Tabok', 'Purok 1', 'Purok 2', 'Purok 3', 'Purok 4', 'Sodaco West', 'Kitakal', 'Fatima', 'Compact'],
        'Malandag': ['Sampaguita', 'Molave', 'Mabuhay', 'Apitong', 'DamadeNoche', 'North', 'Santan', 'Bayabas', 'Poinsettia', 'Chico', 'Durian', 'Saging', 'Niyog', 'Gumamela', 'Sampalok', 'Yakal', 'Ilang-ilang', 'Saging street', 'Bougainvilla', 'Anthorium', 'Waling-waling', 'Upper Datal-as', 'Lower Datal-as', 'Cabtog', 'Macnit-P1', 'Macnit-P2', 'Macnit-P3', 'Macnit-P4', 'Sta. Cruz', 'Cadena de Amor', 'Camia', 'Adelfa', 'Rosal', 'Lawaan', 'Mangga', 'Rosas', 'Doña Aurora', 'Everlasting', 'Avocado', 'Daisy', 'Dalhia', 'Akbayak', 'Toning', 'Sunflower', 'Basac-Crusher', 'Basac-P1', 'Basac-P2', 'Basac-P3', 'Basac-P4', 'Basac-P5', 'Basac-P6', 'Buayan', 'Lower Mateo', 'Lamcanal - P1', 'Lamcanal - P2', 'Lamcanal - P3', 'Lamcanal - P4', 'Lamcanal - P5', 'Lamcanal - P6', 'Lamcanal - P7', 'Upper Lamcanal', 'Lower Lamcanal - P8', 'Lower Lamcanal - P9', 'Pulatana - P1', 'Pulatana - P2', 'Pulatana - P3', 'Pulatana - P4', 'Pulatana - P5', 'Pabling', 'Pulatana - P6', 'Pulatana - P7', 'Pulatana - P8', 'Pulatana - P9', 'Almungan'],
        'Malungon Gamay': ['Proper', 'Purok 1', 'Purok 2', 'Purok 3', 'Purok 4', 'Purok 5', 'Purok 6', 'Purok 7', 'Purok 8', 'Purok 9', 'Purok 10', 'Kibawalan', 'Kilang', 'Bagyasan', 'Purok 11', 'Campo Logging', 'Gaway-Gaway', 'Tolentino'],
        'Nagpan': ['Pag-asa', 'Proper', 'Malakas', 'Young', 'Avocado', 'Sapa', 'Jecupe', 'Gulada', 'Lao', 'Lamalmol', 'San Roque', 'Labantak', 'Upper', 'Rancho', 'Bantak', 'Dalangdang'],
        'Panamin': ['Proper', 'Manipis', 'Balobo', 'Malakas', 'Angos', 'Pekong', 'Pantang', 'Manambay', 'Palawan', 'Olong', 'Ani', 'Maylaya', 'Alimao', 'Liyang', 'Patag'],
        'Poblacion': ['Kityan Daku', 'Riverside', 'Buntalan', 'Kityan Gamay', 'Purok Maliwanag A', 'Purok Maliwanag B, PACMAN Village', 'Purok Katipunan A North', 'Purok Katipunan B South', 'Purok Cebuano South', 'Majo', 'Purok Cebuano Southeast', 'Purok Cebuano - NE', 'Purok Cebuano - NW', 'Purok Cebuano - SW', 'Purok Lower Pangyan', 'Talaytay', 'Miangcag S', 'Namima', 'Purok Pacheco', 'Miancag North', 'Kalonbarak', 'Alnihan', 'Gabo', 'Kitbog', 'IP Village', 'New Antique', 'Sitio Maballo', 'Ariston', 'Sitio Bangkal', 'Napla', 'Sitio Talacubing', 'Bato', 'Sitio Balacayo North', 'Sitio Balacayo South', 'Lower Biangan'],
        'San Juan': ['Proper', 'Malaygang', 'Maygatong', 'Mamaon', 'Olayan', 'Dulaw', 'Maynala', 'Selup', 'Bulay', 'Mahayahay', 'Ellan', 'Dalilan', 'Tagalet'],
        'San Miguel': ['Proper', 'San Pablo', 'San Pdero', 'Pag-asa', 'Mamacao', 'Tagakaulo', 'Inalaran', 'Patonic', 'Riverside', 'Dayaga', 'Malatuway', 'Bantalaan', 'Salugsog'],
        'San Roque': ['Upper Lilan', 'Lower Lilan', 'Pangi', 'Proper Duranta', 'Talisay', 'Acacia', 'Mangga', 'Mansanitas', 'Rosas', 'Santan', 'Crossing', 'Sampalok', 'Sto. Niño', 'Sambag', 'Binugawan', 'Lower Kaputian', 'Upper Kaputian', 'Lower Maygalang', 'Lilan', 'Lagas', 'Kisablay', 'Upper Maygalang', 'Columbio', 'Inalaran', 'Kibalisaon', 'Balite', 'Kulatungon'],
        'Talus': ['Agdao', 'Ilang-Ilang', 'Molave', 'Barobo 1', 'Barobo 2', 'Talisay'],
        'Tamban': ['Saligan', 'Sambag', 'Sangguyan', 'Mabuhay', 'Tagaytay', 'Talisay', 'Tapcan', 'Gabo', 'Macao', 'Panamin', 'Balitangan', 'Abcalag', 'Kablala', 'Malinis', 'Laminol', 'Lambungad', 'Tinago', 'Lamlangil', 'Langcuas', 'Calbangan', 'Nian', 'Lumagok', 'Kidulayan', 'Beneli', 'Sufaam Lanob', 'Kidungon', 'Kiturok', 'Calaniogan', 'Camugna', 'Caniogan', 'Ambang', 'Pekong', 'Mahayag', 'Danao', 'Batang', 'Mati'],
        'Upper Biangan': ['Proper', 'Kalubihan', 'Proper - North', 'Camarin A', 'Camarin B', 'Bahada A', 'Bahada B', 'Cebuano', 'Basac', 'Talnak', 'Laray', 'Lambalot', 'Kisabat'],
        'Upper Lumabat': ['Proper', 'Sibukaw', 'Mangga', 'Samling', 'Campo', 'Inumpaan', 'Tipak', 'Katipunan', 'Mamaon', 'Pagalangan', 'Lugigi', 'Tandawanan', 'Patag', 'Liabod', 'Kiabol', 'Tuna', 'Ulong'],
        'Upper Mainit': ['Proper', 'Market', 'Purok 1', 'Terminal', 'Anahaw', 'Tribal', 'Nangka', 'Dano', 'Isdaan', 'Kalagan', 'Rancho', 'Dumanig', 'Bukay', 'Teresita', 'Sodaco', 'Inyam', 'Blackstone', 'Kaputian', 'Kawayan', 'Sto. Niño', 'Matin-aw', 'Buntod Tala', 'Patulang', 'Narra', 'Crossing', 'Buntod Ulo', 'Balayong', 'Taclobo', 'Tino', 'Macupa', 'Taligding', 'Manabawon', 'Mabuhay']
    };
    function setupUppercaseFields() {
        const uppercaseFields = [
            'last_name', 'first_name', 'middle_name', 'nickname', 'pob', 'religion', 'sitio_purok_other', 'address',
            'tribe_other', 'school', 'course', 'skills', 'orgs', 'lead_pos'
        ];
        uppercaseFields.forEach(fieldId => {
            const field = document.getElementById(fieldId);
            if (!field)
                return;
            field.addEventListener('input', function () {
                const start = this.selectionStart;
                const end = this.selectionEnd;
                this.value = this.value.toUpperCase();
                if (start !== null && end !== null) {
                    this.setSelectionRange(start, end);
                }
            });
            field.addEventListener('blur', function () {
                this.value = this.value.toUpperCase();
            });
        });
    }
    function createChipGroup(containerId, options, multiple = true) {
        const container = document.getElementById(containerId);
        if (!container)
            return;
        container.innerHTML = '';
        options.forEach(opt => {
            const label = document.createElement('label');
            label.className = 'chip';
            const input = document.createElement('input');
            input.type = multiple ? 'checkbox' : 'radio';
            input.name = containerId + (multiple ? '[]' : '');
            input.value = opt.value;
            const span = document.createElement('span');
            span.textContent = opt.label;
            label.appendChild(input);
            label.appendChild(span);
            input.addEventListener('change', () => {
                if (!multiple) {
                    Array.from(container.querySelectorAll('.chip')).forEach(c => c.classList.remove('active'));
                }
                label.classList.toggle('active', input.checked);
            });
            container.appendChild(label);
        });
    }
    const dobInput = document.getElementById('dob');
    const ageInput = document.getElementById('age');
    function syncAgeFromDob() {
        if (!ageInput)
            return;
        const age = calculateAgeFromDob(dobInput?.value);
        ageInput.value = age !== null ? String(age) : '';
    }
    dobInput?.addEventListener('change', syncAgeFromDob);
    dobInput?.addEventListener('input', syncAgeFromDob);
    const youthOrgMemberSelect = document.getElementById('youth_org_member');
    const orgFields = document.getElementById('org_fields');
    const orgsInput = document.getElementById('orgs');
    const leadPosInput = document.getElementById('lead_pos');
    youthOrgMemberSelect?.addEventListener('change', function () {
        if (!orgFields || !orgsInput || !leadPosInput)
            return;
        if (this.value === 'Yes') {
            orgFields.style.display = 'block';
            orgsInput.value = '';
            leadPosInput.value = '';
        }
        else {
            orgFields.style.display = 'none';
            orgsInput.value = this.value === 'No' ? 'N/A' : '';
            leadPosInput.value = this.value === 'No' ? 'N/A' : '';
        }
    });
    window.addEventListener('load', () => {
        if (!IS_FORM_OPEN) {
            showStep('closed');
            return;
        }
        syncOfflineSubmissions();
        const urlParams = new URLSearchParams(window.location.search);
        const brgyParam = urlParams.get('brgy');
        const brgyFieldGroup = document.getElementById('barangayFieldGroup');
        const welcomeBanner = document.getElementById('welcomeBanner');
        if (brgyParam) {
            const brgySelect = document.getElementById('barangay');
            if (brgySelect) {
                const cleanParam = brgyParam.trim();
                const paddedParam = cleanParam.padStart(2, '0');
                const matchedOpt = Array.from(brgySelect.options).find(opt => opt.value === cleanParam ||
                    opt.value === paddedParam ||
                    opt.text.toLowerCase() === cleanParam.toLowerCase());
                if (matchedOpt) {
                    brgySelect.value = matchedOpt.value;
                    const brgyName = matchedOpt.text;
                    if (welcomeBanner) {
                        welcomeBanner.innerHTML = `<i class="fas fa-hand-sparkles"></i> Hello, Welcome to Barangay ${escapeHtml(brgyName)} Youth Profiling, Are you ready?`;
                        welcomeBanner.style.display = 'block';
                    }
                    if (brgyFieldGroup)
                        brgyFieldGroup.style.display = 'none';
                    brgySelect.dispatchEvent(new Event('change'));
                    return;
                }
            }
        }
        if (brgyFieldGroup)
            brgyFieldGroup.style.display = 'block';
        if (welcomeBanner)
            welcomeBanner.style.display = 'none';
    });
    window.addEventListener('online', () => {
        syncOfflineSubmissions();
    });
    const TOTAL_SECTIONS = 7;
    let currentSection = 1;
    const SECTION_TITLES = [
        'Personal Information',
        'Educational & Employment',
        'Involvement & Participation',
        'Youth Sector Identification',
        'Household & Community',
        'Aspirations & Needs',
        'Data Privacy & Signature'
    ];
    const stepBadge = document.getElementById('stepBadge');
    const stepTitle = document.getElementById('stepTitle');
    const progressFill = document.getElementById('progressFill');
    const btnPrevSection = document.getElementById('btnPrevSection');
    const btnNextSection = document.getElementById('btnNextSection');
    const btnSaveForm = document.getElementById('btnSaveForm');
    function updateWizardUI() {
        document.querySelectorAll('.form-section').forEach(sec => {
            const secIdx = parseInt(sec.getAttribute('data-section') || '0', 10);
            const htmlSec = sec;
            if (secIdx === currentSection) {
                htmlSec.classList.add('active');
                htmlSec.style.display = 'block';
            }
            else {
                htmlSec.classList.remove('active');
                htmlSec.style.display = 'none';
            }
        });
        const percent = ((currentSection / TOTAL_SECTIONS) * 100).toFixed(1);
        if (progressFill)
            progressFill.style.width = `${percent}%`;
        if (stepBadge)
            stepBadge.innerHTML = `<i class="fas fa-layer-group"></i> Section ${currentSection} of ${TOTAL_SECTIONS}`;
        if (stepTitle)
            stepTitle.textContent = SECTION_TITLES[currentSection - 1] || '';
        if (btnPrevSection)
            btnPrevSection.style.display = currentSection === 1 ? 'none' : 'inline-flex';
        if (btnNextSection)
            btnNextSection.style.display = currentSection === TOTAL_SECTIONS ? 'none' : 'inline-flex';
        if (btnSaveForm)
            btnSaveForm.style.display = currentSection === TOTAL_SECTIONS ? 'inline-flex' : 'none';
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    function validateSection(sectionNum) {
        const sectionEl = document.querySelector(`.form-section[data-section="${sectionNum}"]`);
        if (!sectionEl)
            return true;
        const fields = sectionEl.querySelectorAll('input, select, textarea');
        for (const field of Array.from(fields)) {
            if (field.offsetParent === null) {
                if (field.id === 'barangay' && !field.value) {
                    showToast('Please select a Barangay.');
                    return false;
                }
                continue;
            }
            if (!field.checkValidity()) {
                field.reportValidity();
                showToast('Please fill out all required fields before continuing.');
                return false;
            }
        }
        return true;
    }
    btnNextSection?.addEventListener('click', () => {
        if (validateSection(currentSection) && currentSection < TOTAL_SECTIONS) {
            currentSection++;
            updateWizardUI();
        }
    });
    btnPrevSection?.addEventListener('click', () => {
        if (currentSection > 1) {
            currentSection--;
            updateWizardUI();
        }
    });
    document.addEventListener('DOMContentLoaded', () => {
        if (!IS_FORM_OPEN)
            return;
        setupUppercaseFields();
        const schoolsDatalist = document.getElementById('schools_datalist');
        if (schoolsDatalist) {
            schoolsDatalist.innerHTML = '';
            schoolsList.forEach(school => {
                const opt = document.createElement('option');
                opt.value = school;
                schoolsDatalist.appendChild(opt);
            });
        }
        const collegesDatalist = document.getElementById('colleges_datalist');
        if (collegesDatalist) {
            collegesDatalist.innerHTML = '';
            collegesList.forEach(college => {
                const opt = document.createElement('option');
                opt.value = college;
                collegesDatalist.appendChild(opt);
            });
        }
        const tribeSelect = document.getElementById('tribe');
        const tribeOtherInput = document.getElementById('tribe_other');
        if (tribeSelect && tribeOtherInput) {
            tribeSelect.addEventListener('change', function () {
                if (this.value === 'Others') {
                    tribeOtherInput.classList.remove('hidden');
                    tribeOtherInput.focus();
                }
                else {
                    tribeOtherInput.classList.add('hidden');
                    tribeOtherInput.value = '';
                }
            });
        }
        const brgySelect = document.getElementById('barangay');
        const sitioSelect = document.getElementById('sitio_purok');
        const sitioOtherInput = document.getElementById('sitio_purok_other');
        function updateSitiosForBarangay() {
            if (!brgySelect || !sitioSelect)
                return;
            const selectedName = brgySelect.options[brgySelect.selectedIndex]?.text?.trim() || '';
            sitioSelect.innerHTML = '';
            if (!selectedName || !MALUNGON_SITIOS[selectedName]) {
                sitioSelect.innerHTML = '<option value="">Select Barangay First</option>';
                sitioSelect.disabled = true;
                if (sitioOtherInput) {
                    sitioOtherInput.classList.add('hidden');
                    sitioOtherInput.value = '';
                }
                return;
            }
            sitioSelect.disabled = false;
            sitioSelect.innerHTML = '<option value="">Select Sitio / Purok</option>';
            MALUNGON_SITIOS[selectedName].forEach(s => {
                const opt = document.createElement('option');
                opt.value = s;
                opt.textContent = s;
                sitioSelect.appendChild(opt);
            });
            const otherOpt = document.createElement('option');
            otherOpt.value = 'Other';
            otherOpt.textContent = 'Other (Please specify)';
            sitioSelect.appendChild(otherOpt);
            if (sitioOtherInput) {
                sitioOtherInput.classList.add('hidden');
                sitioOtherInput.value = '';
            }
        }
        if (brgySelect) {
            brgySelect.addEventListener('change', updateSitiosForBarangay);
            if (brgySelect.value)
                updateSitiosForBarangay();
        }
        if (sitioSelect && sitioOtherInput) {
            sitioSelect.addEventListener('change', function () {
                if (this.value === 'Other') {
                    sitioOtherInput.classList.remove('hidden');
                    sitioOtherInput.focus();
                }
                else {
                    sitioOtherInput.classList.add('hidden');
                    sitioOtherInput.value = '';
                }
            });
        }
        updateWizardUI();
        const privacyConsent = document.getElementById('privacyConsent');
        if (privacyConsent && btnSaveForm) {
            privacyConsent.addEventListener('change', function () {
                btnSaveForm.disabled = !this.checked;
                btnSaveForm.style.opacity = this.checked ? '1' : '0.5';
                btnSaveForm.style.cursor = this.checked ? 'pointer' : 'not-allowed';
            });
        }
        createChipGroup('interestsGroup', [
            { value: 'Education', label: 'Education' },
            { value: 'Health', label: 'Health' },
            { value: 'Environment', label: 'Environment' },
            { value: 'Sports', label: 'Sports' },
            { value: 'Arts & Culture', label: 'Arts & Culture' },
            { value: 'Livelihood', label: 'Livelihood' },
            { value: 'Governance', label: 'Governance' },
            { value: 'Digital Innovation', label: 'Digital Innovation' },
            { value: 'Disaster Response', label: 'Disaster Response' },
            { value: 'Gender Equality', label: 'Gender Equality' },
            { value: 'Entrepreneurship', label: 'Entrepreneurship' }
        ], true);
        createChipGroup('sectorGroup', [
            { value: 'Out-of-School Youth', label: 'Out-of-School Youth' },
            { value: 'In-School Youth', label: 'In-School Youth' },
            { value: 'Working Youth', label: 'Working Youth' },
            { value: 'Youth with Disability', label: 'Youth with Disability' },
            { value: 'Indigenous Youth', label: 'Indigenous Youth' },
            { value: 'Single Parent Youth', label: 'Single Parent Youth' },
            { value: 'LGBTQIA+ Youth', label: 'LGBTQIA+ Youth' }
        ], true);
        createChipGroup('incomeGroup', [
            { value: 'Below ₱10,000', label: 'Below ₱10,000' },
            { value: '₱10,001–₱20,000', label: '₱10,001–₱20,000' },
            { value: '₱20,001–₱30,000', label: '₱20,001–₱30,000' },
            { value: 'Above ₱30,000', label: 'Above ₱30,000' }
        ], false);
        createChipGroup('internetAccessGroup', [
            { value: 'Yes', label: 'Yes' },
            { value: 'No', label: 'No' }
        ], false);
        createChipGroup('internetTypeGroup', [
            { value: 'Mobile Data', label: 'Mobile Data' },
            { value: 'Wi-Fi', label: 'Wi-Fi' },
            { value: 'None', label: 'None' }
        ], false);
        createChipGroup('announceModeGroup', [
            { value: 'Text Message', label: 'Text Message' },
            { value: 'FB Messenger', label: 'FB Messenger' },
            { value: 'Barangay Posting', label: 'Barangay Posting' },
            { value: 'Email', label: 'Email' }
        ], true);
        createChipGroup('programsGroup', [
            { value: 'Skills Training', label: 'Skills Training' },
            { value: 'Scholarships', label: 'Scholarships' },
            { value: 'Job Opportunities', label: 'Job Opportunities' },
            { value: 'Youth Leadership Camps', label: 'Youth Leadership Camps' },
            { value: 'Sports & Arts', label: 'Sports & Arts' },
            { value: 'Health & Wellness', label: 'Health & Wellness' },
            { value: 'Mental Health Support', label: 'Mental Health Support' },
            { value: 'Livelihood', label: 'Livelihood' },
            { value: 'Environmental', label: 'Environmental' }
        ], true);
        createChipGroup('participationGroup', [
            { value: 'As a Volunteer', label: 'As a Volunteer' },
            { value: 'As a Leader', label: 'As a Leader' },
            { value: 'As a Planner', label: 'As a Planner' },
            { value: 'As a Participant', label: 'As a Participant' }
        ], true);
    });
    updateWizardUI();
    const surveyForm = document.getElementById('surveyForm');
    const qrContainer = document.getElementById('qrContainer');
    const qrFormNoLabel = document.getElementById('qrFormNoLabel');
    const btnNewRespondent = document.getElementById('btnNewRespondent');
    function collectChipValues(containerId) {
        const container = document.getElementById(containerId);
        if (!container)
            return '';
        const inputs = Array.from(container.querySelectorAll('input'));
        const multiple = inputs.some(i => i.name.endsWith('[]'));
        if (!multiple) {
            const checked = container.querySelector('input:checked');
            return checked ? checked.value : '';
        }
        return inputs.filter(i => i.checked).map(i => i.value).join('; ');
    }
    function renderQR(data) {
        if (!qrContainer || typeof qrcode !== 'function')
            return;
        const qr = qrcode(0, 'Q');
        qr.addData(JSON.stringify(data));
        qr.make();
        qrContainer.innerHTML = qr.createImgTag(7, 0);
    }
    async function getNextFormNumber(barangayCode) {
        if (!supabaseClient)
            throw new Error('Supabase client not initialized');
        const fullYear = new Date().getFullYear();
        const yr = fullYear.toString().slice(-2);
        const brgyCodeStr = String(barangayCode || '01').padStart(2, '0');
        const counterId = `brgy_${brgyCodeStr}_${yr}`;
        const { data: nextSerial, error } = await supabaseClient.rpc('increment_counter', {
            p_counter_id: counterId,
            p_barangay: brgyCodeStr,
            p_year: fullYear,
            p_prefix: 'SK-Mal'
        });
        if (error)
            throw error;
        const serialPadded = String(nextSerial || 1).padStart(5, '0');
        return `SK-Mal-${brgyCodeStr}-${yr}-${serialPadded}`;
    }
    btnSaveForm?.addEventListener('click', async () => {
        if (!surveyForm || !btnSaveForm)
            return;
        if (!surveyForm.reportValidity()) {
            showToast('Please fill out all required fields.');
            return;
        }
        const tribeSelect = document.getElementById('tribe');
        const tribeOtherInput = document.getElementById('tribe_other');
        if (tribeSelect && tribeSelect.value === 'Others' && !tribeOtherInput?.value.trim()) {
            showToast('Please specify your Tribe / Ethnicity.');
            tribeOtherInput?.focus();
            return;
        }
        const sitioSelect = document.getElementById('sitio_purok');
        const sitioOtherInput = document.getElementById('sitio_purok_other');
        if (sitioSelect && sitioSelect.value === 'Other' && !sitioOtherInput?.value.trim()) {
            showToast('Please specify your Sitio / Purok.');
            sitioOtherInput?.focus();
            return;
        }
        const nowDate = new Date();
        const nowIso = nowDate.toISOString();
        const todayStr = formatLocalDate(nowDate);
        const formData = new FormData(surveyForm);
        const brgySelect = document.getElementById('barangay');
        const brgyCode = brgySelect.value || '01';
        const brgyName = brgySelect.options[brgySelect.selectedIndex]?.text || '';
        const firstName = String(formData.get('first_name') || '').trim();
        const middleName = String(formData.get('middle_name') || '').trim();
        const lastName = String(formData.get('last_name') || '').trim();
        const combinedFullName = [firstName, middleName, lastName].filter(Boolean).join(' ');
        const rawTribe = String(formData.get('tribe') || '').trim();
        const tribeVal = rawTribe === 'Others' ? (String(formData.get('tribe_other') || '').trim() || 'Others') : rawTribe;
        const rawSitio = String(formData.get('sitio_purok') || '').trim();
        const sitioVal = rawSitio === 'Other' ? (String(formData.get('sitio_purok_other') || '').trim() || 'Other') : rawSitio;
        const parsedAge = parseInt(String(formData.get('age') || ''), 10);
        const calcAge = Number.isFinite(parsedAge) ? parsedAge : calculateAgeFromDob(String(formData.get('dob') || ''));
        const data = {
            Timestamp: nowIso,
            bc: brgyCode,
            Barangay: brgyName,
            'Full Name': combinedFullName,
            Nickname: formData.get('nickname') || '',
            Sex: formData.get('sex') || '',
            'Date of Birth': formData.get('dob') || '',
            Age: formData.get('age') || '',
            calculatedAge: calcAge,
            ageBracket: getAgeBracketLabel(calcAge),
            'Place of Birth': formData.get('pob') || '',
            'Civil Status': formData.get('civil_status') || '',
            Tribe: tribeVal,
            Citizenship: formData.get('citizenship') || 'Filipino',
            Religion: formData.get('religion') || '',
            'Sitio/Purok': sitioVal,
            'Complete Address': formData.get('address') || '',
            'Contact Number': formData.get('contact_no') || '',
            'Email Address': formData.get('email') || '',
            'Educational Status': formData.get('educ_status') || '',
            'Highest Educational Attainment': formData.get('highest_educ') || '',
            'School/Institution': formData.get('school') || '',
            'Course/Strand': formData.get('course') || '',
            'Employment Status': formData.get('employment_status') || '',
            'Nature of Work': formData.get('nature_of_work') || '',
            'Skills/Talents': formData.get('skills') || '',
            'Languages Spoken': formData.get('languages') || '',
            'Member of Youth Organization': formData.get('youth_org_member') || '',
            Organizations: formData.get('orgs') || '',
            'Leadership Position': formData.get('lead_pos') || '',
            'Volunteer Activities': formData.get('volunteer_activities') || '',
            'Areas of Interest': collectChipValues('interestsGroup'),
            'Youth Sector': collectChipValues('sectorGroup'),
            'Total Household Members': formData.get('hh_members') || '',
            'Household Income': collectChipValues('incomeGroup'),
            'Internet Access': collectChipValues('internetAccessGroup'),
            'Internet Connection Type': collectChipValues('internetTypeGroup'),
            'Preferred Announcement Mode': collectChipValues('announceModeGroup'),
            '5-Year Goals': formData.get('goals') || '',
            'Desired Programs': collectChipValues('programsGroup'),
            'Participation Mode': collectChipValues('participationGroup'),
            'Data Consent': 'Yes',
            'Date Accomplished': todayStr,
            'SK Data Collector': 'Self-Registered',
            'Date Received': todayStr
        };
        btnSaveForm.disabled = true;
        const originalBtnHTML = btnSaveForm.innerHTML;
        btnSaveForm.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
        document.getElementById('uploadSuccessAlert')?.classList.add('hidden');
        document.getElementById('uploadFailedAlert')?.classList.add('hidden');
        if (qrFormNoLabel)
            qrFormNoLabel.textContent = 'Generating Form Number...';
        try {
            if (!supabaseClient)
                throw new Error('Supabase client not initialized');
            const trackingNumber = await getNextFormNumber(brgyCode);
            data['FormNo.'] = trackingNumber;
            if (qrFormNoLabel)
                qrFormNoLabel.textContent = trackingNumber;
            const { error: submitError } = await supabaseClient
                .from('online_submissions')
                .insert({
                barangay: String(data.Barangay || 'Unknown').slice(0, 100),
                full_name: String(data['Full Name'] || 'Unknown').slice(0, 150),
                payload: data
            });
            if (submitError)
                throw submitError;
            document.getElementById('uploadSuccessAlert')?.classList.remove('hidden');
        }
        catch (error) {
            console.error('[Supabase Submit Error]:', error);
            const yr = String(nowDate.getFullYear()).slice(-2);
            const offlineCode = `SK-Mal-${String(brgyCode).padStart(2, '0')}-${yr}-OFF-${Date.now().toString().slice(-5)}`;
            data['FormNo.'] = offlineCode;
            if (qrFormNoLabel)
                qrFormNoLabel.textContent = offlineCode;
            // Persist offline queue so data is not lost when network fails
            const queue = loadOfflineQueue();
            queue.push({
                barangayCode: brgyCode,
                barangay: brgyName || 'Unknown',
                fullName: combinedFullName || 'Unknown',
                payload: data,
                queuedAt: nowIso
            });
            saveOfflineQueue(queue);
            showToast('No connection — saved on this device for auto-sync.');
            document.getElementById('uploadFailedAlert')?.classList.remove('hidden');
        }
        finally {
            renderQR(data);
            btnSaveForm.disabled = false;
            btnSaveForm.innerHTML = originalBtnHTML;
            showStep('qr');
        }
    });
    btnNewRespondent?.addEventListener('click', () => {
        surveyForm?.reset();
        document.querySelectorAll('.chip.active').forEach(c => c.classList.remove('active'));
        if (orgFields)
            orgFields.style.display = 'none';
        const tribeOtherInput = document.getElementById('tribe_other');
        if (tribeOtherInput) {
            tribeOtherInput.classList.add('hidden');
            tribeOtherInput.value = '';
        }
        const sitioSelect = document.getElementById('sitio_purok');
        const sitioOtherInput = document.getElementById('sitio_purok_other');
        if (sitioOtherInput) {
            sitioOtherInput.classList.add('hidden');
            sitioOtherInput.value = '';
        }
        if (sitioSelect) {
            sitioSelect.innerHTML = '<option value="">Select Barangay First</option>';
            sitioSelect.disabled = true;
        }
        const privacyConsent = document.getElementById('privacyConsent');
        if (privacyConsent && btnSaveForm) {
            privacyConsent.checked = false;
            btnSaveForm.disabled = true;
            btnSaveForm.style.opacity = '0.5';
            btnSaveForm.style.cursor = 'not-allowed';
        }
        currentSection = 1;
        updateWizardUI();
        showStep('form');
    });
})();
