/* ==========================================================================
   js/youtube.js — YouTube Data API v3 (GIS OAuth + Resumable Upload + Schedule)
   100% Additive & Offline-Safe (never loads external scripts at boot)
   ========================================================================== */

window.OswaYouTube = (() => {
  const GIS_SRC = 'https://accounts.google.com/gsi/client';
  const YT_SCOPE = 'https://www.googleapis.com/auth/youtube';
  const SESSION_KEY = 'oswa_yt_token_session_v2';

  let gisLoadPromise = null;
  let tokenState = loadSessionToken();

  function loadSessionToken() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return { accessToken: '', expiresAt: 0 };
      const parsed = JSON.parse(raw);
      if (parsed && parsed.accessToken && parsed.expiresAt > Date.now() + 30000) {
        return parsed;
      }
    } catch (_) {}
    return { accessToken: '', expiresAt: 0 };
  }

  function saveSessionToken(accessToken, expiresInSec) {
    const ttl = Math.max(60, Number(expiresInSec) || 3500) * 1000;
    tokenState = {
      accessToken: String(accessToken || ''),
      expiresAt: Date.now() + ttl
    };
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(tokenState));
    } catch (_) {}
  }

  function clearSessionToken() {
    tokenState = { accessToken: '', expiresAt: 0 };
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function isOnline() {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  }

  function getClientId() {
    const st = window.OswaStore && window.OswaStore.getState();
    return String((st && st.settings && st.settings.youtubeClientId) || '').trim();
  }

  function isSignedIn() {
    return Boolean(tokenState.accessToken && tokenState.expiresAt > Date.now() + 30000);
  }

  function getAccessToken() {
    return isSignedIn() ? tokenState.accessToken : '';
  }

  function loadGisScript() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      return Promise.resolve();
    }
    if (!isOnline()) {
      return Promise.reject(new Error('لا يوجد اتصال بالإنترنت حالياً لتحميل خدمة تسجيل دخول جوجل.'));
    }
    if (gisLoadPromise) return gisLoadPromise;

    gisLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => {
          gisLoadPromise = null;
          reject(new Error('تعذّر تحميل مكتبة Google Identity Services.'));
        }, { once: true });
        return;
      }

      const script = document.createElement('script');
      script.src = GIS_SRC;
      script.async = true;
      script.defer = true;
      const timer = setTimeout(() => {
        gisLoadPromise = null;
        reject(new Error('انتهت مهلة الاتصال بخدمة جوجل، تحقق من اتصالك بالإنترنت.'));
      }, 12000);

      script.onload = () => {
        clearTimeout(timer);
        if (window.google && window.google.accounts && window.google.accounts.oauth2) {
          resolve();
        } else {
          gisLoadPromise = null;
          reject(new Error('مكتبة جوجل لم تُحمّل بشكل سليم.'));
        }
      };
      script.onerror = () => {
        clearTimeout(timer);
        gisLoadPromise = null;
        reject(new Error('تعذّر تحميل مكتبة تسجيل الدخول من جوجل (قد يكون الاتصال مقطوعاً).'));
      };
      document.head.appendChild(script);
    });

    return gisLoadPromise;
  }

  async function signIn(explicitClientId, promptMode = 'consent') {
    const clientId = String(explicitClientId || getClientId()).trim();
    if (!clientId) {
      throw new Error('يرجى إدخال Google OAuth Client ID في الإعدادات أولاً.');
    }
    if (!isOnline()) {
      throw new Error('لا يوجد اتصال بالإنترنت حالياً. يتطلب تسجيل الدخول إلى يوتيوب اتصالاً بالشبكة.');
    }

    await loadGisScript();

    return new Promise((resolve, reject) => {
      try {
        const tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: YT_SCOPE,
          callback: (resp) => {
            if (!resp || resp.error) {
              const reason = resp && (resp.error_description || resp.error);
              reject(new Error(reason ? `تعذّر تسجيل الدخول: ${reason}` : 'تم إلغاء تسجيل الدخول بحساب يوتيوب.'));
              return;
            }
            saveSessionToken(resp.access_token, resp.expires_in);
            resolve(resp.access_token);
          },
          error_callback: (err) => {
            const msg = (err && err.type === 'popup_closed')
              ? 'تم إغلاق نافذة تسجيل الدخول قبل الاكتمال.'
              : 'تعذّر فتح نافذة تسجيل الدخول من جوجل.';
            reject(new Error(msg));
          }
        });
        tokenClient.requestAccessToken({ prompt: promptMode });
      } catch (err) {
        reject(new Error(err && err.message ? err.message : 'فشل تهيئة تسجيل الدخول بحساب جوجل.'));
      }
    });
  }

  function signOut() {
    const tok = getAccessToken();
    clearSessionToken();
    try {
      if (tok && window.google && window.google.accounts && window.google.accounts.oauth2) {
        window.google.accounts.oauth2.revoke(tok, () => {});
      }
    } catch (_) {}
  }

  function toIso8601(localDatetimeStr) {
    if (!localDatetimeStr) return '';
    const d = new Date(localDatetimeStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString();
  }

  function defaultFutureDatetimeLocal() {
    const d = new Date(Date.now() + 86400000);
    d.setHours(20, 0, 0, 0);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day}T${hh}:${mm}`;
  }

  function extractErrorMessage(text, fallback) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.error && parsed.error.message) {
        return parsed.error.message;
      }
    } catch (_) {}
    return fallback;
  }

  function uploadVideoBinary(uploadUrl, videoBlob, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl, true);
      xhr.setRequestHeader('Content-Type', videoBlob.type || 'video/mp4');

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && typeof onProgress === 'function') {
          const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
          onProgress(pct, event.loaded, event.total);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText || '{}');
            resolve(data);
          } catch (_) {
            resolve({});
          }
        } else {
          reject(new Error(extractErrorMessage(xhr.responseText, `فشل رفع الفيديو (HTTP ${xhr.status})`)));
        }
      };

      xhr.onerror = () => reject(new Error('انقطع الاتصال أثناء رفع الفيديو إلى يوتيوب.'));
      xhr.onabort = () => reject(new Error('تم إلغاء عملية الرفع.'));
      xhr.send(videoBlob);
    });
  }

  async function uploadThumbnail(videoId, thumbBlob, token) {
    const url = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': thumbBlob.type || 'image/jpeg'
      },
      body: thumbBlob
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(extractErrorMessage(errText, `HTTP ${res.status}`));
    }
    return true;
  }

  async function uploadAndSchedule({
    videoBlob,
    thumbBlob = null,
    title,
    description = '',
    publishAtLocal = '',
    mode = 'schedule', // 'schedule' | 'unlisted' | 'private'
    onProgress,
    onStage
  }) {
    if (!isOnline()) {
      throw new Error('لا يوجد اتصال بالإنترنت حالياً. يرجى الاتصال ثم المحاولة مجدداً.');
    }
    const clientId = getClientId();
    if (!clientId) {
      throw new Error('لم يتم إعداد Google OAuth Client ID في الإعدادات بعد.');
    }
    if (!videoBlob) {
      throw new Error('يرجى اختيار ملف الفيديو النهائي أولاً.');
    }
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      throw new Error('يرجى إدخال عنوان الفيديو قبل الرفع.');
    }

    const isScheduled = mode === 'schedule';
    let publishAtIso = '';
    if (isScheduled) {
      publishAtIso = toIso8601(publishAtLocal);
      if (!publishAtIso) {
        throw new Error('يرجى تحديد تاريخ ووقت صالحين لجدولة النشر.');
      }
    }

    let token = getAccessToken();
    if (!token) {
      if (typeof onStage === 'function') onStage('جاري تسجيل الدخول بحساب يوتيوب...');
      token = await signIn(clientId, '');
    }

    // 1. Initiate Resumable Upload Session
    if (typeof onStage === 'function') onStage('جاري تهيئة جلسة الرفع على يوتيوب...');
    if (typeof onProgress === 'function') onProgress(3, 0, videoBlob.size);

    const statusPayload = isScheduled
      ? {
          privacyStatus: 'private',
          publishAt: publishAtIso,
          selfDeclaredMadeForKids: false
        }
      : {
          privacyStatus: mode === 'unlisted' ? 'unlisted' : 'private',
          selfDeclaredMadeForKids: false
        };

    const metadata = {
      snippet: {
        title: cleanTitle.slice(0, 100),
        description: String(description || '').slice(0, 5000),
        defaultLanguage: 'ar'
      },
      status: statusPayload
    };

    const initRes = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(videoBlob.size),
          'X-Upload-Content-Type': videoBlob.type || 'video/mp4'
        },
        body: JSON.stringify(metadata)
      }
    );

    if (initRes.status === 401) {
      clearSessionToken();
      throw new Error('انتهت صلاحية جلسة يوتيوب — يرجى تسجيل الدخول مرة أخرى والمحاولة.');
    }
    if (!initRes.ok) {
      const errText = await initRes.text().catch(() => '');
      throw new Error(extractErrorMessage(errText, `فشل بدء جلسة الرفع على يوتيوب (HTTP ${initRes.status})`));
    }

    const uploadUrl = initRes.headers.get('Location');
    if (!uploadUrl) {
      throw new Error('لم يُرجع يوتيوب رابط جلسة الرفع (Location).');
    }

    // 2. Upload Video Binary with Progress
    if (typeof onStage === 'function') onStage('جاري رفع الفيديو إلى يوتيوب...');
    const uploadResult = await uploadVideoBinary(uploadUrl, videoBlob, onProgress);
    const videoId = uploadResult && uploadResult.id ? String(uploadResult.id) : '';

    // 3. Upload Custom Thumbnail if provided
    let thumbnailUploaded = false;
    let thumbnailWarning = '';
    if (thumbBlob && videoId) {
      if (typeof onStage === 'function') onStage('تم رفع الفيديو — جاري رفع الصورة المصغرة...');
      if (typeof onProgress === 'function') onProgress(95, videoBlob.size, videoBlob.size);
      try {
        await uploadThumbnail(videoId, thumbBlob, token);
        thumbnailUploaded = true;
      } catch (err) {
        thumbnailWarning = `تم رفع الفيديو بنجاح، لكن تعذّر رفع الصورة المصغرة (${err.message}).`;
      }
    }

    if (typeof onProgress === 'function') onProgress(100, videoBlob.size, videoBlob.size);
    if (typeof onStage === 'function') {
      onStage(isScheduled ? 'اكتمل الرفع والجدولة على يوتيوب بنجاح!' : 'تم رفع الفيديو إلى يوتيوب بنجاح!');
    }

    return {
      videoId,
      publishAtIso,
      privacyStatus: statusPayload.privacyStatus,
      thumbnailUploaded,
      thumbnailWarning
    };
  }

  async function updateScheduledVideo({
    videoId,
    title,
    description = '',
    publishAtLocal = '',
    thumbBlob = null,
    onStage
  }) {
    if (!isOnline()) {
      throw new Error('لا يوجد اتصال بالإنترنت حالياً. يرجى الاتصال ثم المحاولة مجدداً.');
    }
    const clientId = getClientId();
    if (!clientId) {
      throw new Error('لم يتم إعداد Google OAuth Client ID في الإعدادات بعد.');
    }
    const cleanId = String(videoId || '').trim();
    if (!cleanId) {
      throw new Error('معرّف الفيديو (videoId) غير متوفر.');
    }
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      throw new Error('يرجى إدخال عنوان الفيديو قبل الحفظ.');
    }
    const publishAtIso = publishAtLocal ? toIso8601(publishAtLocal) : '';
    if (publishAtLocal && !publishAtIso) {
      throw new Error('تاريخ ووقت الجدولة غير صالحين.');
    }

    let token = getAccessToken();
    if (!token) {
      if (typeof onStage === 'function') onStage('جاري تسجيل الدخول بحساب يوتيوب...');
      token = await signIn(clientId, '');
    }

    // 1. GET current video metadata to preserve categoryId & required fields
    if (typeof onStage === 'function') onStage('جاري جلب بيانات الفيديو الحالية من يوتيوب...');
    const getUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=${encodeURIComponent(cleanId)}`;
    const getRes = await fetch(getUrl, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (getRes.status === 401 || getRes.status === 403) {
      clearSessionToken();
      throw new Error('يلزم تجديد تسجيل الدخول بحساب يوتيوب بصلاحية التعديل ثم المحاولة مجدداً.');
    }
    if (!getRes.ok) {
      const errText = await getRes.text().catch(() => '');
      throw new Error(extractErrorMessage(errText, `تعذّر جلب بيانات الفيديو من يوتيوب (HTTP ${getRes.status})`));
    }

    const getData = await getRes.json().catch(() => ({}));
    const existingItem = Array.isArray(getData.items) && getData.items[0] ? getData.items[0] : null;
    if (!existingItem) {
      throw new Error('لم يتم العثور على هذا الفيديو في قناتك على يوتيوب.');
    }

    const existingSnippet = existingItem.snippet || {};
    const existingStatus = existingItem.status || {};

    // Build clean writable snippet preserving categoryId & optional fields
    const updatedSnippet = {
      title: cleanTitle.slice(0, 100),
      description: String(description || '').slice(0, 5000),
      categoryId: existingSnippet.categoryId || '22'
    };
    if (Array.isArray(existingSnippet.tags)) updatedSnippet.tags = existingSnippet.tags;
    if (existingSnippet.defaultLanguage) updatedSnippet.defaultLanguage = existingSnippet.defaultLanguage;
    if (existingSnippet.defaultAudioLanguage) updatedSnippet.defaultAudioLanguage = existingSnippet.defaultAudioLanguage;

    // Build clean writable status keeping privacyStatus: "private" while scheduled
    const updatedStatus = {
      privacyStatus: publishAtIso ? 'private' : (existingStatus.privacyStatus || 'private')
    };
    if (publishAtIso) {
      updatedStatus.publishAt = publishAtIso;
    } else if (existingStatus.publishAt) {
      updatedStatus.publishAt = existingStatus.publishAt;
    }
    if (typeof existingStatus.selfDeclaredMadeForKids === 'boolean') {
      updatedStatus.selfDeclaredMadeForKids = existingStatus.selfDeclaredMadeForKids;
    }
    if (typeof existingStatus.embeddable === 'boolean') {
      updatedStatus.embeddable = existingStatus.embeddable;
    }
    if (existingStatus.license) {
      updatedStatus.license = existingStatus.license;
    }
    if (typeof existingStatus.publicStatsViewable === 'boolean') {
      updatedStatus.publicStatsViewable = existingStatus.publicStatsViewable;
    }

    // 2. PUT updated snippet & status to YouTube Data API v3
    if (typeof onStage === 'function') onStage('جاري حفظ التعديلات على يوتيوب...');
    const putRes = await fetch(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,status',
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8'
        },
        body: JSON.stringify({
          id: cleanId,
          snippet: updatedSnippet,
          status: updatedStatus
        })
      }
    );

    if (putRes.status === 401 || putRes.status === 403) {
      clearSessionToken();
      throw new Error('انتهت صلاحية الجلسة أو الصلاحيات — يرجى تجديد الدخول بحساب يوتيوب ثم المحاولة.');
    }
    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => '');
      throw new Error(extractErrorMessage(errText, `فشل تحديث بيانات الفيديو على يوتيوب (HTTP ${putRes.status})`));
    }

    // 3. Optional new Thumbnail upload
    let thumbnailUploaded = false;
    let thumbnailWarning = '';
    if (thumbBlob) {
      if (typeof onStage === 'function') onStage('جاري رفع الصورة المصغرة الجديدة...');
      try {
        await uploadThumbnail(cleanId, thumbBlob, token);
        thumbnailUploaded = true;
      } catch (err) {
        thumbnailWarning = `تم حفظ تعديلات الفيديو، لكن تعذّر تحديث الصورة المصغرة (${err.message}).`;
      }
    }

    if (typeof onStage === 'function') onStage('تم حفظ التعديلات على يوتيوب بنجاح!');

    return {
      videoId: cleanId,
      title: updatedSnippet.title,
      description: updatedSnippet.description,
      publishAtIso: updatedStatus.publishAt || '',
      thumbnailUploaded,
      thumbnailWarning
    };
  }

  return {
    YT_SCOPE,
    isOnline,
    getClientId,
    isSignedIn,
    getAccessToken,
    signIn,
    signOut,
    toIso8601,
    defaultFutureDatetimeLocal,
    uploadAndSchedule,
    updateScheduledVideo
  };
})();
