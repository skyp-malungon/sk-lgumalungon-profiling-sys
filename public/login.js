"use strict";
// ===============================================================
// SK YOUTH MANAGEMENT SYSTEM - AUTHENTICATION PORTAL CONTROLLER
// Municipality of Malungon, Province of Sarangani
// ===============================================================
let isAuthFlowActive = false;
async function handleAuthenticatedSession(user) {
    if (!user || !supabaseClient)
        return;
    try {
        const { data: userRow, error } = await supabaseClient
            .from('users')
            .select('*')
            .eq('uid', user.id)
            .maybeSingle();
        if (error)
            throw error;
        if (userRow) {
            const activeUser = mapUserFromDb(userRow);
            if (activeUser && activeUser.status === 'Approved' && activeUser.isApproved === true) {
                window.location.replace('index.html');
                return;
            }
            checkApprovalStatusAndNotify(activeUser, activeUser?.username || user.email);
            await supabaseClient.auth.signOut();
            return;
        }
        // First-time Google OAuth user returning from redirect
        const provider = user.app_metadata?.provider;
        if (provider === 'google') {
            await completeGoogleUserRegistration(user);
        }
        else {
            await supabaseClient.auth.signOut();
        }
    }
    catch (err) {
        console.warn('[Auth Check]', err);
        await supabaseClient.auth.signOut().catch(() => { });
        uiAlert({
            type: 'error',
            title: 'Authentication Error',
            text: err?.message || 'Unable to verify your account profile. Please try again.'
        });
    }
}
if (supabaseClient?.auth) {
    supabaseClient.auth.getSession().then(({ data: { session } }) => {
        if (!isAuthFlowActive && session?.user) {
            isAuthFlowActive = true;
            handleAuthenticatedSession(session.user).finally(() => {
                isAuthFlowActive = false;
            });
        }
    });
    supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' && !isAuthFlowActive && session?.user) {
            isAuthFlowActive = true;
            handleAuthenticatedSession(session.user).finally(() => {
                isAuthFlowActive = false;
            });
        }
    });
}
function toggleVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    const icon = btn.querySelector('i');
    if (!input || !icon)
        return;
    if (input.type === 'password') {
        input.type = 'text';
        icon.classList.replace('bi-eye', 'bi-eye-slash');
        btn.setAttribute('aria-label', 'Hide password');
    }
    else {
        input.type = 'password';
        icon.classList.replace('bi-eye-slash', 'bi-eye');
        btn.setAttribute('aria-label', 'Show password');
    }
}
function showAuthMode(mode) {
    const login = document.getElementById('loginSection');
    const reg = document.getElementById('registerSection');
    const switchLoginBtn = document.getElementById('switchLoginBtn');
    const switchRegBtn = document.getElementById('switchRegBtn');
    if (!login || !reg || !switchLoginBtn || !switchRegBtn)
        return;
    if (mode === 'login') {
        login.style.display = 'block';
        reg.style.display = 'none';
        switchLoginBtn.classList.add('active');
        switchLoginBtn.setAttribute('aria-selected', 'true');
        switchRegBtn.classList.remove('active');
        switchRegBtn.setAttribute('aria-selected', 'false');
        document.getElementById('loginUser')?.focus();
    }
    else {
        login.style.display = 'none';
        reg.style.display = 'block';
        switchRegBtn.classList.add('active');
        switchRegBtn.setAttribute('aria-selected', 'true');
        switchLoginBtn.classList.remove('active');
        switchLoginBtn.setAttribute('aria-selected', 'false');
        document.getElementById('regBarangay')?.focus();
    }
}
function checkApprovalStatusAndNotify(userData, displayIdentity) {
    const status = userData?.status;
    if (status === 'Approved' && userData?.isApproved === true) {
        return true;
    }
    if (status === 'Pending') {
        uiAlert({
            type: 'info',
            title: 'Account Pending Approval',
            html: `<p class="mb-2">Your account (<strong>${escapeHtml(displayIdentity)}</strong>) for <strong>${escapeHtml(userData?.barangay ? 'Barangay ' + userData.barangay : 'SK Council')}</strong> has been registered and is currently awaiting approval by the Municipal Admin.</p><p class="text-muted small mb-0">Please coordinate with the SK Federation Office to verify and activate your account.</p>`,
            confirmText: 'Understood'
        });
        return false;
    }
    if (status === 'Rejected') {
        uiAlert({
            type: 'error',
            title: 'Registration Declined',
            text: 'This account registration request was declined by the administrator. Please contact the SK Federation Office for details.',
            confirmText: 'Close'
        });
        return false;
    }
    uiAlert({
        type: 'warning',
        title: status === 'Deactivated' ? 'Account Deactivated' : 'Access Not Authorized',
        text: status === 'Deactivated'
            ? 'This account has been deactivated. Please contact the Municipal Administrator.'
            : 'Your account is not approved for dashboard access. Please contact the Municipal Administrator.',
        confirmText: 'Okay'
    });
    return false;
}
async function handleGoogleSignIn() {
    if (!supabaseClient)
        return;
    const loginGoogleBtn = document.getElementById('googleLoginBtn');
    const regGoogleBtn = document.getElementById('googleRegBtn');
    if (loginGoogleBtn)
        loginGoogleBtn.disabled = true;
    if (regGoogleBtn)
        regGoogleBtn.disabled = true;
    try {
        const { error } = await supabaseClient.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: window.location.origin + window.location.pathname,
                queryParams: { prompt: 'select_account' }
            }
        });
        if (error)
            throw error;
    }
    catch (err) {
        console.error('[Google Auth Error]', err);
        if (loginGoogleBtn)
            loginGoogleBtn.disabled = false;
        if (regGoogleBtn)
            regGoogleBtn.disabled = false;
        uiAlert({
            type: 'error',
            title: 'Google Sign-In Failed',
            text: err?.message || 'An error occurred during Google Sign-In. Please try again.',
            confirmText: 'Close'
        });
    }
}
async function completeGoogleUserRegistration(user) {
    if (!supabaseClient)
        return;
    const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email;
    const photoURL = user.user_metadata?.avatar_url || user.user_metadata?.picture || '';
    const barangayOptions = BARANGAYS.map(b => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('');
    const promptResult = await Swal.fire(getSwalBaseConfig({
        title: 'Complete Your SK Registration',
        html: `
      <div class="sk-swal-badge is-question" aria-hidden="true"><i class="bi bi-google"></i></div>
      <div class="text-start">
        <p class="small text-muted mb-3">
          Welcome, <strong>${escapeHtml(displayName)}</strong> (${escapeHtml(user.email)})! To link your Google account to your SK Council, please specify your assigned Barangay jurisdiction.
        </p>
        <div class="mb-3">
          <label class="form-label fw-bold small">Barangay Jurisdiction <span class="text-danger">*</span></label>
          <select id="swalRegBarangay" class="form-select form-select-sm form-control-modern">
            <option value="" disabled selected>-- Select your Barangay --</option>
            ${barangayOptions}
          </select>
        </div>
        <div class="mb-2">
          <label class="form-label fw-bold small">Contact Number</label>
          <input type="tel" id="swalRegContact" class="form-control form-control-sm form-control-modern" placeholder="e.g. 0912 345 6789">
        </div>
        <div class="alert alert-info py-2 px-3 small mb-0 mt-3">
          <i class="bi bi-shield-lock me-1"></i>
          Notice: All new accounts require verification and approval by the Municipal Admin before access is enabled.
        </div>
      </div>
    `,
        showCancelButton: true,
        confirmButtonText: 'Submit for Admin Approval',
        cancelButtonText: 'Cancel',
        focusConfirm: false,
        allowOutsideClick: false,
        preConfirm: () => {
            const brgy = document.getElementById('swalRegBarangay')?.value || '';
            const contact = document.getElementById('swalRegContact')?.value.trim() || '';
            if (!brgy) {
                Swal.showValidationMessage('Please select your assigned Barangay jurisdiction.');
                return false;
            }
            return { barangay: brgy, contactNumber: contact };
        }
    }));
    if (!promptResult.isConfirmed) {
        await supabaseClient.auth.signOut();
        return;
    }
    const { barangay, contactNumber } = promptResult.value;
    const rawBase = (String(user.email || '').split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'user';
    const baseUsername = rawBase.slice(0, 85);
    const buildPayload = (uname) => ({
        uid: user.id,
        username: uname,
        email: String(user.email || '').toLowerCase(),
        full_name: displayName || uname,
        display_name: displayName || uname,
        photo_url: photoURL,
        barangay,
        contact_number: contactNumber || '',
        role: 'Barangay User',
        status: 'Pending',
        is_approved: false,
        auth_provider: 'google'
    });
    let { error: insertError } = await supabaseClient.from('users').insert(buildPayload(baseUsername));
    // Resolve username collision (e.g. juan@gmail.com vs juan@yahoo.com) using a deterministic UID suffix
    if (insertError && insertError.code === '23505') {
        const disambiguated = `${baseUsername}_${String(user.id).replace(/-/g, '').slice(0, 6)}`;
        const retryRes = await supabaseClient.from('users').insert(buildPayload(disambiguated));
        insertError = retryRes.error;
    }
    await supabaseClient.auth.signOut();
    if (insertError) {
        throw insertError;
    }
    uiAlert({
        type: 'success',
        title: 'Registration Submitted!',
        html: `Your Google account (<strong>${escapeHtml(user.email)}</strong>) for <strong>Barangay ${escapeHtml(barangay)}</strong> has been registered.<br><br><span class="badge bg-warning text-dark py-2 px-3 fs-6">Status: Pending Admin Approval</span><br><br>The Municipal Admin / SK Federation will review your credentials and approve your account. Once approved, you can sign in with Google directly.`,
        confirmText: 'Understood'
    });
}
async function handleLogin(e) {
    e.preventDefault();
    if (!supabaseClient)
        return;
    const btn = document.getElementById('loginBtn');
    if (!btn)
        return;
    const originalHtml = btn.innerHTML;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Authenticating...';
    btn.disabled = true;
    const inputUser = document.getElementById('loginUser').value.trim();
    const inputPass = document.getElementById('loginPass').value;
    isAuthFlowActive = true;
    try {
        const loginEmail = inputUser.includes('@')
            ? inputUser.toLowerCase()
            : `${inputUser.toLowerCase()}@sk-malungon.gov.ph`;
        const { data: authData, error: authErr } = await supabaseClient.auth.signInWithPassword({
            email: loginEmail,
            password: inputPass
        });
        if (authErr)
            throw authErr;
        const authUser = authData.user;
        const { data: userRow, error: userErr } = await supabaseClient
            .from('users')
            .select('*')
            .eq('uid', authUser.id)
            .maybeSingle();
        if (userErr)
            throw userErr;
        if (!userRow) {
            await supabaseClient.auth.signOut();
            uiAlert({
                type: 'error',
                title: 'Account Record Not Found',
                text: 'Your user profile could not be found in the database. Please contact the administrator.',
                confirmText: 'Close'
            });
            return;
        }
        const activeUser = mapUserFromDb(userRow);
        if (!checkApprovalStatusAndNotify(activeUser, activeUser?.username || loginEmail)) {
            await supabaseClient.auth.signOut();
            return;
        }
        window.location.href = 'index.html';
    }
    catch (err) {
        console.error('[Login Error]', err);
        await supabaseClient.auth.signOut().catch(() => { });
        const msg = String(err?.message || '').toLowerCase();
        const isCredErr = msg.includes('invalid login credentials') || msg.includes('invalid email');
        uiAlert({
            type: 'error',
            title: 'Sign-In Failed',
            text: isCredErr
                ? 'Incorrect username/email or password. Please verify and try again.'
                : (err?.status === 429
                    ? 'Too many failed sign-in attempts. Please wait a few minutes and try again.'
                    : 'Failed to authenticate: ' + (err?.message || 'Unknown error')),
            confirmText: 'Try Again'
        });
    }
    finally {
        isAuthFlowActive = false;
        btn.innerHTML = originalHtml;
        btn.disabled = false;
    }
}
async function handleRegister(e) {
    e.preventDefault();
    if (!supabaseClient)
        return;
    const btn = document.getElementById('regBtn');
    if (!btn)
        return;
    const originalHtml = btn.innerHTML;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Submitting...';
    btn.disabled = true;
    const username = document.getElementById('regUser').value.trim().toLowerCase();
    const password = document.getElementById('regPass').value;
    const barangay = document.getElementById('regBarangay').value;
    const fullName = document.getElementById('regFullName').value.trim();
    const contactNumber = document.getElementById('regContact').value.trim();
    isAuthFlowActive = true;
    try {
        if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
            uiAlert({
                type: 'warning',
                title: 'Invalid Username',
                text: 'Username must be 3 to 30 characters using only letters, numbers, dots, underscores, or hyphens.'
            });
            return;
        }
        if (!password || password.length < 8) {
            uiAlert({
                type: 'warning',
                title: 'Weak Password',
                text: 'Password must be at least 8 characters long.'
            });
            return;
        }
        if (!barangay || barangay === 'All' || barangay === 'System Admin') {
            uiAlert({
                type: 'warning',
                title: 'Invalid Barangay',
                text: 'Please select your assigned Barangay.'
            });
            return;
        }
        const syntheticEmail = `${username}@sk-malungon.gov.ph`;
        const { data: signUpData, error: signUpErr } = await supabaseClient.auth.signUp({
            email: syntheticEmail,
            password,
            options: {
                data: {
                    full_name: fullName,
                    barangay,
                    username
                }
            }
        });
        if (signUpErr)
            throw signUpErr;
        const userUid = signUpData.user?.id;
        if (!userUid || !signUpData.session) {
            throw new Error('Account requires an active session on sign up. Ensure email confirmation is disabled in Supabase Auth.');
        }
        const { error: insertErr } = await supabaseClient.from('users').insert({
            uid: userUid,
            username,
            email: syntheticEmail,
            full_name: fullName,
            display_name: fullName,
            photo_url: '',
            contact_number: contactNumber,
            role: 'Barangay User',
            barangay,
            status: 'Pending',
            is_approved: false,
            auth_provider: 'password'
        });
        if (insertErr)
            throw insertErr;
        await supabaseClient.auth.signOut();
        uiAlert({
            type: 'success',
            title: 'Registration Submitted!',
            html: `Your account registration for <strong>Barangay ${escapeHtml(barangay)}</strong> has been recorded.<br><br><span class="badge bg-warning text-dark py-2 px-3 fs-6">Status: Pending Admin Approval</span><br><br>The Municipal Admin / SK Federation will review your credentials and approve your account before you can log in.`,
            confirmText: 'Proceed to Sign In'
        }).then(() => {
            showAuthMode('login');
            const loginUserEl = document.getElementById('loginUser');
            const loginPassEl = document.getElementById('loginPass');
            if (loginUserEl)
                loginUserEl.value = username;
            if (loginPassEl)
                loginPassEl.value = '';
        });
    }
    catch (err) {
        console.error('[Registration Error]', err);
        await supabaseClient.auth.signOut().catch(() => { });
        const msg = String(err?.message || '').toLowerCase();
        if (msg.includes('already registered') || msg.includes('already exists') || err?.code === '23505') {
            uiAlert({
                type: 'warning',
                title: 'Username Taken',
                text: 'This username is already registered. Please choose another username.'
            });
        }
        else {
            uiAlert({
                type: 'error',
                title: 'Registration Error',
                text: 'Failed to submit account registration: ' + (err?.message || 'Unknown error')
            });
        }
    }
    finally {
        isAuthFlowActive = false;
        btn.innerHTML = originalHtml;
        btn.disabled = false;
    }
}
