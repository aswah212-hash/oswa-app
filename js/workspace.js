/* ==========================================================================
   js/workspace.js — Project Workspace (4 Tabs: Script, Media, Sync, Publish)
   ========================================================================== */

window.OswaWorkspace = (() => {
  const U = () => window.OswaUtils;
  const S = () => window.OswaStore;
  const DB = () => window.OswaDB;

  let currentProjectId = null;
  let currentTab = 'script'; // 'script' | 'media' | 'sync' | 'publish'
  let mediaRecords = [];
  let objectUrls = new Map(); // mediaId -> blob URL

  // Sync / Live Preview state
  let syncAudioEl = null;
  let syncRatio = 'reel';
  let syncShowSubtitles = true;
  let syncTargetSceneIdx = 0;
  let syncCurrentSceneId = null;
  let syncLastRenderedMediaId = null;
  let simTimer = null;
  let simTime = 0;
  let simPlaying = false;

  // Teleprompter state
  let tpRaf = null;
  let tpRunning = false;
  let tpLastTs = 0;
  let tpScrollFloat = 0;

  function revokeAllObjectUrls() {
    for (const url of objectUrls.values()) {
      try { URL.revokeObjectURL(url); } catch (_) {}
    }
    objectUrls.clear();
  }

  function getMediaUrl(record) {
    if (!record || !record.blob) return '';
    if (objectUrls.has(record.id)) return objectUrls.get(record.id);
    const url = URL.createObjectURL(record.blob);
    objectUrls.set(record.id, url);
    return url;
  }

  function stopSyncPlayback() {
    if (syncAudioEl) {
      try { syncAudioEl.pause(); } catch (_) {}
      syncAudioEl = null;
    }
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
    }
    simPlaying = false;
    syncCurrentSceneId = null;
    syncLastRenderedMediaId = null;
  }

  function closeTeleprompter() {
    tpRunning = false;
    if (tpRaf) {
      cancelAnimationFrame(tpRaf);
      tpRaf = null;
    }
    const root = document.getElementById('teleprompter-root');
    if (root) root.innerHTML = '';
  }

  function cleanup() {
    stopSyncPlayback();
    closeTeleprompter();
    revokeAllObjectUrls();
    const lb = document.getElementById('lightbox-root');
    if (lb) lb.innerHTML = '';
  }

  async function open(projectId, tab = 'script') {
    cleanup();
    currentProjectId = projectId;
    currentTab = tab;
    const project = S().getProject(projectId);
    if (!project) {
      window.OswaApp.navigate('projects');
      return;
    }
    syncRatio = project.type === 'long' ? 'long' : 'reel';
    syncTargetSceneIdx = 0;
    simTime = 0;
    await reloadMedia();
    render();
  }

  async function reloadMedia() {
    if (!currentProjectId) return;
    revokeAllObjectUrls();
    mediaRecords = await DB().getProjectMedia(currentProjectId);
  }

  function getProject() {
    return S().getProject(currentProjectId);
  }

  function getVisuals() {
    return mediaRecords.filter(m => m.category === 'visual');
  }

  function getVoiceovers() {
    return mediaRecords.filter(m => m.category === 'voiceover');
  }

  function getSfx() {
    return mediaRecords.filter(m => m.category === 'sfx');
  }

  function getYtVideo() {
    return mediaRecords.find(m => m.category === 'yt_video') || null;
  }

  function getYtThumb() {
    return mediaRecords.find(m => m.category === 'yt_thumb') || null;
  }

  function advanceStageAndTab(stageId, nextTab, toastMsg) {
    const fresh = getProject();
    if (!fresh) return;
    S().updateProject(fresh.id, { stage: stageId });
    if (nextTab) currentTab = nextTab;
    U().toast(toastMsg, 'success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    render();
  }

  function getActiveVoiceover(project) {
    const vos = getVoiceovers();
    if (vos.length === 0) return null;
    if (project.activeVoiceoverId) {
      const found = vos.find(v => v.id === project.activeVoiceoverId);
      if (found) return found;
    }
    return vos[0];
  }

  function render() {
    stopSyncPlayback();
    const main = document.getElementById('app-main');
    const project = getProject();
    if (!main || !project) return;

    main.classList.add('workspace-open');
    const state = S().getState();
    const stagesHtml = S().STAGES.map(st =>
      `<option value="${st.id}" ${project.stage === st.id ? 'selected' : ''}>${U().escapeHtml(st.label)}</option>`
    ).join('');

    const seriesOptions = [
      `<option value="">بدون سلسلة</option>`,
      ...state.series.map(sr =>
        `<option value="${sr.id}" ${project.seriesId === sr.id ? 'selected' : ''}>${U().escapeHtml(sr.title)}</option>`
      )
    ].join('');

    const visualsCount = getVisuals().length;
    const audioCount = getVoiceovers().length + getSfx().length;
    const totalMedia = visualsCount + audioCount;

    main.innerHTML = `
      <div class="workspace-header">
        <div class="row-between" style="margin-bottom:8px;">
          <button type="button" class="btn btn-secondary btn-sm" id="ws-btn-back">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
            المشاريع
          </button>
          <div class="row">
            <span class="badge ${project.type === 'long' ? 'badge-long' : 'badge-reel'}">${project.type === 'long' ? 'حلقة طويلة' : 'ريلز / شورتس'}</span>
            <button type="button" class="icon-btn danger" id="ws-btn-delete" title="حذف المشروع" style="width:34px;height:34px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>
            </button>
          </div>
        </div>

        <input type="text" class="workspace-title-input" id="ws-title-input" value="${U().escapeHtml(project.title)}" placeholder="عنوان المشروع...">

        <div class="row-wrap" style="margin-top:8px;">
          <select class="select input-sm" id="ws-stage-select" style="flex:1;min-width:115px;" aria-label="مرحلة المشروع">
            ${stagesHtml}
          </select>
          <select class="select input-sm" id="ws-type-select" style="flex:1;min-width:115px;" aria-label="نوع الفيديو">
            <option value="reel" ${project.type === 'reel' ? 'selected' : ''}>ريلز / شورتس</option>
            <option value="long" ${project.type === 'long' ? 'selected' : ''}>فيديو طويل / حلقة</option>
          </select>
        </div>

        <div class="row-wrap" style="margin-top:7px;">
          <select class="select input-sm" id="ws-series-select" style="flex:2;min-width:140px;" aria-label="السلسلة">
            ${seriesOptions}
          </select>
          <input type="number" min="1" class="input input-sm" id="ws-episode-num" value="${project.episodeNumber !== '' ? project.episodeNumber : ''}" placeholder="رقم الحلقة" style="flex:1;min-width:90px;">
        </div>
      </div>

      <!-- 4 Workspace Internal Tabs -->
      <div class="segmented-tabs cols-4" role="tablist">
        <button type="button" class="seg-tab ${currentTab === 'script' ? 'active' : ''}" data-ws-tab="script" id="ws-tab-script">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
          <span>السكريبت</span>
        </button>
        <button type="button" class="seg-tab ${currentTab === 'media' ? 'active' : ''}" data-ws-tab="media" id="ws-tab-media">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
          <span>الوسائط${totalMedia ? ` (${totalMedia})` : ''}</span>
        </button>
        <button type="button" class="seg-tab ${currentTab === 'sync' ? 'active' : ''}" data-ws-tab="sync" id="ws-tab-sync">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          <span>التزامن</span>
        </button>
        <button type="button" class="seg-tab ${currentTab === 'publish' ? 'active' : ''}" data-ws-tab="publish" id="ws-tab-publish">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
          <span>النشر</span>
        </button>
      </div>

      <div id="ws-tab-content"></div>
    `;

    bindHeaderEvents(project);
    renderActiveTab(project);
  }

  function bindHeaderEvents(project) {
    document.getElementById('ws-btn-back').addEventListener('click', () => {
      cleanup();
      window.OswaApp.navigate('projects');
    });

    document.getElementById('ws-btn-delete').addEventListener('click', async () => {
      if (!confirm(`هل تريد حذف المشروع «${project.title}» وجميع وسائطه نهائياً؟`)) return;
      cleanup();
      await S().deleteProject(project.id);
      U().toast('تم حذف المشروع', 'info');
      window.OswaApp.navigate('projects');
    });

    document.getElementById('ws-title-input').addEventListener('input', (e) => {
      S().updateProject(project.id, { title: e.target.value.trim() || 'مشروع بدون عنوان' });
    });

    document.getElementById('ws-stage-select').addEventListener('change', (e) => {
      S().updateProject(project.id, { stage: e.target.value });
      U().toast('تم تحديث مرحلة المشروع', 'success');
    });

    document.getElementById('ws-type-select').addEventListener('change', (e) => {
      const nextType = e.target.value;
      S().updateProject(project.id, { type: nextType });
      syncRatio = nextType === 'long' ? 'long' : 'reel';
      render();
    });

    document.getElementById('ws-series-select').addEventListener('change', (e) => {
      S().updateProject(project.id, { seriesId: e.target.value });
      U().toast('تم تحديث ربط السلسلة', 'success');
    });

    document.getElementById('ws-episode-num').addEventListener('change', (e) => {
      const val = e.target.value.trim();
      S().updateProject(project.id, { episodeNumber: val === '' ? '' : Number(val) });
    });

    document.querySelectorAll('[data-ws-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        currentTab = btn.dataset.wsTab;
        render();
      });
    });
  }

  function renderActiveTab(project) {
    const container = document.getElementById('ws-tab-content');
    if (!container) return;
    if (currentTab === 'script') renderScriptTab(container, project);
    else if (currentTab === 'media') renderMediaTab(container, project);
    else if (currentTab === 'sync') renderSyncTab(container, project);
    else if (currentTab === 'publish') renderPublishTab(container, project);
  }

  /* ========================================================================
     TAB 1: السكريبت والملقّن (Script & Teleprompter)
     ======================================================================== */
  function renderScriptTab(container, project) {
    const stats = S().getProjectScriptStats(project);
    const wpm = S().getState().settings.wpm || 130;

    container.innerHTML = `
      <div class="script-stats-bar">
        <div class="script-stat">
          <strong id="script-word-count">${stats.words}</strong>
          <span>عدد الكلمات</span>
        </div>
        <div class="script-stat">
          <strong id="script-duration">${U().formatDurationAr(stats.durationSec)}</strong>
          <span>المدة التقريبية للكلام</span>
        </div>
        <div class="script-stat">
          <strong>${wpm} ك/د</strong>
          <span>معدل الإلقاء</span>
        </div>
      </div>

      <div class="row-wrap" style="margin-bottom:12px;">
        <button type="button" class="btn btn-primary" id="btn-open-teleprompter" style="flex:1;min-width:140px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>
          وضع الملقّن
        </button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-script">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
          نسخ
        </button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-export-txt">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
          تصدير .txt
        </button>
      </div>

      <div class="row-wrap" style="margin-bottom:12px;">
        <span class="muted" style="font-size:0.78rem;">تطبيق قالب جاهز:</span>
        <button type="button" class="btn btn-soft btn-xs" id="btn-tpl-reel">قالب ريلز (~60ث)</button>
        <button type="button" class="btn btn-soft btn-xs" id="btn-tpl-long">قالب حلقة (3-5 د)</button>
      </div>

      <div class="stack-md">
        <div class="script-section-card">
          <div class="form-group">
            <label class="form-label" for="sc-intro">
              <span>1. المدخل (الخطّاف)</span>
              <span class="form-hint">أول ثوانٍ تجذب الانتباه</span>
            </label>
            <textarea class="textarea script-area" id="sc-intro" data-script-key="intro" placeholder="اكتب المدخل القوي هنا...">${U().escapeHtml(project.script.intro)}</textarea>
          </div>
        </div>

        <div class="script-section-card">
          <div class="form-group">
            <label class="form-label" for="sc-body">
              <span>2. القصة / الفكرة الأساسية</span>
              <span class="form-hint">قلب الفيديو والرسالة</span>
            </label>
            <textarea class="textarea script-area" id="sc-body" data-script-key="body" style="min-height:175px;" placeholder="اسرد القصة أو الفكرة الأساسية هنا...">${U().escapeHtml(project.script.body)}</textarea>
          </div>
        </div>

        <div class="script-section-card">
          <div class="form-group">
            <label class="form-label" for="sc-outro">
              <span>3. الخلاصة والنهاية</span>
              <span class="form-hint">الخاتمة والدعوة للتفاعل</span>
            </label>
            <textarea class="textarea script-area" id="sc-outro" data-script-key="outro" placeholder="لخّص الرسالة واكتب الخاتمة هنا...">${U().escapeHtml(project.script.outro)}</textarea>
          </div>
        </div>

        <div class="script-section-card notes-card">
          <div class="form-group">
            <label class="form-label" for="sc-notes">
              <span>4. ملاحظات التصوير والإخراج</span>
              <span class="form-hint">لا تُحسب في مدة الكلام</span>
            </label>
            <textarea class="textarea" id="sc-notes" data-script-key="filmingNotes" placeholder="زوايا التصوير، الإضاءة، الانتقالات، نبرة الصوت...">${U().escapeHtml(project.script.filmingNotes)}</textarea>
          </div>
        </div>

        <div class="pipeline-next-bar">
          <button type="button" class="btn btn-primary btn-block btn-wrap" id="btn-next-stage-script">
            انتهيت من السكريبت ← الانتقال للوسائط والتصوير
          </button>
        </div>
      </div>
    `;

    // Live autosave + live word/duration counter + auto-transition idea -> script
    container.querySelectorAll('[data-script-key]').forEach(el => {
      el.addEventListener('input', () => {
        const key = el.dataset.scriptKey;
        const fresh = getProject();
        if (!fresh) return;
        const nextScript = { ...fresh.script, [key]: el.value };
        const patch = { script: nextScript };
        let autoMoved = false;
        if (fresh.stage === 'idea' && el.value.trim().length > 0) {
          patch.stage = 'script';
          autoMoved = true;
        }
        const updated = S().updateProject(fresh.id, patch);
        if (autoMoved) {
          const stageSel = document.getElementById('ws-stage-select');
          if (stageSel) stageSel.value = 'script';
          U().toast('تم نقل المشروع تلقائياً إلى مرحلة «سكريبت»', 'success');
        }
        const st = S().getProjectScriptStats(updated);
        const wcEl = document.getElementById('script-word-count');
        const durEl = document.getElementById('script-duration');
        if (wcEl) wcEl.textContent = st.words;
        if (durEl) durEl.textContent = U().formatDurationAr(st.durationSec);
      });
    });

    document.getElementById('btn-next-stage-script').addEventListener('click', () => {
      advanceStageAndTab('filming', 'media', 'تم تحديث المرحلة إلى «تصوير» وفتح تبويب الوسائط');
    });

    document.getElementById('btn-copy-script').addEventListener('click', async () => {
      const fresh = getProject();
      const text = S().getProjectFullScriptText(fresh, true);
      if (!text.trim()) {
        U().toast('السكريبت فارغ حالياً', 'error');
        return;
      }
      await U().copyToClipboard(text);
      U().toast('تم نسخ السكريبت بالكامل', 'success');
    });

    document.getElementById('btn-export-txt').addEventListener('click', () => {
      const fresh = getProject();
      const header = `العنوان: ${fresh.title}\nالنوع: ${fresh.type === 'long' ? 'حلقة طويلة' : 'ريلز'}\n==============================\n\n`;
      const body = S().getProjectFullScriptText(fresh, true);
      if (!body.trim()) {
        U().toast('السكريبت فارغ ولا يوجد نص للتصدير', 'error');
        return;
      }
      const filename = `${U().sanitizeFilename(fresh.title, 'oswa-script')}.txt`;
      U().downloadText(header + body + '\n', filename, 'text/plain;charset=utf-8');
      U().toast('تم تصدير السكريبت بصيغة .txt', 'success');
    });

    const applyTpl = (tplType) => {
      const fresh = getProject();
      const hasContent = S().getProjectFullScriptText(fresh, false).trim().length > 0;
      if (hasContent && !confirm('سيتم استبدال محتوى السكريبت الحالي بالقالب الجاهز. هل تريد المتابعة؟')) {
        return;
      }
      S().updateProject(fresh.id, { script: S().getScriptTemplate(tplType) });
      U().toast('تم تطبيق القالب بنجاح', 'success');
      render();
    };

    document.getElementById('btn-tpl-reel').addEventListener('click', () => applyTpl('reel'));
    document.getElementById('btn-tpl-long').addEventListener('click', () => applyTpl('long'));

    document.getElementById('btn-open-teleprompter').addEventListener('click', () => {
      openTeleprompter(getProject());
    });
  }

  function openTeleprompter(project) {
    const spoken = S().getProjectFullScriptText(project, false);
    if (!spoken.trim()) {
      U().toast('اكتب نص السكريبت أولاً لتشغيل الملقّن', 'error');
      return;
    }
    const settings = S().getState().settings;
    let speed = Number(settings.teleprompterSpeed) || 38;
    let fontSize = Number(settings.teleprompterFontSize) || 30;
    let mirrored = false;

    const root = document.getElementById('teleprompter-root');
    root.innerHTML = `
      <div class="teleprompter-overlay" id="tp-overlay">
        <div class="tp-topbar">
          <div class="row" style="min-width:0;">
            <strong style="font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">الملقّن: ${U().escapeHtml(project.title)}</strong>
          </div>
          <div class="row">
            <button type="button" class="btn btn-secondary btn-xs" id="tp-mirror-btn" style="background:rgba(255,255,255,0.12);color:#fff;border-color:transparent;">عكس النص</button>
            <button type="button" class="btn btn-danger btn-xs" id="tp-close-btn">إغلاق</button>
          </div>
        </div>

        <div class="tp-guide-line"></div>
        <div class="tp-viewport" id="tp-viewport">
          <div class="tp-content" id="tp-content" style="font-size:${fontSize}px;">${U().escapeHtml(spoken)}</div>
        </div>

        <div class="tp-controls">
          <div class="row-between">
            <button type="button" class="btn btn-primary" id="tp-play-btn" style="min-width:128px;">تشغيل التمرير</button>
            <button type="button" class="btn btn-secondary btn-sm" id="tp-reset-btn" style="background:rgba(255,255,255,0.12);color:#fff;border-color:transparent;">من البداية</button>
            <div class="row" style="gap:6px;">
              <button type="button" class="icon-btn" id="tp-font-dec" title="تصغير الخط" style="width:36px;height:36px;background:rgba(255,255,255,0.12);color:#fff;">أ-</button>
              <button type="button" class="icon-btn" id="tp-font-inc" title="تكبير الخط" style="width:36px;height:36px;background:rgba(255,255,255,0.12);color:#fff;">أ+</button>
            </div>
          </div>

          <div class="row" style="gap:10px;">
            <span style="font-size:0.78rem;color:#cbd5e1;white-space:nowrap;">السرعة: <strong id="tp-speed-val">${speed}</strong></span>
            <input type="range" id="tp-speed-range" min="10" max="120" value="${speed}">
          </div>
        </div>
      </div>
    `;

    const viewport = document.getElementById('tp-viewport');
    const content = document.getElementById('tp-content');
    const playBtn = document.getElementById('tp-play-btn');
    const speedRange = document.getElementById('tp-speed-range');
    const speedVal = document.getElementById('tp-speed-val');

    tpScrollFloat = 0;
    tpRunning = false;

    function tick(ts) {
      if (!tpRunning) return;
      if (!tpLastTs) tpLastTs = ts;
      const dt = (ts - tpLastTs) / 1000;
      tpLastTs = ts;
      tpScrollFloat += speed * dt;
      viewport.scrollTop = tpScrollFloat;
      if (viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2) {
        tpRunning = false;
        playBtn.textContent = 'تشغيل التمرير';
        return;
      }
      tpRaf = requestAnimationFrame(tick);
    }

    function togglePlay() {
      tpRunning = !tpRunning;
      if (tpRunning) {
        tpScrollFloat = viewport.scrollTop;
        tpLastTs = 0;
        playBtn.textContent = 'إيقاف مؤقت';
        tpRaf = requestAnimationFrame(tick);
      } else {
        if (tpRaf) cancelAnimationFrame(tpRaf);
        playBtn.textContent = 'تشغيل التمرير';
      }
    }

    playBtn.addEventListener('click', togglePlay);
    viewport.addEventListener('touchstart', () => { tpScrollFloat = viewport.scrollTop; }, { passive: true });
    viewport.addEventListener('wheel', () => { tpScrollFloat = viewport.scrollTop; }, { passive: true });

    document.getElementById('tp-reset-btn').addEventListener('click', () => {
      viewport.scrollTop = 0;
      tpScrollFloat = 0;
    });

    speedRange.addEventListener('input', () => {
      speed = Number(speedRange.value);
      speedVal.textContent = speed;
      S().updateSettings({ teleprompterSpeed: speed });
    });

    document.getElementById('tp-font-inc').addEventListener('click', () => {
      fontSize = Math.min(58, fontSize + 3);
      content.style.fontSize = `${fontSize}px`;
      S().updateSettings({ teleprompterFontSize: fontSize });
    });

    document.getElementById('tp-font-dec').addEventListener('click', () => {
      fontSize = Math.max(18, fontSize - 3);
      content.style.fontSize = `${fontSize}px`;
      S().updateSettings({ teleprompterFontSize: fontSize });
    });

    document.getElementById('tp-mirror-btn').addEventListener('click', (e) => {
      mirrored = !mirrored;
      content.classList.toggle('mirrored', mirrored);
      e.target.textContent = mirrored ? 'إلغاء العكس' : 'عكس النص';
    });

    document.getElementById('tp-close-btn').addEventListener('click', closeTeleprompter);
  }

  /* ========================================================================
     TAB 2: الوسائط والملفات (Media & Files — IndexedDB)
     ======================================================================== */
  function renderMediaTab(container, project) {
    const visuals = getVisuals();
    const voiceovers = getVoiceovers();
    const sfxList = getSfx();
    const activeVo = getActiveVoiceover(project);

    container.innerHTML = `
      <div class="stack-lg">
        <!-- 1. Visuals: Images & Videos -->
        <section class="media-section">
          <div class="row-between" style="margin-bottom:10px;">
            <div>
              <h3 style="margin:0;font-size:1rem;">1. الصور ومقاطع الفيديو</h3>
              <span class="muted" style="font-size:0.76rem;">صور الذكاء الاصطناعي أو المقاطع المصوّرة (${visuals.length})</span>
            </div>
          </div>

          <label class="upload-drop" id="drop-visual">
            <input type="file" id="input-upload-visual" accept="image/*,video/*" multiple>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
            <strong style="font-size:0.88rem;">اضغط لرفع صور أو مقاطع فيديو</strong>
            <span class="muted" style="font-size:0.74rem;">تُحفظ محلياً في IndexedDB للعمل 100% أوفلاين</span>
          </label>

          ${visuals.length === 0
            ? `<p class="muted" style="text-align:center;margin:6px 0;">لا توجد صور أو فيديوهات مرفوعة بعد.</p>`
            : `<div class="media-grid">
                ${visuals.map(item => {
                  const url = getMediaUrl(item);
                  const isVideo = (item.mimeType || '').startsWith('video/');
                  return `
                    <div class="media-item-card" data-media-card="${item.id}">
                      <div class="media-thumb-wrap" data-preview-media="${item.id}">
                        ${isVideo
                          ? `<video src="${url}" muted playsinline preload="metadata"></video>`
                          : `<img src="${url}" alt="${U().escapeHtml(item.name)}" loading="lazy">`
                        }
                        <span class="media-type-pill">${isVideo ? 'فيديو' : 'صورة'}</span>
                        ${item.sceneNumber ? `<span class="media-scene-pill">مشهد ${U().escapeHtml(item.sceneNumber)}</span>` : ''}
                      </div>
                      <div class="media-item-body">
                        <div class="media-filename" title="${U().escapeHtml(item.name)}">${U().escapeHtml(item.name)}</div>
                        <span class="muted" style="font-size:0.7rem;">${U().formatBytes(item.size)}</span>
                        <input type="text" class="input input-sm" data-media-scene="${item.id}" value="${U().escapeHtml(item.sceneNumber)}" placeholder="رقم المشهد (مثلاً 1)">
                        <input type="text" class="input input-sm" data-media-note="${item.id}" value="${U().escapeHtml(item.note)}" placeholder="وصف المشهد...">
                        <div class="row-between" style="margin-top:2px;">
                          <button type="button" class="btn btn-secondary btn-xs" data-download-media="${item.id}">تنزيل</button>
                          <button type="button" class="btn btn-danger btn-xs" data-delete-media="${item.id}">حذف</button>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </section>

        <!-- 2. Voiceover -->
        <section class="media-section">
          <div class="row-between" style="margin-bottom:10px;">
            <div>
              <h3 style="margin:0;font-size:1rem;">2. التعليق الصوتي (Voiceover)</h3>
              <span class="muted" style="font-size:0.76rem;">ملفات الصوت الأساسية للمشروع (${voiceovers.length})</span>
            </div>
          </div>

          <label class="upload-drop" id="drop-vo">
            <input type="file" id="input-upload-vo" accept="audio/*,.mp3,.wav,.m4a,.ogg" multiple>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>
            <strong style="font-size:0.88rem;">رفع ملف تعليق صوتي (MP3, WAV, M4A, OGG)</strong>
            <span class="muted" style="font-size:0.74rem;">يُستخدم مباشرة في تبويب التزامن والمعاينة الحية</span>
          </label>

          ${voiceovers.length === 0
            ? `<p class="muted" style="text-align:center;margin:6px 0;">لم يتم رفع تعليق صوتي بعد.</p>`
            : `<div class="stack-sm">
                ${voiceovers.map(vo => {
                  const url = getMediaUrl(vo);
                  const isActive = activeVo && activeVo.id === vo.id;
                  return `
                    <div class="audio-card" data-media-card="${vo.id}">
                      <div class="row-between">
                        <div style="min-width:0;">
                          <div class="media-filename">${U().escapeHtml(vo.name)}</div>
                          <span class="muted" style="font-size:0.72rem;">${U().formatBytes(vo.size)}</span>
                        </div>
                        ${isActive
                          ? `<span class="badge badge-success">معتمد للتزامن</span>`
                          : `<button type="button" class="btn btn-soft btn-xs" data-set-active-vo="${vo.id}">اعتماد للتزامن</button>`
                        }
                      </div>
                      <audio controls preload="metadata" src="${url}"></audio>
                      <input type="text" class="input input-sm" data-media-note="${vo.id}" value="${U().escapeHtml(vo.note)}" placeholder="ملاحظة على التسجيل (مثلاً: النسخة النهائية)...">
                      <div class="row-between">
                        <button type="button" class="btn btn-secondary btn-xs" data-download-media="${vo.id}">تنزيل</button>
                        <button type="button" class="btn btn-danger btn-xs" data-delete-media="${vo.id}">حذف</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </section>

        <!-- 3. Sound Effects (SFX) -->
        <section class="media-section">
          <div class="row-between" style="margin-bottom:10px;">
            <div>
              <h3 style="margin:0;font-size:1rem;">3. المؤثرات الصوتية (Sound Effects)</h3>
              <span class="muted" style="font-size:0.76rem;">مؤثرات الانتقال والخلفية (${sfxList.length})</span>
            </div>
          </div>

          <label class="upload-drop" id="drop-sfx">
            <input type="file" id="input-upload-sfx" accept="audio/*,.mp3,.wav,.m4a,.ogg" multiple>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
            <strong style="font-size:0.88rem;">رفع مؤثرات صوتية</strong>
            <span class="muted" style="font-size:0.74rem;">أضف ملاحظة لكل مؤثر لتحديد موضعه في المونتاج</span>
          </label>

          ${sfxList.length === 0
            ? `<p class="muted" style="text-align:center;margin:6px 0;">لا توجد مؤثرات صوتية مرفوعة بعد.</p>`
            : `<div class="stack-sm">
                ${sfxList.map(sfx => {
                  const url = getMediaUrl(sfx);
                  return `
                    <div class="audio-card" data-media-card="${sfx.id}">
                      <div class="row-between">
                        <div style="min-width:0;">
                          <div class="media-filename">${U().escapeHtml(sfx.name)}</div>
                          <span class="muted" style="font-size:0.72rem;">${U().formatBytes(sfx.size)}</span>
                        </div>
                      </div>
                      <audio controls preload="metadata" src="${url}"></audio>
                      <input type="text" class="input input-sm" data-media-note="${sfx.id}" value="${U().escapeHtml(sfx.note)}" placeholder="ملاحظة (مثلاً: صوت انتقال عند مشهد 3)...">
                      <div class="row-between">
                        <button type="button" class="btn btn-secondary btn-xs" data-download-media="${sfx.id}">تنزيل</button>
                        <button type="button" class="btn btn-danger btn-xs" data-delete-media="${sfx.id}">حذف</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </section>

        <div class="pipeline-next-bar">
          <button type="button" class="btn btn-primary btn-block btn-wrap" id="btn-next-stage-media">
            انتهيت من الوسائط ← الانتقال للتزامن والمونتاج
          </button>
        </div>
      </div>
    `;

    document.getElementById('btn-next-stage-media').addEventListener('click', () => {
      advanceStageAndTab('editing', 'sync', 'تم تحديث المرحلة إلى «مونتاج» وفتح تبويب التزامن والمعاينة');
    });

    // Upload handlers
    const bindUpload = (inputId, category) => {
      const input = document.getElementById(inputId);
      if (!input) return;
      input.addEventListener('change', async () => {
        const files = Array.from(input.files || []);
        if (files.length === 0) return;
        let firstVoId = null;
        for (const file of files) {
          const rec = await DB().addMedia({ projectId: project.id, category, file });
          if (category === 'voiceover' && !firstVoId) firstVoId = rec.id;
        }
        if (category === 'voiceover' && !project.activeVoiceoverId && firstVoId) {
          S().updateProject(project.id, { activeVoiceoverId: firstVoId });
        }
        await reloadMedia();
        U().toast(`تم رفع ${files.length} ملف وحفظه أوفلاين بنجاح`, 'success');
        render();
      });
    };

    bindUpload('input-upload-visual', 'visual');
    bindUpload('input-upload-vo', 'voiceover');
    bindUpload('input-upload-sfx', 'sfx');

    // Preview lightbox
    container.querySelectorAll('[data-preview-media]').forEach(el => {
      el.addEventListener('click', () => {
        const item = mediaRecords.find(m => m.id === el.dataset.previewMedia);
        if (item) openLightbox(item);
      });
    });

    // Metadata updates (scene number & notes)
    container.querySelectorAll('[data-media-scene]').forEach(el => {
      el.addEventListener('change', async () => {
        const id = el.dataset.mediaScene;
        const updated = await DB().updateMediaMeta(id, { sceneNumber: el.value.trim() });
        const idx = mediaRecords.findIndex(m => m.id === id);
        if (idx !== -1 && updated) mediaRecords[idx] = updated;
        U().toast('تم حفظ رقم المشهد', 'success');
      });
    });

    container.querySelectorAll('[data-media-note]').forEach(el => {
      el.addEventListener('change', async () => {
        const id = el.dataset.mediaNote;
        const updated = await DB().updateMediaMeta(id, { note: el.value.trim() });
        const idx = mediaRecords.findIndex(m => m.id === id);
        if (idx !== -1 && updated) mediaRecords[idx] = updated;
      });
    });

    // Set active voiceover
    container.querySelectorAll('[data-set-active-vo]').forEach(btn => {
      btn.addEventListener('click', () => {
        S().updateProject(project.id, { activeVoiceoverId: btn.dataset.setActiveVo });
        U().toast('تم اعتماد التعليق الصوتي للتزامن', 'success');
        render();
      });
    });

    // Download media
    container.querySelectorAll('[data-download-media]').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = mediaRecords.find(m => m.id === btn.dataset.downloadMedia);
        if (item && item.blob) {
          U().downloadBlob(item.blob, item.name);
        }
      });
    });

    // Delete media
    container.querySelectorAll('[data-delete-media]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.deleteMedia;
        if (!confirm('هل تريد حذف هذا الملف نهائياً من المشروع؟')) return;
        await DB().deleteMedia(id);
        const fresh = getProject();
        if (fresh) {
          const cleanedScenes = fresh.scenes.map(sc => sc.mediaId === id ? { ...sc, mediaId: '' } : sc);
          const patch = { scenes: cleanedScenes };
          if (fresh.activeVoiceoverId === id) patch.activeVoiceoverId = '';
          S().updateProject(fresh.id, patch);
        }
        await reloadMedia();
        U().toast('تم حذف الملف', 'info');
        render();
      });
    });
  }

  function openLightbox(item) {
    const root = document.getElementById('lightbox-root');
    if (!root) return;
    const url = getMediaUrl(item);
    const isVideo = (item.mimeType || '').startsWith('video/');

    root.innerHTML = `
      <div class="lightbox-backdrop" id="lb-backdrop">
        <div class="row-between" style="color:#fff;margin-bottom:10px;">
          <div style="min-width:0;">
            <div style="font-weight:700;font-size:0.92rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${U().escapeHtml(item.name)}</div>
            <div style="font-size:0.75rem;color:#94a3b8;">
              ${item.sceneNumber ? `مشهد ${U().escapeHtml(item.sceneNumber)} • ` : ''}${U().formatBytes(item.size)}
              ${item.note ? ` • ${U().escapeHtml(item.note)}` : ''}
            </div>
          </div>
          <div class="row">
            <button type="button" class="btn btn-secondary btn-xs" id="lb-download" style="background:rgba(255,255,255,0.14);color:#fff;border-color:transparent;">تنزيل</button>
            <button type="button" class="btn btn-danger btn-xs" id="lb-close">إغلاق</button>
          </div>
        </div>
        <div class="lightbox-stage">
          ${isVideo
            ? `<video src="${url}" controls autoplay playsinline></video>`
            : `<img src="${url}" alt="${U().escapeHtml(item.name)}">`
          }
        </div>
      </div>
    `;

    document.getElementById('lb-download').addEventListener('click', () => {
      if (item.blob) U().downloadBlob(item.blob, item.name);
    });
    document.getElementById('lb-close').addEventListener('click', () => {
      root.innerHTML = '';
    });
  }

  /* ========================================================================
     TAB 3: التزامن والمعاينة الحية (Sync, Live Preview & SRT Export)
     ======================================================================== */
  function renderSyncTab(container, project) {
    const visuals = getVisuals();
    const voiceovers = getVoiceovers();
    const activeVo = getActiveVoiceover(project);
    const scenes = project.scenes || [];
    if (syncTargetSceneIdx >= scenes.length) syncTargetSceneIdx = Math.max(0, scenes.length - 1);

    const voSelectorHtml = voiceovers.length > 0
      ? `<select class="select input-sm" id="sync-vo-select" style="max-width:190px;">
          ${voiceovers.map(v => `<option value="${v.id}" ${activeVo && activeVo.id === v.id ? 'selected' : ''}>${U().escapeHtml(v.name)}</option>`).join('')}
        </select>`
      : `<button type="button" class="btn btn-soft btn-xs" id="sync-go-upload-vo">رفع تعليق صوتي</button>`;

    const targetScene = scenes[syncTargetSceneIdx];
    const targetPreviewText = targetScene
      ? `مشهد ${syncTargetSceneIdx + 1}: «${U().escapeHtml(targetScene.text.slice(0, 48))}${targetScene.text.length > 48 ? '...' : ''}»`
      : 'أضف مشاهد أو قسّم السكريبت أولاً';

    container.innerHTML = `
      <div class="stack-md">
        <!-- Live Preview Stage -->
        <div class="preview-stage-card">
          <div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;">
            <strong style="font-size:0.9rem;color:#f3c46b;">المعاينة الحية للفيديو</strong>
            <div class="row" style="gap:6px;">
              <button type="button" class="btn btn-xs ${syncRatio === 'reel' ? 'btn-primary' : 'btn-secondary'}" id="sync-ratio-reel" style="${syncRatio !== 'reel' ? 'background:rgba(255,255,255,0.1);color:#cbd5e1;border-color:transparent;' : ''}">9:16 ريلز</button>
              <button type="button" class="btn btn-xs ${syncRatio === 'long' ? 'btn-primary' : 'btn-secondary'}" id="sync-ratio-long" style="${syncRatio !== 'long' ? 'background:rgba(255,255,255,0.1);color:#cbd5e1;border-color:transparent;' : ''}">16:9 حلقة</button>
              <button type="button" class="btn btn-xs" id="sync-toggle-sub" style="background:rgba(255,255,255,0.12);color:${syncShowSubtitles ? '#f3c46b' : '#94a3b8'};">النص</button>
            </div>
          </div>

          <div class="preview-viewport ${syncRatio === 'long' ? 'ratio-long' : 'ratio-reel'}" id="sync-preview-viewport">
            <div id="sync-visual-layer" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;">
              <div class="preview-empty-visual">اربط مشاهدك بالصور أو الفيديوهات واضغط تشغيل للمعاينة الحية</div>
            </div>
            <div class="preview-hud-top">
              <span class="preview-hud-badge" id="sync-hud-scene">مشهد —</span>
              <span class="preview-hud-badge" id="sync-hud-time" style="direction:ltr;font-family:var(--font-mono);">00:00.0</span>
            </div>
            <div class="preview-subtitle-overlay" id="sync-subtitle-overlay" ${syncShowSubtitles ? '' : 'hidden'}></div>
          </div>

          <!-- Hidden native audio element driven by studio controls -->
          ${activeVo ? `<audio id="sync-audio-player" src="${getMediaUrl(activeVo)}" preload="metadata"></audio>` : ''}

          <div class="stack-sm" style="margin-top:12px;">
            <div class="row-between">
              <div class="row">
                <button type="button" class="btn btn-primary btn-sm" id="sync-btn-play">تشغيل المعاينة</button>
                <button type="button" class="btn btn-xs" id="sync-btn-back3" style="background:rgba(255,255,255,0.12);color:#fff;">-3ث</button>
                <button type="button" class="btn btn-xs" id="sync-btn-fwd3" style="background:rgba(255,255,255,0.12);color:#fff;">+3ث</button>
              </div>
              <span class="timecode-display" id="sync-timecode">00:00.0 / 00:00</span>
            </div>

            <input type="range" id="sync-seek-bar" min="0" max="100" step="0.1" value="0" style="width:100%;accent-color:#e1a63e;direction:ltr;">

            <div class="row-between" style="flex-wrap:wrap;gap:6px;">
              <span style="font-size:0.74rem;color:#94a3b8;">
                ${activeVo ? 'التعليق الصوتي:' : 'وضع المؤقت التجريبي (ارفع صوتاً من الوسائط للتزامن الفعلي)'}
              </span>
              ${voSelectorHtml}
            </div>
          </div>
        </div>

        <!-- One-Tap Timing Stamp Bar -->
        <div class="stamp-studio-bar">
          <div class="row-between">
            <div style="min-width:0;">
              <div style="font-size:0.78rem;color:var(--text-muted);font-weight:700;">تثبيت التوقيت أثناء الاستماع</div>
              <div id="sync-target-label" style="font-size:0.86rem;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${targetPreviewText}</div>
            </div>
            <button type="button" class="btn btn-secondary btn-xs" id="sync-reset-pointer">إعادة لمشهد 1</button>
          </div>
          <button type="button" class="stamp-btn-big" id="sync-btn-stamp" ${scenes.length === 0 ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            تثبيت التوقيت بضغطة زر
          </button>
        </div>

        <!-- Scene Actions + SRT Export -->
        <div class="row-wrap">
          <button type="button" class="btn btn-secondary btn-sm" id="sync-btn-autosplit" style="flex:1;min-width:140px;">
            تقسيم السكريبت تلقائياً
          </button>
          <button type="button" class="btn btn-secondary btn-sm" id="sync-btn-add-scene">
            + مشهد يدوي
          </button>
          <button type="button" class="btn btn-success btn-sm" id="sync-btn-export-srt">
            تصدير .srt
          </button>
        </div>

        <!-- Scenes Timeline List -->
        <div class="stack-sm" id="sync-scenes-list">
          ${scenes.length === 0
            ? `<div class="empty-state">
                <h3>لا توجد مشاهد بعد</h3>
                <p>اضغط «تقسيم السكريبت تلقائياً» لتقسيم فقرات السكريبت إلى مشاهد جاهزة للربط بالصور وتثبيت التوقيت.</p>
                <button type="button" class="btn btn-primary btn-sm" id="sync-empty-autosplit">تقسيم السكريبت الآن</button>
              </div>`
            : scenes.map((sc, idx) => renderSceneCardHtml(sc, idx, scenes.length, visuals)).join('')
          }
        </div>

        <div class="pipeline-next-bar">
          <button type="button" class="btn btn-primary btn-block btn-wrap" id="btn-next-stage-sync">
            انتهيت من المونتاج ← الانتقال لتجهيز النشر
          </button>
        </div>
      </div>
    `;

    document.getElementById('btn-next-stage-sync').addEventListener('click', () => {
      advanceStageAndTab('ready', 'publish', 'تم تحديث المرحلة إلى «جاهز للنشر» وفتح تبويب تجهيز النشر');
    });

    setupSyncController(project, activeVo, visuals);
  }

  function renderSceneCardHtml(sc, idx, total, visuals) {
    const linkedMedia = visuals.find(v => v.id === sc.mediaId);
    const thumbHtml = linkedMedia
      ? ((linkedMedia.mimeType || '').startsWith('video/')
          ? `<video src="${getMediaUrl(linkedMedia)}" muted playsinline preload="metadata"></video>`
          : `<img src="${getMediaUrl(linkedMedia)}" alt="">`)
      : `<span>بدون</span>`;

    const mediaOptions = [
      `<option value="">— بدون صورة/فيديو —</option>`,
      ...visuals.map(v => {
        const prefix = v.sceneNumber ? `[مشهد ${v.sceneNumber}] ` : '';
        return `<option value="${v.id}" ${sc.mediaId === v.id ? 'selected' : ''}>${U().escapeHtml(prefix + v.name)}</option>`;
      })
    ].join('');

    const isTarget = idx === syncTargetSceneIdx;

    return `
      <div class="scene-card ${isTarget ? 'is-active' : ''}" data-scene-card="${sc.id}" data-scene-idx="${idx}">
        <div class="row-between" style="margin-bottom:8px;">
          <div class="row">
            <span class="badge ${isTarget ? 'badge-reel' : 'badge-neutral'}">مشهد ${idx + 1}</span>
            <button type="button" class="btn btn-soft btn-xs" data-scene-jump="${idx}" title="الانتقال لهذا التوقيت">▶ ${U().formatTimecode(sc.startTime)}</button>
            <button type="button" class="btn btn-secondary btn-xs" data-scene-set-target="${idx}" title="تحديد كالمشهد التالي للتثبيت">تحديد للتثبيت</button>
          </div>
          <div class="row" style="gap:4px;">
            ${idx > 0 ? `<button type="button" class="btn btn-secondary btn-xs" data-scene-move="${idx}:-1" title="أعلى">↑</button>` : ''}
            ${idx < total - 1 ? `<button type="button" class="btn btn-secondary btn-xs" data-scene-move="${idx}:1" title="أسفل">↓</button>` : ''}
            <button type="button" class="btn btn-danger btn-xs" data-scene-del="${sc.id}">حذف</button>
          </div>
        </div>

        <div class="row" style="align-items:flex-start;margin-bottom:8px;">
          <div class="scene-thumb-mini">${thumbHtml}</div>
          <div class="stack-sm" style="flex:1;">
            <select class="select input-sm" data-scene-media="${sc.id}" aria-label="ربط وسائط المشهد">
              ${mediaOptions}
            </select>
            <textarea class="textarea" data-scene-text="${sc.id}" style="min-height:62px;font-size:0.86rem;padding:8px 10px;" placeholder="نص المشهد / الفقرة...">${U().escapeHtml(sc.text)}</textarea>
          </div>
        </div>

        <div class="time-inputs-grid">
          <div class="form-group">
            <label class="form-label" style="font-size:0.74rem;">
              <span>بداية المشهد</span>
              <button type="button" class="btn btn-soft btn-xs" data-stamp-start="${idx}" style="padding:2px 6px;font-size:0.68rem;">تثبيت الآن</button>
            </label>
            <input type="text" class="input input-sm input-ltr" data-scene-start="${sc.id}" value="${U().formatTimecode(sc.startTime, true)}">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.74rem;">
              <span>نهاية المشهد</span>
              <button type="button" class="btn btn-soft btn-xs" data-stamp-end="${idx}" style="padding:2px 6px;font-size:0.68rem;">تثبيت الآن</button>
            </label>
            <input type="text" class="input input-sm input-ltr" data-scene-end="${sc.id}" value="${U().formatTimecode(sc.endTime, true)}">
          </div>
        </div>
      </div>
    `;
  }

  function setupSyncController(project, activeVo, visuals) {
    const audioEl = document.getElementById('sync-audio-player');
    syncAudioEl = audioEl || null;

    const playBtn = document.getElementById('sync-btn-play');
    const seekBar = document.getElementById('sync-seek-bar');
    const timecodeEl = document.getElementById('sync-timecode');
    const hudTimeEl = document.getElementById('sync-hud-time');
    const hudSceneEl = document.getElementById('sync-hud-scene');
    const visualLayer = document.getElementById('sync-visual-layer');
    const subOverlay = document.getElementById('sync-subtitle-overlay');

    function getMaxDuration() {
      if (syncAudioEl && syncAudioEl.duration && Number.isFinite(syncAudioEl.duration)) {
        return syncAudioEl.duration;
      }
      const fresh = getProject();
      const maxEnd = (fresh && fresh.scenes || []).reduce((acc, s) => Math.max(acc, Number(s.endTime) || 0, (Number(s.startTime) || 0) + 3), 0);
      return Math.max(maxEnd, 30);
    }

    function getCurrentTime() {
      if (syncAudioEl) return syncAudioEl.currentTime || 0;
      return simTime;
    }

    function setCurrentTime(t) {
      const clamped = Math.max(0, Math.min(getMaxDuration(), t));
      if (syncAudioEl) {
        syncAudioEl.currentTime = clamped;
      } else {
        simTime = clamped;
      }
      updatePreviewAtTime(clamped);
    }

    function isPlaying() {
      if (syncAudioEl) return !syncAudioEl.paused;
      return simPlaying;
    }

    function findActiveScene(scenes, t) {
      if (!scenes || scenes.length === 0) return { scene: null, index: -1 };
      for (let i = 0; i < scenes.length; i++) {
        const s = scenes[i];
        const start = Number(s.startTime) || 0;
        const nextStart = i < scenes.length - 1 ? Number(scenes[i + 1].startTime) : Infinity;
        const end = (Number(s.endTime) && Number(s.endTime) > start) ? Number(s.endTime) : nextStart;
        if (t >= start && t < end) {
          return { scene: s, index: i };
        }
      }
      // If past last scene start, show last scene
      const lastIdx = scenes.length - 1;
      if (t >= (Number(scenes[lastIdx].startTime) || 0)) {
        return { scene: scenes[lastIdx], index: lastIdx };
      }
      return { scene: scenes[0], index: 0 };
    }

    function updatePreviewAtTime(t) {
      const dur = getMaxDuration();
      if (seekBar) {
        seekBar.max = String(Math.max(1, dur));
        seekBar.value = String(t);
      }
      if (timecodeEl) timecodeEl.textContent = `${U().formatTimecode(t, true)} / ${U().formatTimecode(dur)}`;
      if (hudTimeEl) hudTimeEl.textContent = U().formatTimecode(t, true);

      const fresh = getProject();
      const scenes = fresh ? fresh.scenes : [];
      const { scene, index } = findActiveScene(scenes, t);

      if (!scene) {
        if (hudSceneEl) hudSceneEl.textContent = 'بدون مشاهد';
        if (subOverlay) subOverlay.textContent = '';
        return;
      }

      if (hudSceneEl) hudSceneEl.textContent = `مشهد ${index + 1} / ${scenes.length}`;
      if (subOverlay) {
        subOverlay.hidden = !syncShowSubtitles || !scene.text.trim();
        subOverlay.textContent = scene.text.trim();
      }

      // Highlight currently playing scene card softly if playing
      if (syncCurrentSceneId !== scene.id) {
        syncCurrentSceneId = scene.id;
        const media = visuals.find(v => v.id === scene.mediaId);
        const targetMediaKey = media ? media.id : `none_${scene.id}`;

        if (syncLastRenderedMediaId !== targetMediaKey && visualLayer) {
          syncLastRenderedMediaId = targetMediaKey;
          if (media) {
            const url = getMediaUrl(media);
            if ((media.mimeType || '').startsWith('video/')) {
              visualLayer.innerHTML = `<video id="sync-stage-video" src="${url}" muted loop playsinline></video>`;
              const vid = document.getElementById('sync-stage-video');
              if (vid && isPlaying()) {
                vid.play().catch(() => {});
              }
            } else {
              visualLayer.innerHTML = `<img src="${url}" alt="">`;
            }
          } else {
            visualLayer.innerHTML = `
              <div class="preview-empty-visual">
                <div style="font-size:1.15rem;font-weight:800;color:#f3c46b;margin-bottom:6px;">مشهد ${index + 1}</div>
                <div>لم يتم ربط صورة أو فيديو بهذا المشهد بعد</div>
              </div>
            `;
          }
        }
      } else {
        const vid = document.getElementById('sync-stage-video');
        if (vid) {
          if (isPlaying() && vid.paused) vid.play().catch(() => {});
          if (!isPlaying() && !vid.paused) vid.pause();
        }
      }
    }

    if (syncAudioEl) {
      syncAudioEl.addEventListener('loadedmetadata', () => updatePreviewAtTime(syncAudioEl.currentTime));
      syncAudioEl.addEventListener('timeupdate', () => updatePreviewAtTime(syncAudioEl.currentTime));
      syncAudioEl.addEventListener('ended', () => {
        if (playBtn) playBtn.textContent = 'تشغيل المعاينة';
        const vid = document.getElementById('sync-stage-video');
        if (vid) vid.pause();
      });
    }

    playBtn.addEventListener('click', () => {
      if (syncAudioEl) {
        if (syncAudioEl.paused) {
          syncAudioEl.play().then(() => {
            playBtn.textContent = 'إيقاف مؤقت';
            updatePreviewAtTime(syncAudioEl.currentTime);
          }).catch(() => U().toast('تعذّر تشغيل الصوت', 'error'));
        } else {
          syncAudioEl.pause();
          playBtn.textContent = 'تشغيل المعاينة';
          const vid = document.getElementById('sync-stage-video');
          if (vid) vid.pause();
        }
      } else {
        // Simulated timer mode when no voiceover is uploaded yet
        if (simPlaying) {
          simPlaying = false;
          clearInterval(simTimer);
          simTimer = null;
          playBtn.textContent = 'تشغيل المعاينة';
        } else {
          if (simTime >= getMaxDuration()) simTime = 0;
          simPlaying = true;
          playBtn.textContent = 'إيقاف مؤقت';
          const startedAt = performance.now() - simTime * 1000;
          simTimer = setInterval(() => {
            simTime = (performance.now() - startedAt) / 1000;
            if (simTime >= getMaxDuration()) {
              simTime = getMaxDuration();
              simPlaying = false;
              clearInterval(simTimer);
              simTimer = null;
              playBtn.textContent = 'تشغيل المعاينة';
            }
            updatePreviewAtTime(simTime);
          }, 80);
        }
      }
    });

    document.getElementById('sync-btn-back3').addEventListener('click', () => setCurrentTime(getCurrentTime() - 3));
    document.getElementById('sync-btn-fwd3').addEventListener('click', () => setCurrentTime(getCurrentTime() + 3));
    seekBar.addEventListener('input', () => setCurrentTime(parseFloat(seekBar.value) || 0));

    // Aspect ratio & subtitles toggle
    document.getElementById('sync-ratio-reel').addEventListener('click', () => { syncRatio = 'reel'; render(); });
    document.getElementById('sync-ratio-long').addEventListener('click', () => { syncRatio = 'long'; render(); });
    document.getElementById('sync-toggle-sub').addEventListener('click', () => {
      syncShowSubtitles = !syncShowSubtitles;
      updatePreviewAtTime(getCurrentTime());
      const btn = document.getElementById('sync-toggle-sub');
      if (btn) btn.style.color = syncShowSubtitles ? '#f3c46b' : '#94a3b8';
    });

    const voSelect = document.getElementById('sync-vo-select');
    if (voSelect) {
      voSelect.addEventListener('change', () => {
        S().updateProject(project.id, { activeVoiceoverId: voSelect.value });
        render();
      });
    }
    const uploadVoBtn = document.getElementById('sync-go-upload-vo');
    if (uploadVoBtn) {
      uploadVoBtn.addEventListener('click', () => { currentTab = 'media'; render(); });
    }

    // One-Tap Timing Stamp!
    function refreshTargetUi() {
      const fresh = getProject();
      const scList = fresh ? fresh.scenes : [];
      const lbl = document.getElementById('sync-target-label');
      if (lbl) {
        if (scList.length === 0) {
          lbl.textContent = 'أضف مشاهد أو قسّم السكريبت أولاً';
        } else if (syncTargetSceneIdx < scList.length) {
          const sc = scList[syncTargetSceneIdx];
          lbl.textContent = `مشهد ${syncTargetSceneIdx + 1}: «${sc.text.slice(0, 48)}${sc.text.length > 48 ? '...' : ''}»`;
        } else {
          lbl.textContent = `تثبيت نهاية المشهد الأخير (مشهد ${scList.length})`;
        }
      }
      document.querySelectorAll('[data-scene-card]').forEach(card => {
        const idx = Number(card.dataset.sceneIdx);
        card.classList.toggle('is-active', idx === syncTargetSceneIdx);
      });
    }

    function syncSceneInputValues(scenes) {
      scenes.forEach(sc => {
        const stEl = document.querySelector(`[data-scene-start="${sc.id}"]`);
        const enEl = document.querySelector(`[data-scene-end="${sc.id}"]`);
        if (stEl) stEl.value = U().formatTimecode(sc.startTime, true);
        if (enEl) enEl.value = U().formatTimecode(sc.endTime, true);
      });
    }

    document.getElementById('sync-reset-pointer').addEventListener('click', () => {
      syncTargetSceneIdx = 0;
      refreshTargetUi();
      U().toast('تمت الإعادة إلى المشهد 1', 'info');
    });

    document.getElementById('sync-btn-stamp').addEventListener('click', () => {
      const fresh = getProject();
      if (!fresh || fresh.scenes.length === 0) return;
      const t = Math.round(getCurrentTime() * 10) / 10;
      const scenes = fresh.scenes.map(s => ({ ...s }));

      if (syncTargetSceneIdx < scenes.length) {
        scenes[syncTargetSceneIdx].startTime = t;
        if (syncTargetSceneIdx > 0) {
          scenes[syncTargetSceneIdx - 1].endTime = Math.max(t, Number(scenes[syncTargetSceneIdx - 1].startTime) || 0);
        }
        // Give current scene a sensible tentative endTime if not yet set
        if (!scenes[syncTargetSceneIdx].endTime || scenes[syncTargetSceneIdx].endTime <= t) {
          const dur = getMaxDuration();
          scenes[syncTargetSceneIdx].endTime = Math.min(dur, t + 5);
        }
        S().updateProject(fresh.id, { scenes });
        syncSceneInputValues(scenes);
        U().toast(`تم تثبيت بداية مشهد ${syncTargetSceneIdx + 1} عند ${U().formatTimecode(t, true)}`, 'success');
        syncTargetSceneIdx += 1;
      } else {
        // Stamp end of last scene
        const lastIdx = scenes.length - 1;
        scenes[lastIdx].endTime = Math.max(t, (Number(scenes[lastIdx].startTime) || 0) + 0.5);
        S().updateProject(fresh.id, { scenes });
        syncSceneInputValues(scenes);
        U().toast(`تم تثبيت نهاية مشهد ${lastIdx + 1} عند ${U().formatTimecode(t, true)}`, 'success');
        syncTargetSceneIdx = 0;
      }

      refreshTargetUi();
      updatePreviewAtTime(t);
    });

    // Auto-split script into scenes
    const doAutoSplit = () => {
      const fresh = getProject();
      const spoken = S().getProjectFullScriptText(fresh, false);
      if (!spoken.trim()) {
        U().toast('السكريبت فارغ! اكتب نص السكريبت في تبويب السكريبت أولاً', 'error');
        return;
      }
      if (fresh.scenes.length > 0 && !confirm('سيتم إنشاء مشاهد جديدة من فقرات السكريبت واستبدال القائمة الحالية. هل تريد المتابعة؟')) {
        return;
      }
      let chunks = spoken
        .split(/\n\s*\n+/)
        .map(p => p.trim())
        .filter(Boolean);

      // If user wrote lines separated by single newlines, split them too if chunks < 2
      if (chunks.length < 2) {
        chunks = spoken.split(/\n+/).map(p => p.trim()).filter(Boolean);
      }

      const wpm = S().getState().settings.wpm || 130;
      let cursor = 0;
      const newScenes = chunks.map((text, idx) => {
        const est = Math.max(3, U().estimateDurationSeconds(U().countWords(text), wpm));
        const start = cursor;
        const end = cursor + est;
        cursor = end;
        // Auto-match visual if a visual has matching sceneNumber
        const matchedVisual = visuals.find(v => String(v.sceneNumber).trim() === String(idx + 1));
        return {
          id: U().uid('sc'),
          text,
          startTime: start,
          endTime: end,
          mediaId: matchedVisual ? matchedVisual.id : ''
        };
      });

      S().updateProject(fresh.id, { scenes: newScenes });
      syncTargetSceneIdx = 0;
      U().toast(`تم تقسيم السكريبت إلى ${newScenes.length} مشاهد`, 'success');
      render();
    };

    document.getElementById('sync-btn-autosplit').addEventListener('click', doAutoSplit);
    const emptyAutoBtn = document.getElementById('sync-empty-autosplit');
    if (emptyAutoBtn) emptyAutoBtn.addEventListener('click', doAutoSplit);

    // Add manual scene
    document.getElementById('sync-btn-add-scene').addEventListener('click', () => {
      const fresh = getProject();
      const last = fresh.scenes[fresh.scenes.length - 1];
      const start = last ? (Number(last.endTime) || (Number(last.startTime) || 0) + 5) : 0;
      const nextScenes = [
        ...fresh.scenes,
        { id: U().uid('sc'), text: '', startTime: start, endTime: start + 5, mediaId: '' }
      ];
      S().updateProject(fresh.id, { scenes: nextScenes });
      render();
    });

    // Export .srt file
    document.getElementById('sync-btn-export-srt').addEventListener('click', () => {
      const fresh = getProject();
      const dur = syncAudioEl && Number.isFinite(syncAudioEl.duration) ? syncAudioEl.duration : 0;
      const srtContent = U().buildSrt(fresh.scenes, dur);
      if (!srtContent) {
        U().toast('أضف مشاهد تحتوي على نص أولاً لتصدير ملف .srt', 'error');
        return;
      }
      const filename = `${U().sanitizeFilename(fresh.title, 'oswa-subtitles')}.srt`;
      U().downloadText(srtContent, filename, 'application/x-subrip;charset=utf-8');
      U().toast('تم تصدير ملف الترجمة .srt الجاهز لـ CapCut وVN', 'success');
    });

    // Per-scene events
    document.querySelectorAll('[data-scene-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.sceneJump);
        const fresh = getProject();
        const sc = fresh.scenes[idx];
        if (sc) setCurrentTime(Number(sc.startTime) || 0);
      });
    });

    document.querySelectorAll('[data-scene-set-target]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncTargetSceneIdx = Number(btn.dataset.sceneSetTarget);
        refreshTargetUi();
      });
    });

    document.querySelectorAll('[data-scene-move]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [idxStr, dirStr] = btn.dataset.sceneMove.split(':');
        const idx = Number(idxStr);
        const nextIdx = idx + Number(dirStr);
        const fresh = getProject();
        if (nextIdx < 0 || nextIdx >= fresh.scenes.length) return;
        const arr = [...fresh.scenes];
        [arr[idx], arr[nextIdx]] = [arr[nextIdx], arr[idx]];
        S().updateProject(fresh.id, { scenes: arr });
        render();
      });
    });

    document.querySelectorAll('[data-scene-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.sceneDel;
        const fresh = getProject();
        S().updateProject(fresh.id, { scenes: fresh.scenes.filter(s => s.id !== id) });
        render();
      });
    });

    document.querySelectorAll('[data-scene-media]').forEach(sel => {
      sel.addEventListener('change', () => {
        const id = sel.dataset.sceneMedia;
        const fresh = getProject();
        const nextScenes = fresh.scenes.map(s => s.id === id ? { ...s, mediaId: sel.value } : s);
        S().updateProject(fresh.id, { scenes: nextScenes });
        render();
      });
    });

    document.querySelectorAll('[data-scene-text]').forEach(ta => {
      ta.addEventListener('input', () => {
        const id = ta.dataset.sceneText;
        const fresh = getProject();
        const nextScenes = fresh.scenes.map(s => s.id === id ? { ...s, text: ta.value } : s);
        S().updateProject(fresh.id, { scenes: nextScenes });
      });
    });

    document.querySelectorAll('[data-scene-start]').forEach(inp => {
      inp.addEventListener('change', () => {
        const id = inp.dataset.sceneStart;
        const val = U().parseTimecode(inp.value);
        inp.value = U().formatTimecode(val, true);
        const fresh = getProject();
        const nextScenes = fresh.scenes.map(s => s.id === id ? { ...s, startTime: val } : s);
        S().updateProject(fresh.id, { scenes: nextScenes });
      });
    });

    document.querySelectorAll('[data-scene-end]').forEach(inp => {
      inp.addEventListener('change', () => {
        const id = inp.dataset.sceneEnd;
        const val = U().parseTimecode(inp.value);
        inp.value = U().formatTimecode(val, true);
        const fresh = getProject();
        const nextScenes = fresh.scenes.map(s => s.id === id ? { ...s, endTime: val } : s);
        S().updateProject(fresh.id, { scenes: nextScenes });
      });
    });

    document.querySelectorAll('[data-stamp-start]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.stampStart);
        const t = Math.round(getCurrentTime() * 10) / 10;
        const fresh = getProject();
        const scenes = fresh.scenes.map((s, i) => i === idx ? { ...s, startTime: t } : s);
        S().updateProject(fresh.id, { scenes });
        syncSceneInputValues(scenes);
        U().toast(`بداية مشهد ${idx + 1}: ${U().formatTimecode(t, true)}`, 'success');
      });
    });

    document.querySelectorAll('[data-stamp-end]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.stampEnd);
        const t = Math.round(getCurrentTime() * 10) / 10;
        const fresh = getProject();
        const scenes = fresh.scenes.map((s, i) => i === idx ? { ...s, endTime: t } : s);
        S().updateProject(fresh.id, { scenes });
        syncSceneInputValues(scenes);
        U().toast(`نهاية مشهد ${idx + 1}: ${U().formatTimecode(t, true)}`, 'success');
      });
    });

    // Initial render at t=0
    updatePreviewAtTime(0);
  }

  /* ========================================================================
     TAB 4: تجهيز النشر والمتابعة (Publish Prep & Follow-up)
     ======================================================================== */
  function renderPublishTab(container, project) {
    const checklist = project.checklist || S().createDefaultChecklist();
    const doneCount = checklist.filter(c => c.done).length;
    const pct = checklist.length ? Math.round((doneCount / checklist.length) * 100) : 0;
    const meta = project.publishMeta || { titles: ['', '', ''], thumbnailIdea: '', description: '', postPublishNote: '' };
    const titles = [meta.titles[0] || '', meta.titles[1] || '', meta.titles[2] || ''];

    const YT = window.OswaYouTube;
    const ytMeta = meta.youtube || {};
    const ytTitleVal = ytMeta.title !== undefined && ytMeta.title !== ''
      ? ytMeta.title
      : (titles[0] || project.title || '');
    const ytDescVal = ytMeta.description !== undefined && ytMeta.description !== ''
      ? ytMeta.description
      : (meta.description || '');
    const ytPublishAtVal = ytMeta.publishAtLocal || (YT ? YT.defaultFutureDatetimeLocal() : '');
    const ytAutoDelete = ytMeta.autoDeleteVideo !== false; // true by default

    const ytVideoRec = getYtVideo();
    const ytThumbRec = getYtThumb();
    const ytOnline = YT ? YT.isOnline() : navigator.onLine !== false;
    const ytClientId = YT ? YT.getClientId() : '';
    const ytSignedIn = YT ? YT.isSignedIn() : false;

    let ytNoticeHtml = '';
    if (!ytOnline) {
      ytNoticeHtml = `
        <div class="yt-notice-box" id="yt-offline-notice">
          <strong>وضع عدم الاتصال (أوفلاين):</strong> لا يوجد اتصال بالإنترنت حالياً. يمكنك تجهيز الفيديو والبيانات هنا وسيستمر التطبيق بالعمل 100% أوفلاين، وعند عودة الاتصال يمكنك الرفع والجدولة على يوتيوب مباشرة.
        </div>
      `;
    } else if (!ytClientId) {
      ytNoticeHtml = `
        <div class="yt-notice-box" id="yt-no-client-notice">
          <div style="margin-bottom:8px;">لتفعيل النشر والجدولة التلقائية على يوتيوب، أضف <strong>Google OAuth Client ID</strong> من الإعدادات أولاً.</div>
          <button type="button" class="btn btn-soft btn-xs" id="yt-open-settings-btn">فتح إعدادات ربط يوتيوب</button>
        </div>
      `;
    } else if (!ytSignedIn) {
      ytNoticeHtml = `
        <div class="yt-notice-box" id="yt-signin-notice">
          <div class="row-between" style="flex-wrap:wrap;gap:8px;">
            <span>حساب يوتيوب غير متصل في هذه الجلسة بعد.</span>
            <button type="button" class="btn btn-secondary btn-xs" id="yt-quick-signin-btn">تسجيل الدخول بحساب يوتيوب</button>
          </div>
        </div>
      `;
    }

    const ytCanUpload = ytOnline && Boolean(ytClientId) && Boolean(ytVideoRec);

    container.innerHTML = `
      <div class="stack-md">
        <!-- Production Checklist -->
        <section class="card">
          <div class="row-between" style="margin-bottom:6px;">
            <h3 style="margin:0;font-size:1rem;">قائمة تحقق مراحل الإنتاج</h3>
            <span class="badge ${pct === 100 ? 'badge-success' : 'badge-reel'}">${doneCount} / ${checklist.length} (${pct}%)</span>
          </div>
          <div class="progress-track" style="margin-bottom:12px;">
            <div class="progress-fill" style="width:${pct}%;"></div>
          </div>

          <div class="stack-sm">
            ${checklist.map(item => `
              <label class="checklist-item ${item.done ? 'checked' : ''}">
                <input type="checkbox" data-check-id="${item.id}" ${item.done ? 'checked' : ''}>
                <span class="check-label" style="flex:1;font-size:0.88rem;font-weight:600;">${U().escapeHtml(item.label)}</span>
              </label>
            `).join('')}
          </div>
        </section>

        <!-- Publish Prep Card -->
        <section class="card">
          <div class="row-between" style="margin-bottom:12px;">
            <h3 style="margin:0;font-size:1rem;">بطاقة تجهيز النشر</h3>
            <button type="button" class="btn btn-soft btn-xs" id="pub-copy-all">نسخ البطاقة كاملة</button>
          </div>

          <div class="stack-sm">
            ${[0, 1, 2].map(i => `
              <div class="form-group">
                <label class="form-label" for="pub-title-${i}">
                  <span>اقتراح العنوان ${i + 1}</span>
                </label>
                <div class="row">
                  <input type="text" class="input input-sm" id="pub-title-${i}" data-pub-title="${i}" value="${U().escapeHtml(titles[i])}" placeholder="اكتب مقترح عنوان جذاب...">
                  <button type="button" class="btn btn-secondary btn-xs" data-copy-title="${i}">نسخ</button>
                </div>
              </div>
            `).join('')}

            <div class="form-group" style="margin-top:4px;">
              <label class="form-label" for="pub-thumb">فكرة / نص الصورة المصغرة (Thumbnail)</label>
              <textarea class="textarea" id="pub-thumb" style="min-height:76px;" placeholder="الكلمات على الصورة المصغرة، الألوان، والتعبير البصري...">${U().escapeHtml(meta.thumbnailIdea)}</textarea>
            </div>

            <div class="form-group" style="margin-top:4px;">
              <label class="form-label" for="pub-desc">
                <span>الوصف والهاشتاجات</span>
                <button type="button" class="btn btn-primary btn-xs" id="pub-copy-desc">نسخ الوصف والهاشتاجات</button>
              </label>
              <textarea class="textarea" id="pub-desc" style="min-height:115px;" placeholder="اكتب وصف الفيديو والروابط والهاشتاجات هنا...">${U().escapeHtml(meta.description)}</textarea>
            </div>
          </div>
        </section>

        <!-- YouTube Direct Upload & Scheduling Card -->
        <section class="card yt-card" id="yt-publish-card">
          <div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;">
            <div class="row">
              <span class="yt-icon-pill" aria-hidden="true">▶</span>
              <h3 style="margin:0;font-size:1rem;">النشر والجدولة على يوتيوب</h3>
            </div>
            <span class="badge ${ytSignedIn && ytOnline ? 'badge-success' : 'badge-neutral'}" id="yt-card-status">
              ${!ytOnline ? 'أوفلاين' : (ytSignedIn ? 'متصل بيوتيوب' : (ytClientId ? 'جاهز للربط' : 'غير مُعدّ'))}
            </span>
          </div>

          ${ytNoticeHtml}

          ${ytMeta.lastVideoId ? `
            <div class="yt-success-box" style="margin-bottom:10px;">
              تمت الجدولة على يوتيوب بنجاح (معرّف الفيديو: <code style="direction:ltr;">${U().escapeHtml(ytMeta.lastVideoId)}</code>)
              ${ytMeta.lastScheduledIso ? ` • الموعد: ${U().formatDateAr(ytMeta.lastScheduledIso)}` : ''}
            </div>
          ` : ''}

          <div class="stack-sm">
            <!-- Final Video File (IndexedDB temporary) -->
            <div class="form-group">
              <label class="form-label">ملف الفيديو النهائي (يُحفظ مؤقتاً في IndexedDB)</label>
              ${ytVideoRec
                ? `<div class="yt-file-pill" id="yt-video-staged">
                    <div style="min-width:0;flex:1;">
                      <div class="media-filename">${U().escapeHtml(ytVideoRec.name)}</div>
                      <span class="muted" style="font-size:0.72rem;">${U().formatBytes(ytVideoRec.size)}</span>
                    </div>
                    <button type="button" class="btn btn-danger btn-xs" id="yt-remove-video">حذف</button>
                  </div>`
                : `<label class="upload-drop" style="padding:12px;margin-bottom:0;">
                    <input type="file" id="yt-upload-video" accept="video/*">
                    <strong style="font-size:0.84rem;">اختيار ملف الفيديو النهائي للرفع</strong>
                    <span class="muted" style="font-size:0.72rem;">MP4 / MOV / WebM — يُخزن مؤقتاً على جهازك</span>
                  </label>`
              }
            </div>

            <!-- Custom Thumbnail File (IndexedDB temporary) -->
            <div class="form-group">
              <label class="form-label">الصورة المصغرة (Thumbnail)</label>
              ${ytThumbRec
                ? `<div class="yt-file-pill" id="yt-thumb-staged">
                    <img src="${getMediaUrl(ytThumbRec)}" alt="Thumbnail" style="width:64px;height:36px;object-fit:cover;border-radius:6px;flex-shrink:0;">
                    <div style="min-width:0;flex:1;">
                      <div class="media-filename">${U().escapeHtml(ytThumbRec.name)}</div>
                      <span class="muted" style="font-size:0.72rem;">${U().formatBytes(ytThumbRec.size)}</span>
                    </div>
                    <button type="button" class="btn btn-danger btn-xs" id="yt-remove-thumb">حذف</button>
                  </div>`
                : `<label class="upload-drop" style="padding:11px;margin-bottom:0;">
                    <input type="file" id="yt-upload-thumb" accept="image/jpeg,image/png,image/webp,image/*">
                    <strong style="font-size:0.84rem;">اختيار الصورة المصغرة (اختياري)</strong>
                    <span class="muted" style="font-size:0.72rem;">تُرفع تلقائياً بعد اكتمال رفع الفيديو</span>
                  </label>`
              }
            </div>

            <div class="form-group">
              <label class="form-label" for="yt-title">عنوان الفيديو على يوتيوب</label>
              <input type="text" class="input input-sm" id="yt-title" maxlength="100" value="${U().escapeHtml(ytTitleVal)}" placeholder="العنوان الذي سيظهر على يوتيوب...">
            </div>

            <div class="form-group">
              <label class="form-label" for="yt-desc">الوصف والهاشتاجات ليوتيوب</label>
              <textarea class="textarea" id="yt-desc" style="min-height:92px;" placeholder="وصف الفيديو والهاشتاجات...">${U().escapeHtml(ytDescVal)}</textarea>
            </div>

            <div class="form-group">
              <label class="form-label" for="yt-publish-at">
                <span>تاريخ ووقت النشر المجدول</span>
                <span class="form-hint">حالة يوتيوب: خاص حتى موعد النشر</span>
              </label>
              <input type="datetime-local" class="input input-sm input-ltr" id="yt-publish-at" value="${U().escapeHtml(ytPublishAtVal)}">
            </div>

            <label class="row" style="cursor:pointer;align-items:flex-start;margin-top:2px;">
              <input type="checkbox" id="yt-auto-delete" ${ytAutoDelete ? 'checked' : ''} style="width:18px;height:18px;margin-top:2px;accent-color:var(--accent);flex-shrink:0;">
              <span style="font-size:0.8rem;font-weight:600;color:var(--text-secondary);">حذف ملف الفيديو النهائي من ذاكرة التطبيق تلقائياً بعد نجاح الجدولة</span>
            </label>

            <div id="yt-progress-wrap" hidden>
              <div class="row-between" style="font-size:0.78rem;margin-bottom:4px;">
                <span id="yt-progress-stage">جاري التجهيز...</span>
                <strong id="yt-progress-pct" style="color:var(--accent);">0%</strong>
              </div>
              <div class="progress-track" style="margin-top:0;height:8px;">
                <div class="progress-fill" id="yt-progress-fill" style="width:0%;"></div>
              </div>
            </div>

            <button type="button" class="btn btn-primary btn-block btn-wrap" id="yt-btn-upload" ${!ytCanUpload ? 'disabled style="opacity:0.55;cursor:not-allowed;"' : ''}>
              رفع وجدولة على يوتيوب الآن
            </button>
          </div>
        </section>

        <!-- Post-Publish Reflection Note -->
        <section class="card">
          <div class="form-group">
            <label class="form-label" for="pub-post-note">
              <span>ملاحظة ما بعد النشر</span>
              <span class="form-hint">نقطة تحسين للمرة القادمة</span>
            </label>
            <textarea class="textarea" id="pub-post-note" style="min-height:92px;" placeholder="ماذا نجح في هذا الفيديو؟ وما النقطة التي ستحسّنها في الفيديو القادم؟">${U().escapeHtml(meta.postPublishNote)}</textarea>
          </div>
        </section>

        <!-- Pipeline Final Transition Bar -->
        <div class="pipeline-next-bar stack-sm">
          <div style="font-size:0.82rem;font-weight:700;color:var(--text-secondary);text-align:center;">تم النشر / الجدولة — تحديث حالة المشروع</div>
          <div class="row" style="gap:8px;">
            <button type="button" class="btn btn-soft btn-wrap" id="btn-next-stage-scheduled" style="flex:1;">
              تحديد كمجدول
            </button>
            <button type="button" class="btn btn-success btn-wrap" id="btn-next-stage-published" style="flex:1;">
              تم النشر ✓
            </button>
          </div>
        </div>
      </div>
    `;

    // Checklist toggle
    container.querySelectorAll('[data-check-id]').forEach(cb => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.checkId;
        const fresh = getProject();
        const nextList = fresh.checklist.map(c => c.id === id ? { ...c, done: cb.checked } : c);
        S().updateProject(fresh.id, { checklist: nextList });
        render();
      });
    });

    // Save publish metadata (preserving additive youtube object!)
    const saveMeta = (updater) => {
      const fresh = getProject();
      const nextMeta = updater({
        ...(fresh.publishMeta || {}),
        titles: [...((fresh.publishMeta && fresh.publishMeta.titles) || ['', '', ''])],
        thumbnailIdea: (fresh.publishMeta && fresh.publishMeta.thumbnailIdea) || '',
        description: (fresh.publishMeta && fresh.publishMeta.description) || '',
        postPublishNote: (fresh.publishMeta && fresh.publishMeta.postPublishNote) || '',
        youtube: { ...((fresh.publishMeta && fresh.publishMeta.youtube) || {}) }
      });
      S().updateProject(fresh.id, { publishMeta: nextMeta });
    };

    container.querySelectorAll('[data-pub-title]').forEach(inp => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.pubTitle);
        saveMeta(m => { m.titles[idx] = inp.value; return m; });
        if (idx === 0) {
          const ytTitleEl = document.getElementById('yt-title');
          const freshYt = (getProject().publishMeta && getProject().publishMeta.youtube) || {};
          if (ytTitleEl && !freshYt.title) ytTitleEl.value = inp.value;
        }
      });
    });

    container.querySelectorAll('[data-copy-title]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.copyTitle);
        const val = document.getElementById(`pub-title-${idx}`).value.trim();
        if (!val) { U().toast('العنوان فارغ', 'error'); return; }
        await U().copyToClipboard(val);
        U().toast('تم نسخ العنوان', 'success');
      });
    });

    document.getElementById('pub-thumb').addEventListener('input', (e) => {
      saveMeta(m => { m.thumbnailIdea = e.target.value; return m; });
    });

    document.getElementById('pub-desc').addEventListener('input', (e) => {
      saveMeta(m => { m.description = e.target.value; return m; });
      const ytDescEl = document.getElementById('yt-desc');
      const freshYt = (getProject().publishMeta && getProject().publishMeta.youtube) || {};
      if (ytDescEl && !freshYt.description) ytDescEl.value = e.target.value;
    });

    document.getElementById('pub-post-note').addEventListener('input', (e) => {
      saveMeta(m => { m.postPublishNote = e.target.value; return m; });
    });

    document.getElementById('pub-copy-desc').addEventListener('click', async () => {
      const val = document.getElementById('pub-desc').value.trim();
      if (!val) { U().toast('الوصف فارغ حالياً', 'error'); return; }
      await U().copyToClipboard(val);
      U().toast('تم نسخ الوصف والهاشتاجات', 'success');
    });

    document.getElementById('pub-copy-all').addEventListener('click', async () => {
      const fresh = getProject();
      const m = fresh.publishMeta;
      const lines = [
        `المشروع: ${fresh.title}`,
        '',
        'اقتراحات العنوان:',
        ...(m.titles || []).filter(Boolean).map((t, i) => `${i + 1}. ${t}`),
        '',
        m.thumbnailIdea ? `فكرة الصورة المصغرة:\n${m.thumbnailIdea}\n` : '',
        m.description ? `الوصف والهاشتاجات:\n${m.description}` : ''
      ].filter(x => x !== null && x !== undefined).join('\n').trim();
      await U().copyToClipboard(lines);
      U().toast('تم نسخ بطاقة النشر كاملة', 'success');
    });

    // YouTube Card Bindings
    const ytSettingsBtn = document.getElementById('yt-open-settings-btn');
    if (ytSettingsBtn) {
      ytSettingsBtn.addEventListener('click', () => window.OswaSections.openSettingsModal());
    }

    const ytQuickSignInBtn = document.getElementById('yt-quick-signin-btn');
    if (ytQuickSignInBtn && YT) {
      ytQuickSignInBtn.addEventListener('click', async () => {
        try {
          ytQuickSignInBtn.disabled = true;
          await YT.signIn();
          U().toast('تم تسجيل الدخول بحساب يوتيوب بنجاح', 'success');
          render();
        } catch (err) {
          ytQuickSignInBtn.disabled = false;
          U().toast(err.message || 'تعذّر تسجيل الدخول بحساب يوتيوب', 'error');
        }
      });
    }

    const ytVidInput = document.getElementById('yt-upload-video');
    if (ytVidInput) {
      ytVidInput.addEventListener('change', async () => {
        const file = ytVidInput.files && ytVidInput.files[0];
        if (!file) return;
        await DB().replaceProjectCategoryMedia({ projectId: project.id, category: 'yt_video', file });
        await reloadMedia();
        U().toast('تم تجهيز ملف الفيديو النهائي محلياً للرفع', 'success');
        render();
      });
    }

    const ytThumbInput = document.getElementById('yt-upload-thumb');
    if (ytThumbInput) {
      ytThumbInput.addEventListener('change', async () => {
        const file = ytThumbInput.files && ytThumbInput.files[0];
        if (!file) return;
        await DB().replaceProjectCategoryMedia({ projectId: project.id, category: 'yt_thumb', file });
        await reloadMedia();
        U().toast('تم حفظ الصورة المصغرة بنجاح', 'success');
        render();
      });
    }

    const ytRemVidBtn = document.getElementById('yt-remove-video');
    if (ytRemVidBtn && ytVideoRec) {
      ytRemVidBtn.addEventListener('click', async () => {
        await DB().deleteMedia(ytVideoRec.id);
        await reloadMedia();
        U().toast('تم حذف ملف الفيديو النهائي من الذاكرة', 'info');
        render();
      });
    }

    const ytRemThumbBtn = document.getElementById('yt-remove-thumb');
    if (ytRemThumbBtn && ytThumbRec) {
      ytRemThumbBtn.addEventListener('click', async () => {
        await DB().deleteMedia(ytThumbRec.id);
        await reloadMedia();
        U().toast('تم حذف الصورة المصغرة', 'info');
        render();
      });
    }

    document.getElementById('yt-title').addEventListener('input', (e) => {
      saveMeta(m => { m.youtube.title = e.target.value; return m; });
    });

    document.getElementById('yt-desc').addEventListener('input', (e) => {
      saveMeta(m => { m.youtube.description = e.target.value; return m; });
    });

    document.getElementById('yt-publish-at').addEventListener('change', (e) => {
      saveMeta(m => { m.youtube.publishAtLocal = e.target.value; return m; });
    });

    document.getElementById('yt-auto-delete').addEventListener('change', (e) => {
      saveMeta(m => { m.youtube.autoDeleteVideo = e.target.checked; return m; });
    });

    const ytUploadBtn = document.getElementById('yt-btn-upload');
    if (ytUploadBtn && YT) {
      ytUploadBtn.addEventListener('click', async () => {
        const videoRec = getYtVideo();
        const thumbRec = getYtThumb();
        const title = document.getElementById('yt-title').value.trim();
        const description = document.getElementById('yt-desc').value;
        const publishAtLocal = document.getElementById('yt-publish-at').value;
        const autoDelete = document.getElementById('yt-auto-delete').checked;

        const progWrap = document.getElementById('yt-progress-wrap');
        const progStage = document.getElementById('yt-progress-stage');
        const progPct = document.getElementById('yt-progress-pct');
        const progFill = document.getElementById('yt-progress-fill');

        ytUploadBtn.disabled = true;
        if (progWrap) progWrap.hidden = false;

        try {
          const result = await YT.uploadAndSchedule({
            videoBlob: videoRec ? videoRec.blob : null,
            thumbBlob: thumbRec ? thumbRec.blob : null,
            title,
            description,
            publishAtLocal,
            onStage: (msg) => { if (progStage) progStage.textContent = msg; },
            onProgress: (percent) => {
              if (progPct) progPct.textContent = `${percent}%`;
              if (progFill) progFill.style.width = `${percent}%`;
            }
          });

          // Auto-delete final video from IndexedDB if enabled
          if (autoDelete && videoRec) {
            await DB().deleteMedia(videoRec.id);
            await reloadMedia();
          }

          // Compress optional thumbnail preview for lightweight localStorage display in Scheduled tab
          const thumbDataUrl = thumbRec && thumbRec.blob
            ? await U().compressImageToDataUrl(thumbRec.blob, 320, 0.72)
            : ((getProject().publishMeta && getProject().publishMeta.youtube && getProject().publishMeta.youtube.thumbnailDataUrl) || '');

          // Update project stage to 'scheduled' and persist YouTube scheduling info
          const fresh = getProject();
          const nextMeta = {
            ...(fresh.publishMeta || {}),
            youtube: {
              ...((fresh.publishMeta && fresh.publishMeta.youtube) || {}),
              title,
              description,
              publishAtLocal,
              autoDeleteVideo: autoDelete,
              lastVideoId: result.videoId,
              lastScheduledIso: result.publishAtIso,
              thumbnailDataUrl: thumbDataUrl
            }
          };
          S().updateProject(fresh.id, { stage: 'scheduled', publishMeta: nextMeta });

          // Add scheduled entry to Publishing Schedule calendar
          const datePart = publishAtLocal ? publishAtLocal.slice(0, 10) : U().todayIso();
          const timePart = publishAtLocal && publishAtLocal.length >= 16 ? publishAtLocal.slice(11, 16) : '';
          S().addScheduleItem({
            date: datePart,
            projectId: fresh.id,
            title: title || fresh.title,
            platforms: ['youtube'],
            status: 'planned',
            notes: `مجدول تلقائياً على يوتيوب${timePart ? ` الساعة ${timePart}` : ''}${result.videoId ? ` (ID: ${result.videoId})` : ''}`
          });

          if (result.thumbnailWarning) {
            U().toast(result.thumbnailWarning, 'info');
          } else {
            U().toast('تم رفع الفيديو وجدولته على يوتيوب وإضافته لجدول النشر بنجاح!', 'success');
          }
          render();
        } catch (err) {
          ytUploadBtn.disabled = false;
          if (progStage) progStage.textContent = err.message || 'تعذّر الرفع إلى يوتيوب';
          U().toast(err.message || 'تعذّر الرفع إلى يوتيوب', 'error');
        }
      });
    }

    // Pipeline Final Stage Buttons
    document.getElementById('btn-next-stage-scheduled').addEventListener('click', () => {
      advanceStageAndTab('scheduled', null, 'تم تحديث حالة المشروع إلى «مجدول»');
    });

    document.getElementById('btn-next-stage-published').addEventListener('click', () => {
      advanceStageAndTab('published', null, 'مبارك! تم تحديث حالة المشروع إلى «نُشر»');
    });
  }

  return {
    open,
    cleanup,
    getCurrentProjectId: () => currentProjectId
  };
})();
