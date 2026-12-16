/* ==========================================================================
   js/sections.js — Projects, Quick YouTube Upload, Ideas, Series, Schedule, Settings & PIN
   ========================================================================== */

window.OswaSections = (() => {
  const U = () => window.OswaUtils;
  const S = () => window.OswaStore;
  const DB = () => window.OswaDB;

  // Local view filters
  let projFilterType = 'all';
  let projFilterStage = 'all';
  let projSearch = '';

  let ideaFilterType = 'all';
  let ideaSearch = '';

  let calYear = new Date().getFullYear();
  let calMonth = new Date().getMonth(); // 0..11
  let selectedDateIso = window.OswaUtils.todayIso();
  let modalCleanup = null;

  function closeModal() {
    if (typeof modalCleanup === 'function') {
      try { modalCleanup(); } catch (_) {}
      modalCleanup = null;
    }
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }

  function openModal(title, bodyHtml, onMount, onClose) {
    closeModal();
    const root = document.getElementById('modal-root');
    if (!root) return;
    modalCleanup = typeof onClose === 'function' ? onClose : null;
    root.innerHTML = `
      <div class="modal-backdrop" id="oswa-modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="${U().escapeHtml(title)}">
          <div class="modal-header">
            <h2 class="modal-title">${U().escapeHtml(title)}</h2>
            <button type="button" class="icon-btn" id="oswa-modal-close" aria-label="إغلاق" style="width:34px;height:34px;">✕</button>
          </div>
          <div id="oswa-modal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
    const backdrop = document.getElementById('oswa-modal-backdrop');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.getElementById('oswa-modal-close').addEventListener('click', closeModal);
    if (typeof onMount === 'function') onMount(document.getElementById('oswa-modal-body'));
  }

  /* ========================================================================
     1. PROJECTS & PRODUCTION PIPELINE
     ======================================================================== */
  async function renderProjects(main) {
    const state = S().getState();
    const allProjects = state.projects;
    const seriesMap = new Map(state.series.map(sr => [sr.id, sr]));

    let mediaByProject = {};
    try {
      const stats = await DB().getStorageStats();
      mediaByProject = stats.byProject || {};
    } catch (_) {}

    const filtered = allProjects.filter(p => {
      if (projFilterType !== 'all' && p.type !== projFilterType) return false;
      if (projFilterStage !== 'all' && p.stage !== projFilterStage) return false;
      if (projSearch.trim()) {
        const q = projSearch.trim().toLowerCase();
        const hay = `${p.title} ${p.script.intro} ${p.script.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const quickScheduledAll = Array.isArray(state.quickScheduled) ? state.quickScheduled : [];
    const filteredQuickScheduled = quickScheduledAll.filter(q => {
      if (projSearch.trim()) {
        const query = projSearch.trim().toLowerCase();
        if (!`${q.title} ${q.description || ''} ${q.videoId || ''}`.toLowerCase().includes(query)) return false;
      }
      return true;
    });

    const stageCounts = {};
    S().STAGES.forEach(st => { stageCounts[st.id] = 0; });
    allProjects.forEach(p => {
      if (projFilterType === 'all' || p.type === projFilterType) {
        stageCounts[p.stage] = (stageCounts[p.stage] || 0) + 1;
      }
    });
    stageCounts['scheduled'] = (stageCounts['scheduled'] || 0) + quickScheduledAll.length;

    const inProgressCount = allProjects.filter(p => p.stage !== 'published').length;
    const publishedCount = allProjects.filter(p => p.stage === 'published').length;

    const renderProjectCard = (p) => {
      const stageObj = S().STAGES.find(s => s.id === p.stage) || S().STAGES[0];
      const stats = S().getProjectScriptStats(p);
      const doneChecks = (p.checklist || []).filter(c => c.done).length;
      const totalChecks = (p.checklist || []).length || 5;
      const pct = Math.round((doneChecks / totalChecks) * 100);
      const sr = p.seriesId ? seriesMap.get(p.seriesId) : null;
      const mediaStat = mediaByProject[p.id];
      const ytInfo = (p.publishMeta && p.publishMeta.youtube) || {};
      const hasYtVideoId = Boolean(ytInfo.lastVideoId);
      const schedLabel = ytInfo.lastScheduledIso || ytInfo.publishAtLocal;

      return `
        <article class="project-card" data-open-project="${p.id}">
          <div class="row-between" style="margin-bottom:7px;flex-wrap:wrap;">
            <div class="row-wrap" style="gap:5px;">
              <span class="badge ${p.type === 'long' ? 'badge-long' : 'badge-reel'}">${p.type === 'long' ? 'حلقة طويلة' : 'ريلز'}</span>
              <span class="badge badge-stage" data-stage="${p.stage}">${U().escapeHtml(stageObj.label)}</span>
              ${sr ? `<span class="badge badge-neutral">${U().escapeHtml(sr.title)}${p.episodeNumber ? ` • ح${p.episodeNumber}` : ''}</span>` : ''}
            </div>
            <select class="select input-sm" data-quick-stage="${p.id}" style="width:auto;padding:4px 8px;font-size:0.74rem;" aria-label="تغيير المرحلة">
              ${S().STAGES.map(st => `<option value="${st.id}" ${p.stage === st.id ? 'selected' : ''}>${U().escapeHtml(st.label)}</option>`).join('')}
            </select>
          </div>

          <h3 class="project-card-title">${U().escapeHtml(p.title)}</h3>

          <div class="project-meta">
            <span>${stats.words} كلمة (~${U().formatDurationAr(stats.durationSec)})</span>
            <span>•</span>
            <span>${(p.scenes || []).length} مشاهد</span>
            ${mediaStat ? `<span>•</span><span>${mediaStat.count} ملفات (${U().formatBytes(mediaStat.bytes)})</span>` : ''}
          </div>

          ${p.stage === 'scheduled' && hasYtVideoId ? `
            <div class="row-between yt-scheduled-footer" style="margin-top:9px;flex-wrap:wrap;gap:6px;">
              <span class="muted" style="font-size:0.74rem;">
                ${schedLabel ? `موعد النشر: ${U().escapeHtml(U().formatDateTimeAr(schedLabel))}` : `معرّف يوتيوب: ${U().escapeHtml(ytInfo.lastVideoId)}`}
              </span>
              <button type="button" class="btn btn-soft btn-xs" data-yt-edit-project="${p.id}">
                تعديل على يوتيوب
              </button>
            </div>
          ` : ''}

          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;"></div>
          </div>
        </article>
      `;
    };

    const renderQuickScheduledCard = (item) => {
      const timeText = item.publishAt || item.publishAtLocal;
      return `
        <article class="project-card quick-scheduled-card" data-quick-card="${item.id}" style="cursor:default;">
          <div class="row-between" style="margin-bottom:8px;flex-wrap:wrap;gap:6px;">
            <div class="row-wrap" style="gap:5px;">
              <span class="badge badge-quick-yt">رفع سريع</span>
              <span class="badge badge-stage" data-stage="scheduled">مجدول</span>
            </div>
            <button type="button" class="btn btn-danger btn-xs" data-del-quick-sch="${item.id}" title="إزالة السجل من القائمة">حذف السجل</button>
          </div>

          <div class="row" style="align-items:flex-start;gap:10px;">
            ${item.thumbnailDataUrl ? `
              <img src="${item.thumbnailDataUrl}" alt="${U().escapeHtml(item.title)}" class="quick-sched-thumb">
            ` : ''}
            <div style="flex:1;min-width:0;">
              <h3 class="project-card-title" style="margin-bottom:4px;">${U().escapeHtml(item.title)}</h3>
              ${timeText ? `<div class="muted" style="font-size:0.78rem;color:var(--accent);font-weight:700;">موعد النشر: ${U().escapeHtml(U().formatDateTimeAr(timeText))}</div>` : ''}
              ${item.videoId ? `<div class="muted" style="font-size:0.72rem;margin-top:2px;">YouTube ID: <code style="direction:ltr;">${U().escapeHtml(item.videoId)}</code></div>` : ''}
            </div>
          </div>

          ${item.description ? `<p class="muted" style="margin:8px 0 0;font-size:0.78rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${U().escapeHtml(item.description)}</p>` : ''}

          ${item.videoId ? `
            <div class="row" style="margin-top:10px;justify-content:flex-end;">
              <button type="button" class="btn btn-primary btn-xs" data-yt-edit-quick="${item.id}">
                تعديل على يوتيوب
              </button>
            </div>
          ` : ''}
        </article>
      `;
    };

    let listHtml = '';
    if (projFilterStage === 'scheduled') {
      const combined = [
        ...filtered.map(p => {
          const yt = (p.publishMeta && p.publishMeta.youtube) || {};
          const rawTime = yt.lastScheduledIso || yt.publishAtLocal || '';
          const ts = rawTime ? new Date(rawTime).getTime() : Number.MAX_SAFE_INTEGER;
          return { kind: 'project', sortTs: Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts, data: p };
        }),
        ...filteredQuickScheduled.map(q => {
          const rawTime = q.publishAt || q.publishAtLocal || '';
          const ts = rawTime ? new Date(rawTime).getTime() : Number.MAX_SAFE_INTEGER;
          return { kind: 'quick', sortTs: Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts, data: q };
        })
      ];
      combined.sort((a, b) => a.sortTs - b.sortTs);

      listHtml = combined.length === 0
        ? `<div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="4" width="20" height="16" rx="3"></rect><polygon points="10 9 15 12 10 15 10 9"></polygon></svg>
            <h3>لا توجد فيديوهات مجدولة حالياً</h3>
            <p>يمكنك جدولة فيديو من داخل أي مشروع أو عبر زر «رفع سريع ليوتيوب» بالأعلى.</p>
            <button type="button" class="btn btn-primary btn-sm" id="btn-empty-new-proj">+ إنشاء مشروع جديد</button>
          </div>`
        : combined.map(entry => entry.kind === 'quick' ? renderQuickScheduledCard(entry.data) : renderProjectCard(entry.data)).join('');
    } else {
      listHtml = filtered.length === 0
        ? `<div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="4" width="20" height="16" rx="3"></rect><polygon points="10 9 15 12 10 15 10 9"></polygon></svg>
            <h3>لا توجد مشاريع مطابقة</h3>
            <p>أنشئ مشروعك الأول واختر قالب ريلز أو حلقة طويلة لبدء الكتابة فوراً.</p>
            <button type="button" class="btn btn-primary btn-sm" id="btn-empty-new-proj">+ إنشاء مشروع جديد</button>
          </div>`
        : filtered.map(renderProjectCard).join('');
    }

    main.innerHTML = `
      <div class="section-header" style="margin-bottom:10px;">
        <div>
          <h2 class="section-title">المشاريع وخط الإنتاج</h2>
          <p class="section-subtitle">من الفكرة إلى النشر في مكان واحد</p>
        </div>
      </div>

      <div class="home-actions-grid" style="margin-bottom:12px;">
        <button type="button" class="btn btn-primary btn-sm btn-wrap" id="btn-new-project">
          + مشروع جديد
        </button>
        <button type="button" class="btn btn-yt-quick btn-sm btn-wrap" id="btn-quick-yt-upload">
          <span class="yt-icon-pill" style="width:22px;height:17px;font-size:0.62rem;" aria-hidden="true">▶</span>
          رفع سريع ليوتيوب
        </button>
      </div>

      <div class="pipeline-stats">
        <div class="stat-tile">
          <div class="stat-value">${allProjects.length}</div>
          <div class="stat-label">إجمالي المشاريع</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value" style="color:var(--accent);">${inProgressCount}</div>
          <div class="stat-label">قيد الإنتاج</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value" style="color:var(--success);">${publishedCount}</div>
          <div class="stat-label">تم النشر</div>
        </div>
      </div>

      <div class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <input type="search" class="input input-sm" id="proj-search-input" value="${U().escapeHtml(projSearch)}" placeholder="ابحث في المشاريع والسكريبتات...">
      </div>

      <!-- Filter by Type -->
      <div class="chip-rail" aria-label="فلترة حسب النوع">
        <button type="button" class="chip ${projFilterType === 'all' ? 'active' : ''}" data-proj-type="all">الكل</button>
        <button type="button" class="chip ${projFilterType === 'reel' ? 'active' : ''}" data-proj-type="reel">ريلز / شورتس</button>
        <button type="button" class="chip ${projFilterType === 'long' ? 'active' : ''}" data-proj-type="long">فيديو طويل / حلقة</button>
      </div>

      <!-- Filter by Stage -->
      <div class="chip-rail" aria-label="فلترة حسب المرحلة">
        <button type="button" class="chip ${projFilterStage === 'all' ? 'active' : ''}" data-proj-stage="all">
          كل المراحل <span class="chip-count">${allProjects.filter(p => projFilterType === 'all' || p.type === projFilterType).length}</span>
        </button>
        ${S().STAGES.map(st => `
          <button type="button" class="chip ${projFilterStage === st.id ? 'active' : ''}" data-proj-stage="${st.id}">
            ${U().escapeHtml(st.label)} <span class="chip-count">${stageCounts[st.id] || 0}</span>
          </button>
        `).join('')}
      </div>

      <div class="stack-md" id="projects-list">
        ${listHtml}
      </div>
    `;

    document.getElementById('btn-new-project').addEventListener('click', () => openNewProjectModal());
    document.getElementById('btn-quick-yt-upload').addEventListener('click', () => openQuickYouTubeModal());
    const emptyBtn = document.getElementById('btn-empty-new-proj');
    if (emptyBtn) emptyBtn.addEventListener('click', () => openNewProjectModal());

    const searchInp = document.getElementById('proj-search-input');
    searchInp.addEventListener('input', () => {
      projSearch = searchInp.value;
      renderProjects(main);
      const nextInp = document.getElementById('proj-search-input');
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length);
      }
    });

    main.querySelectorAll('[data-proj-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        projFilterType = btn.dataset.projType;
        renderProjects(main);
      });
    });

    main.querySelectorAll('[data-proj-stage]').forEach(btn => {
      btn.addEventListener('click', () => {
        projFilterStage = btn.dataset.projStage;
        renderProjects(main);
      });
    });

    main.querySelectorAll('[data-quick-stage]').forEach(sel => {
      sel.addEventListener('click', (e) => e.stopPropagation());
      sel.addEventListener('change', (e) => {
        e.stopPropagation();
        S().updateProject(sel.dataset.quickStage, { stage: sel.value });
        U().toast('تم تحديث المرحلة', 'success');
        renderProjects(main);
      });
    });

    main.querySelectorAll('[data-yt-edit-project]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openEditYouTubeModal({ sourceType: 'project', id: btn.dataset.ytEditProject, main });
      });
    });

    main.querySelectorAll('[data-yt-edit-quick]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openEditYouTubeModal({ sourceType: 'quick', id: btn.dataset.ytEditQuick, main });
      });
    });

    main.querySelectorAll('[data-del-quick-sch]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!confirm('سيتم إزالة هذا السجل من قائمة المجدول محلياً فقط (لن يُحذف الفيديو من يوتيوب). متابعة؟')) return;
        S().deleteQuickScheduled(btn.dataset.delQuickSch);
        U().toast('تم حذف السجل من القائمة', 'info');
        renderProjects(main);
      });
    });

    main.querySelectorAll('[data-open-project]').forEach(card => {
      card.addEventListener('click', () => {
        window.OswaApp.openWorkspace(card.dataset.openProject);
      });
    });
  }

  function openNewProjectModal(presetSeriesId = '') {
    const state = S().getState();
    let defaultEp = '';
    if (presetSeriesId) {
      defaultEp = state.projects.filter(p => p.seriesId === presetSeriesId).length + 1;
    }

    const html = `
      <form id="form-new-project" class="stack-md">
        <div class="form-group">
          <label class="form-label" for="np-title">عنوان المشروع</label>
          <input type="text" class="input" id="np-title" required placeholder="مثلاً: كيف تحافظ على تركيزك في الصباح؟">
        </div>

        <div class="form-group">
          <label class="form-label" for="np-type">نوع المحتوى</label>
          <select class="select" id="np-type">
            <option value="reel">ريلز / شورتس (~60 ثانية)</option>
            <option value="long" ${presetSeriesId ? 'selected' : ''}>فيديو طويل / حلقة (3 - 5 دقائق)</option>
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="np-stage">المرحلة الحالية</label>
          <select class="select" id="np-stage">
            ${S().STAGES.map(st => `<option value="${st.id}" ${st.id === 'script' ? 'selected' : ''}>${U().escapeHtml(st.label)}</option>`).join('')}
          </select>
        </div>

        <div class="row" style="gap:8px;">
          <div class="form-group" style="flex:2;">
            <label class="form-label" for="np-series">السلسلة (اختياري)</label>
            <select class="select" id="np-series">
              <option value="">بدون سلسلة</option>
              ${state.series.map(sr => `<option value="${sr.id}" ${presetSeriesId === sr.id ? 'selected' : ''}>${U().escapeHtml(sr.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="flex:1;">
            <label class="form-label" for="np-ep">رقم الحلقة</label>
            <input type="number" min="1" class="input" id="np-ep" value="${defaultEp}" placeholder="1">
          </div>
        </div>

        <label class="row" style="cursor:pointer;">
          <input type="checkbox" id="np-template" checked style="width:18px;height:18px;accent-color:var(--accent);">
          <span style="font-size:0.86rem;font-weight:600;">تجهيز السكريبت بقالب احترافي جاهز</span>
        </label>

        <button type="submit" class="btn btn-primary btn-block">إنشاء المشروع وفتح مساحة العمل</button>
      </form>
    `;

    openModal('مشروع جديد', html, (body) => {
      const form = body.querySelector('#form-new-project');
      const titleInput = body.querySelector('#np-title');
      setTimeout(() => titleInput.focus(), 50);

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = titleInput.value.trim();
        if (!title) return;
        const proj = S().addProject({
          title,
          type: body.querySelector('#np-type').value,
          stage: body.querySelector('#np-stage').value,
          seriesId: body.querySelector('#np-series').value,
          episodeNumber: body.querySelector('#np-ep').value,
          useTemplate: body.querySelector('#np-template').checked
        });
        closeModal();
        U().toast('تم إنشاء المشروع بنجاح', 'success');
        window.OswaApp.openWorkspace(proj.id);
      });
    });
  }

  /* ========================================================================
     2. IDEAS BANK (بنك الأفكار — التقاط سريع)
     ======================================================================== */
  function renderIdeas(main) {
    const state = S().getState();
    const seriesMap = new Map(state.series.map(sr => [sr.id, sr]));

    const filtered = state.ideas.filter(idea => {
      if (ideaFilterType !== 'all' && idea.type !== ideaFilterType) return false;
      if (ideaSearch.trim()) {
        const q = ideaSearch.trim().toLowerCase();
        if (!`${idea.title} ${idea.notes}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    main.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">بنك الأفكار</h2>
          <p class="section-subtitle">التقط أفكارك بسرعة وحوّلها لمشاريع بضغطة زر</p>
        </div>
      </div>

      <!-- Quick Capture Card -->
      <form class="card stack-sm" id="form-quick-idea" style="margin-bottom:14px;">
        <strong style="font-size:0.9rem;color:var(--accent);">التقاط سريع لفكرة جديدة</strong>
        <input type="text" class="input" id="qi-title" required placeholder="اكتب الفكرة في جملة سريعة...">
        <div class="row-wrap">
          <select class="select input-sm" id="qi-type" style="flex:1;min-width:120px;">
            <option value="reel">ريلز / شورتس</option>
            <option value="long">فيديو طويل / حلقة</option>
          </select>
          <select class="select input-sm" id="qi-series" style="flex:1;min-width:130px;">
            <option value="">بدون سلسلة</option>
            ${state.series.map(sr => `<option value="${sr.id}">${U().escapeHtml(sr.title)}</option>`).join('')}
          </select>
        </div>
        <textarea class="textarea" id="qi-notes" style="min-height:66px;" placeholder="ملاحظات أولية أو زاوية المعالجة (اختياري)..."></textarea>
        <button type="submit" class="btn btn-primary btn-block" id="btn-save-idea">حفظ الفكرة في البنك</button>
      </form>

      <div class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <input type="search" class="input input-sm" id="idea-search-input" value="${U().escapeHtml(ideaSearch)}" placeholder="بحث في الأفكار...">
      </div>

      <div class="chip-rail">
        <button type="button" class="chip ${ideaFilterType === 'all' ? 'active' : ''}" data-idea-type="all">الكل (${state.ideas.length})</button>
        <button type="button" class="chip ${ideaFilterType === 'reel' ? 'active' : ''}" data-idea-type="reel">ريلز</button>
        <button type="button" class="chip ${ideaFilterType === 'long' ? 'active' : ''}" data-idea-type="long">حلقات طويلة</button>
      </div>

      <div class="stack-sm">
        ${filtered.length === 0
          ? `<div class="empty-state">
              <h3>لا توجد أفكار محفوظة حالياً</h3>
              <p>استخدم نموذج الالتقاط السريع بالأعلى لحفظ أي فكرة تخطر ببالك فوراً.</p>
            </div>`
          : filtered.map(idea => {
              const sr = idea.seriesId ? seriesMap.get(idea.seriesId) : null;
              return `
                <article class="card">
                  <div class="row-between" style="margin-bottom:6px;flex-wrap:wrap;">
                    <div class="row-wrap" style="gap:5px;">
                      <span class="badge ${idea.type === 'long' ? 'badge-long' : 'badge-reel'}">${idea.type === 'long' ? 'حلقة طويلة' : 'ريلز'}</span>
                      ${sr ? `<span class="badge badge-neutral">${U().escapeHtml(sr.title)}</span>` : ''}
                    </div>
                    <span class="muted" style="font-size:0.72rem;">${U().formatDateAr(idea.createdAt)}</span>
                  </div>
                  <h3 style="margin:0 0 6px;font-size:1rem;font-weight:800;">${U().escapeHtml(idea.title)}</h3>
                  ${idea.notes ? `<p class="muted" style="margin:0 0 10px;white-space:pre-wrap;">${U().escapeHtml(idea.notes)}</p>` : ''}
                  <div class="row-between" style="margin-top:8px;">
                    <button type="button" class="btn btn-primary btn-sm" data-convert-idea="${idea.id}">
                      ابدأ السكريبت ←
                    </button>
                    <div class="row">
                      <button type="button" class="btn btn-secondary btn-xs" data-edit-idea="${idea.id}">تعديل</button>
                      <button type="button" class="btn btn-danger btn-xs" data-del-idea="${idea.id}">حذف</button>
                    </div>
                  </div>
                </article>
              `;
            }).join('')
        }
      </div>
    `;

    document.getElementById('form-quick-idea').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('qi-title').value.trim();
      if (!title) return;
      S().addIdea({
        title,
        type: document.getElementById('qi-type').value,
        seriesId: document.getElementById('qi-series').value,
        notes: document.getElementById('qi-notes').value
      });
      U().toast('تم حفظ الفكرة في البنك', 'success');
      renderIdeas(main);
    });

    const sInp = document.getElementById('idea-search-input');
    sInp.addEventListener('input', () => {
      ideaSearch = sInp.value;
      renderIdeas(main);
      const next = document.getElementById('idea-search-input');
      if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    });

    main.querySelectorAll('[data-idea-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        ideaFilterType = btn.dataset.ideaType;
        renderIdeas(main);
      });
    });

    main.querySelectorAll('[data-convert-idea]').forEach(btn => {
      btn.addEventListener('click', () => {
        const proj = S().convertIdeaToProject(btn.dataset.convertIdea);
        if (proj) {
          U().toast('تم تحويل الفكرة لمشروع في مرحلة «سكريبت»!', 'success');
          window.OswaApp.openWorkspace(proj.id, 'script');
        }
      });
    });

    main.querySelectorAll('[data-edit-idea]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idea = S().getState().ideas.find(i => i.id === btn.dataset.editIdea);
        if (idea) openEditIdeaModal(idea, main);
      });
    });

    main.querySelectorAll('[data-del-idea]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!confirm('هل تريد حذف هذه الفكرة؟')) return;
        S().deleteIdea(btn.dataset.delIdea);
        U().toast('تم حذف الفكرة', 'info');
        renderIdeas(main);
      });
    });
  }

  function openEditIdeaModal(idea, main) {
    const state = S().getState();
    openModal('تعديل الفكرة', `
      <form id="form-edit-idea" class="stack-md">
        <div class="form-group">
          <label class="form-label" for="ei-title">عنوان الفكرة</label>
          <input type="text" class="input" id="ei-title" required value="${U().escapeHtml(idea.title)}">
        </div>
        <div class="form-group">
          <label class="form-label" for="ei-type">النوع</label>
          <select class="select" id="ei-type">
            <option value="reel" ${idea.type === 'reel' ? 'selected' : ''}>ريلز / شورتس</option>
            <option value="long" ${idea.type === 'long' ? 'selected' : ''}>فيديو طويل / حلقة</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="ei-series">السلسلة</label>
          <select class="select" id="ei-series">
            <option value="">بدون سلسلة</option>
            ${state.series.map(sr => `<option value="${sr.id}" ${idea.seriesId === sr.id ? 'selected' : ''}>${U().escapeHtml(sr.title)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="ei-notes">الملاحظات</label>
          <textarea class="textarea" id="ei-notes">${U().escapeHtml(idea.notes)}</textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-block">حفظ التعديلات</button>
      </form>
    `, (body) => {
      body.querySelector('#form-edit-idea').addEventListener('submit', (e) => {
        e.preventDefault();
        S().updateIdea(idea.id, {
          title: body.querySelector('#ei-title').value.trim(),
          type: body.querySelector('#ei-type').value,
          seriesId: body.querySelector('#ei-series').value,
          notes: body.querySelector('#ei-notes').value.trim()
        });
        closeModal();
        U().toast('تم تحديث الفكرة', 'success');
        renderIdeas(main);
      });
    });
  }

  /* ========================================================================
     QUICK UPLOAD TO YOUTUBE MODAL (الرفع السريع ليوتيوب بدون إنشاء مشروع)
     ======================================================================== */
  function openQuickYouTubeModal() {
    const YT = window.OswaYouTube;
    let selectedVideoFile = null;
    let selectedThumbFile = null;
    let thumbPreviewUrl = '';
    let titleManuallyEdited = false;
    let uploadMode = 'schedule'; // 'schedule' | 'direct'
    let directPrivacy = 'unlisted'; // 'unlisted' | 'private'

    function revokeThumbUrl() {
      if (thumbPreviewUrl) {
        try { URL.revokeObjectURL(thumbPreviewUrl); } catch (_) {}
        thumbPreviewUrl = '';
      }
    }

    function stripExtension(filename) {
      return String(filename || '').replace(/\.[^/.]+$/, '').trim();
    }

    const defaultScheduleVal = YT ? YT.defaultFutureDatetimeLocal() : '';

    openModal('رفع سريع ليوتيوب', `
      <div class="stack-md" id="qyt-modal-wrap">
        <!-- Connection Status & Inline Re-Auth -->
        <div id="qyt-auth-banner"></div>

        <!-- Success Result Banner -->
        <div id="qyt-success-banner" hidden></div>

        <!-- Video File Picker (Memory only, never stored in IndexedDB) -->
        <div class="form-group">
          <label class="form-label">1. ملف الفيديو الجاهز</label>
          <div id="qyt-video-slot">
            <label class="upload-drop" style="padding:13px;margin-bottom:0;">
              <input type="file" id="qyt-video-input" accept="video/*">
              <strong style="font-size:0.86rem;">اختر ملف الفيديو الجاهز للرفع</strong>
              <span class="muted" style="font-size:0.73rem;">يُرفع مباشرة إلى يوتيوب دون تخزينه في مساحة التطبيق</span>
            </label>
          </div>
        </div>

        <!-- Optional Thumbnail Picker -->
        <div class="form-group">
          <label class="form-label">2. الصورة المصغرة (اختياري)</label>
          <div id="qyt-thumb-slot">
            <label class="upload-drop" style="padding:11px;margin-bottom:0;">
              <input type="file" id="qyt-thumb-input" accept="image/jpeg,image/png,image/webp,image/*">
              <strong style="font-size:0.84rem;">اختر صورة مصغرة (Thumbnail)</strong>
              <span class="muted" style="font-size:0.72rem;">تُرفع تلقائياً فور اكتمال رفع الفيديو</span>
            </label>
          </div>
        </div>

        <!-- Title -->
        <div class="form-group">
          <label class="form-label" for="qyt-title">عنوان الفيديو</label>
          <input type="text" class="input input-sm" id="qyt-title" maxlength="100" placeholder="يُملأ تلقائياً باسم ملف الفيديو ويمكن تعديله...">
        </div>

        <!-- Description & Hashtags -->
        <div class="form-group">
          <label class="form-label" for="qyt-desc">الوصف والهاشتاجات (اختياري)</label>
          <textarea class="textarea" id="qyt-desc" style="min-height:84px;" placeholder="اكتب وصف الفيديو والهاشتاجات هنا..."></textarea>
        </div>

        <!-- Publish / Schedule Mode -->
        <div class="form-group">
          <label class="form-label">طريقة النشر على يوتيوب</label>
          <div class="segmented-tabs" style="margin-bottom:8px;">
            <button type="button" class="seg-tab inline active" id="qyt-mode-schedule">جدولة في موعد محدد</button>
            <button type="button" class="seg-tab inline" id="qyt-mode-direct">غير مدرج / خاص</button>
          </div>

          <div id="qyt-schedule-box" class="form-group">
            <label class="form-label" for="qyt-publish-at">
              <span>تاريخ ووقت النشر المجدول</span>
              <span class="form-hint">خاص تلقائياً حتى موعد النشر</span>
            </label>
            <input type="datetime-local" class="input input-sm input-ltr" id="qyt-publish-at" value="${U().escapeHtml(defaultScheduleVal)}">
          </div>

          <div id="qyt-direct-box" class="form-group" hidden>
            <label class="form-label" for="qyt-privacy-select">خصوصية الفيديو للمراجعة قبل النشر</label>
            <select class="select input-sm" id="qyt-privacy-select">
              <option value="unlisted" selected>غير مدرج (Unlisted) — يراه من لديه الرابط فقط</option>
              <option value="private">خاص (Private) — لك وحدك للمراجعة</option>
            </select>
          </div>
        </div>

        <!-- Progress Bar -->
        <div id="qyt-progress-wrap" hidden>
          <div class="row-between" style="font-size:0.78rem;margin-bottom:4px;">
            <span id="qyt-progress-stage">جاري التجهيز...</span>
            <strong id="qyt-progress-pct" style="color:var(--accent);">0%</strong>
          </div>
          <div class="progress-track" style="margin-top:0;height:8px;">
            <div class="progress-fill" id="qyt-progress-fill" style="width:0%;"></div>
          </div>
        </div>

        <!-- Submit Button -->
        <button type="button" class="btn btn-primary btn-block btn-wrap" id="qyt-btn-submit" disabled style="opacity:0.55;cursor:not-allowed;">
          رفع وجدولة الآن
        </button>
      </div>
    `, (body) => {
      const authBanner = body.querySelector('#qyt-auth-banner');
      const successBanner = body.querySelector('#qyt-success-banner');
      const videoSlot = body.querySelector('#qyt-video-slot');
      const thumbSlot = body.querySelector('#qyt-thumb-slot');
      const titleInput = body.querySelector('#qyt-title');
      const descInput = body.querySelector('#qyt-desc');
      const modeSchedBtn = body.querySelector('#qyt-mode-schedule');
      const modeDirectBtn = body.querySelector('#qyt-mode-direct');
      const scheduleBox = body.querySelector('#qyt-schedule-box');
      const directBox = body.querySelector('#qyt-direct-box');
      const publishAtInput = body.querySelector('#qyt-publish-at');
      const privacySelect = body.querySelector('#qyt-privacy-select');
      const progWrap = body.querySelector('#qyt-progress-wrap');
      const progStage = body.querySelector('#qyt-progress-stage');
      const progPct = body.querySelector('#qyt-progress-pct');
      const progFill = body.querySelector('#qyt-progress-fill');
      const submitBtn = body.querySelector('#qyt-btn-submit');

      function updateSubmitState(isUploading = false) {
        const online = YT ? YT.isOnline() : navigator.onLine !== false;
        const clientId = YT ? YT.getClientId() : '';
        const canSubmit = !isUploading && online && Boolean(clientId) && Boolean(selectedVideoFile);
        submitBtn.disabled = !canSubmit;
        submitBtn.style.opacity = canSubmit ? '' : '0.55';
        submitBtn.style.cursor = canSubmit ? '' : 'not-allowed';
        if (!isUploading) {
          submitBtn.textContent = uploadMode === 'schedule' ? 'رفع وجدولة الآن' : 'رفع الفيديو الآن';
        }
      }

      function renderAuthBanner() {
        const online = YT ? YT.isOnline() : navigator.onLine !== false;
        const clientId = YT ? YT.getClientId() : '';
        const signedIn = YT ? YT.isSignedIn() : false;

        if (!online) {
          authBanner.innerHTML = `
            <div class="yt-notice-box" id="qyt-offline-notice" style="margin-bottom:0;">
              <strong>أنت غير متصل بالإنترنت حالياً:</strong> يتطلب الرفع إلى يوتيوب اتصالاً بالشبكة، ويمكنك الاستمرار في استخدام باقي التطبيق أوفلاين كالمعتاد.
            </div>
          `;
        } else if (!clientId) {
          authBanner.innerHTML = `
            <div class="yt-notice-box" id="qyt-no-client-notice" style="margin-bottom:0;">
              <div style="margin-bottom:8px;">لم يتم حفظ <strong>Google OAuth Client ID</strong> بعد. أضفه من الإعدادات لتفعيل الرفع السريع.</div>
              <button type="button" class="btn btn-soft btn-xs" id="qyt-go-settings">فتح إعدادات ربط يوتيوب</button>
            </div>
          `;
          authBanner.querySelector('#qyt-go-settings').addEventListener('click', () => openSettingsModal());
        } else if (!signedIn) {
          authBanner.innerHTML = `
            <div class="yt-notice-box" id="qyt-reauth-notice" style="margin-bottom:0;">
              <div class="row-between" style="flex-wrap:wrap;gap:8px;">
                <span>جلسة يوتيوب غير متصلة أو منتهية حالياً.</span>
                <button type="button" class="btn btn-primary btn-xs" id="qyt-btn-signin">تجديد الدخول بحساب يوتيوب</button>
              </div>
            </div>
          `;
          const btn = authBanner.querySelector('#qyt-btn-signin');
          btn.addEventListener('click', async () => {
            try {
              btn.disabled = true;
              btn.textContent = 'جاري الدخول...';
              await YT.signIn(clientId, 'consent');
              U().toast('تم تجديد الدخول بحساب يوتيوب بنجاح!', 'success');
              renderAuthBanner();
              updateSubmitState();
            } catch (err) {
              btn.disabled = false;
              btn.textContent = 'تجديد الدخول بحساب يوتيوب';
              U().toast(err.message || 'تعذّر تسجيل الدخول بحساب يوتيوب', 'error');
            }
          });
        } else {
          authBanner.innerHTML = `
            <div class="row-between" style="padding:8px 11px;border-radius:10px;background:var(--success-soft);border:1px solid rgba(27,135,88,0.28);">
              <span style="font-size:0.8rem;font-weight:700;color:var(--success);">✓ حساب يوتيوب متصل وجاهز للرفع</span>
              <button type="button" class="btn btn-secondary btn-xs" id="qyt-btn-reauth-alt">تجديد الجلسة</button>
            </div>
          `;
          authBanner.querySelector('#qyt-btn-reauth-alt').addEventListener('click', async () => {
            try {
              await YT.signIn(clientId, 'consent');
              U().toast('تم تجديد جلسة يوتيوب بنجاح', 'success');
            } catch (err) {
              U().toast(err.message || 'تعذّر تجديد الجلسة', 'error');
            }
          });
        }
      }

      function renderVideoSlot() {
        if (selectedVideoFile) {
          videoSlot.innerHTML = `
            <div class="yt-file-pill" id="qyt-video-selected">
              <div style="min-width:0;flex:1;">
                <div class="media-filename">${U().escapeHtml(selectedVideoFile.name)}</div>
                <span class="muted" style="font-size:0.72rem;">${U().formatBytes(selectedVideoFile.size)} • جاهز للرفع المباشر</span>
              </div>
              <button type="button" class="btn btn-danger btn-xs" id="qyt-video-clear">تغيير</button>
            </div>
          `;
          videoSlot.querySelector('#qyt-video-clear').addEventListener('click', () => {
            selectedVideoFile = null;
            renderVideoSlot();
            updateSubmitState();
          });
        } else {
          videoSlot.innerHTML = `
            <label class="upload-drop" style="padding:13px;margin-bottom:0;">
              <input type="file" id="qyt-video-input" accept="video/*">
              <strong style="font-size:0.86rem;">اختر ملف الفيديو الجاهز للرفع</strong>
              <span class="muted" style="font-size:0.73rem;">يُرفع مباشرة إلى يوتيوب دون تخزينه في مساحة التطبيق</span>
            </label>
          `;
          videoSlot.querySelector('#qyt-video-input').addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            selectedVideoFile = file;
            if (!titleManuallyEdited || !titleInput.value.trim()) {
              titleInput.value = stripExtension(file.name);
            }
            renderVideoSlot();
            updateSubmitState();
          });
        }
      }

      function renderThumbSlot() {
        if (selectedThumbFile) {
          revokeThumbUrl();
          thumbPreviewUrl = URL.createObjectURL(selectedThumbFile);
          thumbSlot.innerHTML = `
            <div class="yt-file-pill" id="qyt-thumb-selected">
              <img src="${thumbPreviewUrl}" alt="Thumbnail" style="width:68px;height:38px;object-fit:cover;border-radius:6px;flex-shrink:0;">
              <div style="min-width:0;flex:1;">
                <div class="media-filename">${U().escapeHtml(selectedThumbFile.name)}</div>
                <span class="muted" style="font-size:0.72rem;">${U().formatBytes(selectedThumbFile.size)}</span>
              </div>
              <button type="button" class="btn btn-danger btn-xs" id="qyt-thumb-clear">حذف</button>
            </div>
          `;
          thumbSlot.querySelector('#qyt-thumb-clear').addEventListener('click', () => {
            selectedThumbFile = null;
            revokeThumbUrl();
            renderThumbSlot();
          });
        } else {
          thumbSlot.innerHTML = `
            <label class="upload-drop" style="padding:11px;margin-bottom:0;">
              <input type="file" id="qyt-thumb-input" accept="image/jpeg,image/png,image/webp,image/*">
              <strong style="font-size:0.84rem;">اختر صورة مصغرة (Thumbnail)</strong>
              <span class="muted" style="font-size:0.72rem;">تُرفع تلقائياً فور اكتمال رفع الفيديو</span>
            </label>
          `;
          thumbSlot.querySelector('#qyt-thumb-input').addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            selectedThumbFile = file;
            renderThumbSlot();
          });
        }
      }

      titleInput.addEventListener('input', () => {
        titleManuallyEdited = titleInput.value.trim().length > 0;
      });

      modeSchedBtn.addEventListener('click', () => {
        uploadMode = 'schedule';
        modeSchedBtn.classList.add('active');
        modeDirectBtn.classList.remove('active');
        scheduleBox.hidden = false;
        directBox.hidden = true;
        updateSubmitState();
      });

      modeDirectBtn.addEventListener('click', () => {
        uploadMode = 'direct';
        modeDirectBtn.classList.add('active');
        modeSchedBtn.classList.remove('active');
        scheduleBox.hidden = true;
        directBox.hidden = false;
        updateSubmitState();
      });

      privacySelect.addEventListener('change', () => {
        directPrivacy = privacySelect.value === 'private' ? 'private' : 'unlisted';
      });

      submitBtn.addEventListener('click', async () => {
        if (!YT || !selectedVideoFile) return;
        const title = titleInput.value.trim();
        if (!title) {
          U().toast('يرجى كتابة عنوان الفيديو أولاً', 'error');
          titleInput.focus();
          return;
        }
        const description = descInput.value;
        const publishAtLocal = publishAtInput.value;
        const effectiveMode = uploadMode === 'schedule' ? 'schedule' : directPrivacy;

        successBanner.hidden = true;
        progWrap.hidden = false;
        updateSubmitState(true);
        submitBtn.textContent = 'جاري الرفع...';

        try {
          const result = await YT.uploadAndSchedule({
            videoBlob: selectedVideoFile,
            thumbBlob: selectedThumbFile,
            title,
            description,
            publishAtLocal,
            mode: effectiveMode,
            onStage: (msg) => { progStage.textContent = msg; },
            onProgress: (pct) => {
              progPct.textContent = `${pct}%`;
              progFill.style.width = `${pct}%`;
            }
          });

          // Capture lightweight compressed thumbnail preview before clearing memory (never store heavy video in IndexedDB)
          const isSched = effectiveMode === 'schedule';
          const thumbDataUrl = isSched && selectedThumbFile
            ? await U().compressImageToDataUrl(selectedThumbFile, 320, 0.72)
            : '';

          // Clear file references from memory (never persisted in IndexedDB)
          selectedVideoFile = null;
          selectedThumbFile = null;
          revokeThumbUrl();
          renderVideoSlot();
          renderThumbSlot();
          renderAuthBanner();

          // Record lightweight scheduled entry in localStorage for Scheduled tab (مجدول)
          if (isSched) {
            S().addQuickScheduled({
              videoId: result.videoId,
              title,
              description,
              publishAt: result.publishAtIso,
              publishAtLocal,
              thumbnailDataUrl: thumbDataUrl
            });
            const mainEl = document.getElementById('app-main');
            if (mainEl && window.OswaApp && window.OswaApp.getCurrentSection() === 'projects' && !mainEl.classList.contains('workspace-open')) {
              renderProjects(mainEl);
            }
          }

          // Lightweight Publishing Schedule integration (no full project created)
          const datePart = isSched && publishAtLocal ? publishAtLocal.slice(0, 10) : U().todayIso();
          const timePart = isSched && publishAtLocal && publishAtLocal.length >= 16 ? publishAtLocal.slice(11, 16) : '';
          const privacyAr = effectiveMode === 'unlisted' ? 'غير مدرج للمراجعة' : 'خاص للمراجعة';
          const noteText = isSched
            ? `رفع سريع ومجدول على يوتيوب${timePart ? ` الساعة ${timePart}` : ''}${result.videoId ? ` (ID: ${result.videoId})` : ''}`
            : `رفع سريع على يوتيوب (${privacyAr})${result.videoId ? ` (ID: ${result.videoId})` : ''}`;

          S().addScheduleItem({
            date: datePart,
            projectId: '',
            title,
            platforms: ['youtube'],
            status: 'planned',
            notes: noteText
          });

          successBanner.hidden = false;
          successBanner.innerHTML = `
            <div class="yt-success-box stack-sm">
              <div>
                ${isSched ? 'تم رفع الفيديو وجدولته على يوتيوب بنجاح!' : `تم رفع الفيديو على يوتيوب (${privacyAr}) بنجاح!`}
                ${result.videoId ? `<br><span style="font-weight:500;">معرّف الفيديو: <code style="direction:ltr;">${U().escapeHtml(result.videoId)}</code></span>` : ''}
              </div>
              <div class="row-wrap">
                <button type="button" class="btn btn-secondary btn-xs" id="qyt-open-schedule">عرض في جدول النشر</button>
                <button type="button" class="btn btn-soft btn-xs" id="qyt-done-close">إغلاق</button>
              </div>
            </div>
          `;
          successBanner.querySelector('#qyt-open-schedule').addEventListener('click', () => {
            selectedDateIso = datePart;
            const dObj = new Date(`${datePart}T12:00:00`);
            if (!Number.isNaN(dObj.getTime())) {
              calYear = dObj.getFullYear();
              calMonth = dObj.getMonth();
            }
            closeModal();
            window.OswaApp.navigate('schedule');
          });
          successBanner.querySelector('#qyt-done-close').addEventListener('click', closeModal);

          if (result.thumbnailWarning) {
            U().toast(result.thumbnailWarning, 'info');
          } else {
            U().toast(isSched ? 'تم الرفع والجدولة وإضافته لقائمة «مجدول» وجدول النشر!' : 'تم الرفع وإضافته لجدول النشر!', 'success');
          }
          updateSubmitState(false);
        } catch (err) {
          progStage.textContent = err.message || 'تعذّر الرفع إلى يوتيوب';
          U().toast(err.message || 'تعذّر الرفع إلى يوتيوب', 'error');
          renderAuthBanner();
          updateSubmitState(false);
        }
      });

      renderAuthBanner();
      renderVideoSlot();
      renderThumbSlot();
      updateSubmitState();
    }, () => {
      revokeThumbUrl();
      selectedVideoFile = null;
      selectedThumbFile = null;
    });
  }

  /* ========================================================================
     EDIT ON YOUTUBE MODAL (تعديل بيانات فيديو مجدول على يوتيوب مباشرة)
     ======================================================================== */
  function openEditYouTubeModal({ sourceType, id, main }) {
    const YT = window.OswaYouTube;
    const state = S().getState();
    let videoId = '';
    let initialTitle = '';
    let initialDesc = '';
    let initialPublishLocal = '';
    let existingThumbUrl = '';

    if (sourceType === 'quick') {
      const rec = (state.quickScheduled || []).find(q => q.id === id);
      if (!rec || !rec.videoId) return;
      videoId = rec.videoId;
      initialTitle = rec.title || '';
      initialDesc = rec.description || '';
      initialPublishLocal = rec.publishAtLocal || U().isoToDatetimeLocal(rec.publishAt);
      existingThumbUrl = rec.thumbnailDataUrl || '';
    } else {
      const proj = S().getProject(id);
      const yt = (proj && proj.publishMeta && proj.publishMeta.youtube) || {};
      if (!proj || !yt.lastVideoId) return;
      videoId = yt.lastVideoId;
      initialTitle = yt.title || (proj.publishMeta && proj.publishMeta.titles && proj.publishMeta.titles[0]) || proj.title || '';
      initialDesc = yt.description || (proj.publishMeta && proj.publishMeta.description) || '';
      initialPublishLocal = yt.publishAtLocal || U().isoToDatetimeLocal(yt.lastScheduledIso);
      existingThumbUrl = yt.thumbnailDataUrl || '';
    }

    let newThumbFile = null;
    let newThumbObjectUrl = '';

    function revokeNewThumbUrl() {
      if (newThumbObjectUrl) {
        try { URL.revokeObjectURL(newThumbObjectUrl); } catch (_) {}
        newThumbObjectUrl = '';
      }
    }

    openModal('تعديل على يوتيوب', `
      <div class="stack-md" id="eyt-modal-wrap">
        <div class="row-between" style="flex-wrap:wrap;gap:6px;">
          <span class="badge ${sourceType === 'quick' ? 'badge-quick-yt' : 'badge-reel'}">
            ${sourceType === 'quick' ? 'رفع سريع' : 'مشروع مجدول'}
          </span>
          <span class="muted" style="font-size:0.75rem;">معرّف الفيديو: <code style="direction:ltr;">${U().escapeHtml(videoId)}</code></span>
        </div>

        <div id="eyt-auth-banner"></div>

        <div class="form-group">
          <label class="form-label" for="eyt-title">عنوان الفيديو</label>
          <input type="text" class="input input-sm" id="eyt-title" maxlength="100" value="${U().escapeHtml(initialTitle)}" placeholder="عنوان الفيديو على يوتيوب...">
        </div>

        <div class="form-group">
          <label class="form-label" for="eyt-desc">الوصف والهاشتاجات</label>
          <textarea class="textarea" id="eyt-desc" style="min-height:96px;" placeholder="وصف الفيديو والهاشتاجات...">${U().escapeHtml(initialDesc)}</textarea>
        </div>

        <div class="form-group">
          <label class="form-label">الصورة المصغرة (Thumbnail)</label>
          <div id="eyt-thumb-slot"></div>
        </div>

        <div class="form-group">
          <label class="form-label" for="eyt-publish-at">
            <span>تاريخ ووقت الجدولة</span>
            <span class="form-hint">يبقى خاصاً حتى موعد النشر</span>
          </label>
          <input type="datetime-local" class="input input-sm input-ltr" id="eyt-publish-at" value="${U().escapeHtml(initialPublishLocal)}">
        </div>

        <div id="eyt-status-line" class="muted" style="font-size:0.8rem;text-align:center;" hidden></div>

        <button type="button" class="btn btn-primary btn-block btn-wrap" id="eyt-btn-save">
          حفظ التعديلات على يوتيوب
        </button>
      </div>
    `, (body) => {
      const authBanner = body.querySelector('#eyt-auth-banner');
      const thumbSlot = body.querySelector('#eyt-thumb-slot');
      const titleInput = body.querySelector('#eyt-title');
      const descInput = body.querySelector('#eyt-desc');
      const publishInput = body.querySelector('#eyt-publish-at');
      const statusLine = body.querySelector('#eyt-status-line');
      const saveBtn = body.querySelector('#eyt-btn-save');

      function updateSaveBtnState(saving = false) {
        const online = YT ? YT.isOnline() : navigator.onLine !== false;
        const clientId = YT ? YT.getClientId() : '';
        const canSave = !saving && online && Boolean(clientId);
        saveBtn.disabled = !canSave;
        saveBtn.style.opacity = canSave ? '' : '0.55';
        saveBtn.style.cursor = canSave ? '' : 'not-allowed';
        if (!saving) saveBtn.textContent = 'حفظ التعديلات على يوتيوب';
      }

      function renderAuthBanner() {
        const online = YT ? YT.isOnline() : navigator.onLine !== false;
        const clientId = YT ? YT.getClientId() : '';
        const signedIn = YT ? YT.isSignedIn() : false;

        if (!online) {
          authBanner.innerHTML = `
            <div class="yt-notice-box" id="eyt-offline-notice" style="margin-bottom:0;">
              <strong>وضع أوفلاين:</strong> يلزم اتصال بالإنترنت لحفظ التعديلات على يوتيوب.
            </div>
          `;
        } else if (!clientId) {
          authBanner.innerHTML = `
            <div class="yt-notice-box" style="margin-bottom:0;">
              <div style="margin-bottom:8px;">لم يتم حفظ <strong>Google OAuth Client ID</strong> في الإعدادات بعد.</div>
              <button type="button" class="btn btn-soft btn-xs" id="eyt-go-settings">فتح إعدادات ربط يوتيوب</button>
            </div>
          `;
          authBanner.querySelector('#eyt-go-settings').addEventListener('click', () => openSettingsModal());
        } else if (!signedIn) {
          authBanner.innerHTML = `
            <div class="yt-notice-box" id="eyt-reauth-notice" style="margin-bottom:0;">
              <div class="row-between" style="flex-wrap:wrap;gap:8px;">
                <span>يلزم تسجيل الدخول بحساب يوتيوب بصلاحية التعديل.</span>
                <button type="button" class="btn btn-primary btn-xs" id="eyt-btn-signin">تجديد الدخول بحساب يوتيوب</button>
              </div>
            </div>
          `;
          const btn = authBanner.querySelector('#eyt-btn-signin');
          btn.addEventListener('click', async () => {
            try {
              btn.disabled = true;
              btn.textContent = 'جاري الدخول...';
              await YT.signIn(clientId, 'consent');
              U().toast('تم تسجيل الدخول بحساب يوتيوب بنجاح!', 'success');
              renderAuthBanner();
              updateSaveBtnState();
            } catch (err) {
              btn.disabled = false;
              btn.textContent = 'تجديد الدخول بحساب يوتيوب';
              U().toast(err.message || 'تعذّر تسجيل الدخول بحساب يوتيوب', 'error');
            }
          });
        } else {
          authBanner.innerHTML = `
            <div class="row-between" style="padding:8px 11px;border-radius:10px;background:var(--success-soft);border:1px solid rgba(27,135,88,0.28);">
              <span style="font-size:0.8rem;font-weight:700;color:var(--success);">✓ حساب يوتيوب متصل وجاهز للتعديل</span>
              <button type="button" class="btn btn-secondary btn-xs" id="eyt-btn-reauth-alt">تجديد الجلسة</button>
            </div>
          `;
          authBanner.querySelector('#eyt-btn-reauth-alt').addEventListener('click', async () => {
            try {
              await YT.signIn(clientId, 'consent');
              U().toast('تم تجديد الجلسة بنجاح', 'success');
            } catch (err) {
              U().toast(err.message || 'تعذّر تجديد الجلسة', 'error');
            }
          });
        }
      }

      function renderThumbSlot() {
        const previewSrc = newThumbFile ? newThumbObjectUrl : existingThumbUrl;
        thumbSlot.innerHTML = `
          <div class="stack-sm">
            ${previewSrc ? `
              <div class="yt-file-pill" id="eyt-thumb-preview">
                <img src="${previewSrc}" alt="Thumbnail" style="width:76px;height:43px;object-fit:cover;border-radius:6px;flex-shrink:0;">
                <div style="min-width:0;flex:1;">
                  <div class="media-filename">${newThumbFile ? U().escapeHtml(newThumbFile.name) : 'الصورة المصغرة الحالية'}</div>
                  <span class="muted" style="font-size:0.72rem;">${newThumbFile ? `${U().formatBytes(newThumbFile.size)} • صورة جديدة` : 'يمكنك اختيار صورة جديدة لاستبدالها'}</span>
                </div>
                ${newThumbFile ? `<button type="button" class="btn btn-danger btn-xs" id="eyt-thumb-cancel">إلغاء الجديدة</button>` : ''}
              </div>
            ` : ''}
            <label class="upload-drop" style="padding:10px;margin-bottom:0;">
              <input type="file" id="eyt-thumb-input" accept="image/jpeg,image/png,image/webp,image/*">
              <strong style="font-size:0.82rem;">${previewSrc ? 'اختيار صورة مصغرة جديدة لاستبدال الحالية' : 'اختيار صورة مصغرة جديدة (اختياري)'}</strong>
            </label>
          </div>
        `;
        const cancelBtn = thumbSlot.querySelector('#eyt-thumb-cancel');
        if (cancelBtn) {
          cancelBtn.addEventListener('click', () => {
            newThumbFile = null;
            revokeNewThumbUrl();
            renderThumbSlot();
          });
        }
        thumbSlot.querySelector('#eyt-thumb-input').addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          newThumbFile = file;
          revokeNewThumbUrl();
          newThumbObjectUrl = URL.createObjectURL(file);
          renderThumbSlot();
        });
      }

      saveBtn.addEventListener('click', async () => {
        if (!YT) return;
        const nextTitle = titleInput.value.trim();
        const nextDesc = descInput.value;
        const nextPublishLocal = publishInput.value;
        if (!nextTitle) {
          U().toast('يرجى إدخال عنوان الفيديو أولاً', 'error');
          titleInput.focus();
          return;
        }

        statusLine.hidden = false;
        statusLine.textContent = 'جاري الاتصال بيوتيوب...';
        updateSaveBtnState(true);
        saveBtn.textContent = 'جاري حفظ التعديلات...';

        try {
          const res = await YT.updateScheduledVideo({
            videoId,
            title: nextTitle,
            description: nextDesc,
            publishAtLocal: nextPublishLocal,
            thumbBlob: newThumbFile,
            onStage: (msg) => { statusLine.textContent = msg; }
          });

          const compressedThumb = newThumbFile
            ? await U().compressImageToDataUrl(newThumbFile, 320, 0.72)
            : existingThumbUrl;

          // Update localStorage immediately
          if (sourceType === 'quick') {
            S().updateQuickScheduled(id, {
              title: res.title,
              description: res.description,
              publishAt: res.publishAtIso || (nextPublishLocal ? YT.toIso8601(nextPublishLocal) : ''),
              publishAtLocal: nextPublishLocal,
              thumbnailDataUrl: compressedThumb
            });
          } else {
            const freshProj = S().getProject(id);
            if (freshProj) {
              const prevMeta = freshProj.publishMeta || { titles: ['', '', ''], thumbnailIdea: '', description: '', postPublishNote: '' };
              const nextTitles = [...(prevMeta.titles || ['', '', ''])];
              nextTitles[0] = res.title;
              S().updateProject(id, {
                publishMeta: {
                  ...prevMeta,
                  titles: nextTitles,
                  description: res.description,
                  youtube: {
                    ...(prevMeta.youtube || {}),
                    title: res.title,
                    description: res.description,
                    publishAtLocal: nextPublishLocal,
                    lastScheduledIso: res.publishAtIso || (nextPublishLocal ? YT.toIso8601(nextPublishLocal) : ''),
                    thumbnailDataUrl: compressedThumb
                  }
                }
              });
            }
          }

          // Sync matching entry in Publishing Schedule calendar if present
          const scheduleList = S().getState().schedule || [];
          const matchingSch = scheduleList.find(s =>
            (s.notes && s.notes.includes(videoId)) || (sourceType === 'project' && s.projectId === id)
          );
          if (matchingSch) {
            const newDate = nextPublishLocal ? nextPublishLocal.slice(0, 10) : matchingSch.date;
            const newTime = nextPublishLocal && nextPublishLocal.length >= 16 ? nextPublishLocal.slice(11, 16) : '';
            S().updateScheduleItem(matchingSch.id, {
              date: newDate,
              title: res.title,
              notes: `${sourceType === 'quick' ? 'رفع سريع ومجدول على يوتيوب' : 'مجدول تلقائياً على يوتيوب'}${newTime ? ` الساعة ${newTime}` : ''} (ID: ${videoId})`
            });
          }

          closeModal();
          if (res.thumbnailWarning) {
            U().toast(res.thumbnailWarning, 'info');
          } else {
            U().toast('تم حفظ التعديلات على يوتيوب وتحديث القائمة بنجاح!', 'success');
          }
          if (main) renderProjects(main);
        } catch (err) {
          statusLine.textContent = err.message || 'تعذّر حفظ التعديلات على يوتيوب';
          U().toast(err.message || 'تعذّر حفظ التعديلات على يوتيوب', 'error');
          renderAuthBanner();
          updateSaveBtnState(false);
        }
      });

      renderAuthBanner();
      renderThumbSlot();
      updateSaveBtnState();
    }, () => {
      revokeNewThumbUrl();
      newThumbFile = null;
    });
  }

  /* ========================================================================
     3. SERIES (السلاسل)
     ======================================================================== */
  function renderSeries(main) {
    const state = S().getState();
    const stageLabels = new Map(S().STAGES.map(s => [s.id, s.label]));

    main.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">السلاسل</h2>
          <p class="section-subtitle">رتّب حلقاتك بالترتيب وتابع نسبة الإنجاز (${state.series.length} سلاسل)</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-new-series">+ سلسلة جديدة</button>
      </div>

      <div class="stack-md">
        ${state.series.length === 0
          ? `<div class="empty-state">
              <h3>لم تنشئ أي سلسلة بعد</h3>
              <p>أنشئ سلسلة للحلقات الطويلة واربط بها مشاريعك بالترتيب لمتابعة نسبة الإنجاز.</p>
              <button type="button" class="btn btn-primary btn-sm" id="btn-empty-new-series">+ إنشاء سلسلة</button>
            </div>`
          : state.series.map(sr => {
              const linked = state.projects
                .filter(p => p.seriesId === sr.id)
                .sort((a, b) => (Number(a.episodeNumber) || 999) - (Number(b.episodeNumber) || 999));
              const totalTarget = Math.max(Number(sr.targetCount) || 1, linked.length);
              const completed = linked.filter(p => p.stage === 'published' || p.stage === 'scheduled' || p.stage === 'ready').length;
              const pct = Math.round((completed / totalTarget) * 100);

              return `
                <article class="card">
                  <div class="row-between" style="margin-bottom:6px;">
                    <h3 style="margin:0;font-size:1.02rem;font-weight:800;">${U().escapeHtml(sr.title)}</h3>
                    <div class="row" style="gap:5px;">
                      <button type="button" class="btn btn-secondary btn-xs" data-edit-series="${sr.id}">تعديل</button>
                      <button type="button" class="btn btn-danger btn-xs" data-del-series="${sr.id}">حذف</button>
                    </div>
                  </div>
                  ${sr.description ? `<p class="muted" style="margin:0 0 8px;">${U().escapeHtml(sr.description)}</p>` : ''}

                  <div class="row-between" style="font-size:0.78rem;font-weight:700;">
                    <span>نسبة إنجاز السلسلة (${completed} / ${totalTarget} حلقات جاهزة أو منشورة)</span>
                    <span style="color:var(--accent);">${pct}%</span>
                  </div>
                  <div class="progress-track" style="margin-bottom:12px;">
                    <div class="progress-fill" style="width:${pct}%;"></div>
                  </div>

                  <div class="stack-sm" style="margin-bottom:10px;">
                    ${linked.length === 0
                      ? `<p class="muted" style="margin:4px 0;font-size:0.8rem;">لا توجد حلقات مرتبطة بهذه السلسلة بعد.</p>`
                      : linked.map((ep, idx) => `
                          <div class="row-between" data-open-ep="${ep.id}" style="padding:8px 10px;border-radius:10px;background:var(--bg-elevated);border:1px solid var(--border);cursor:pointer;">
                            <div class="row" style="min-width:0;">
                              <span class="badge badge-reel">ح ${ep.episodeNumber || idx + 1}</span>
                              <span style="font-size:0.86rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${U().escapeHtml(ep.title)}</span>
                            </div>
                            <span class="badge badge-stage" data-stage="${ep.stage}">${U().escapeHtml(stageLabels.get(ep.stage) || '')}</span>
                          </div>
                        `).join('')
                    }
                  </div>

                  <button type="button" class="btn btn-soft btn-sm btn-block" data-add-ep-to="${sr.id}">+ إضافة حلقة جديدة لهذه السلسلة</button>
                </article>
              `;
            }).join('')
        }
      </div>
    `;

    document.getElementById('btn-new-series').addEventListener('click', () => openSeriesModal(null, main));
    const emptyBtn = document.getElementById('btn-empty-new-series');
    if (emptyBtn) emptyBtn.addEventListener('click', () => openSeriesModal(null, main));

    main.querySelectorAll('[data-edit-series]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sr = S().getState().series.find(s => s.id === btn.dataset.editSeries);
        if (sr) openSeriesModal(sr, main);
      });
    });

    main.querySelectorAll('[data-del-series]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!confirm('سيتم حذف السلسلة وفك ارتباط حلقاتها (بدون حذف المشاريع). متابعة؟')) return;
        S().deleteSeries(btn.dataset.delSeries);
        U().toast('تم حذف السلسلة', 'info');
        renderSeries(main);
      });
    });

    main.querySelectorAll('[data-open-ep]').forEach(el => {
      el.addEventListener('click', () => window.OswaApp.openWorkspace(el.dataset.openEp));
    });

    main.querySelectorAll('[data-add-ep-to]').forEach(btn => {
      btn.addEventListener('click', () => openNewProjectModal(btn.dataset.addEpTo));
    });
  }

  function openSeriesModal(existing, main) {
    openModal(existing ? 'تعديل السلسلة' : 'إنشاء سلسلة جديدة', `
      <form id="form-series" class="stack-md">
        <div class="form-group">
          <label class="form-label" for="sr-title">اسم السلسلة</label>
          <input type="text" class="input" id="sr-title" required value="${U().escapeHtml(existing ? existing.title : '')}" placeholder="مثلاً: سلسلة بناء العادات الهادئة">
        </div>
        <div class="form-group">
          <label class="form-label" for="sr-desc">وصف مختصر</label>
          <textarea class="textarea" id="sr-desc" style="min-height:76px;" placeholder="هدف السلسلة ومحاورها...">${U().escapeHtml(existing ? existing.description : '')}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label" for="sr-count">العدد المستهدف للحلقات</label>
          <input type="number" min="1" max="100" class="input" id="sr-count" value="${existing ? existing.targetCount : 5}">
        </div>
        <button type="submit" class="btn btn-primary btn-block">${existing ? 'حفظ التعديلات' : 'إنشاء السلسلة'}</button>
      </form>
    `, (body) => {
      body.querySelector('#form-series').addEventListener('submit', (e) => {
        e.preventDefault();
        const payload = {
          title: body.querySelector('#sr-title').value.trim(),
          description: body.querySelector('#sr-desc').value.trim(),
          targetCount: Number(body.querySelector('#sr-count').value) || 5
        };
        if (existing) S().updateSeries(existing.id, payload);
        else S().addSeries(payload);
        closeModal();
        U().toast(existing ? 'تم تحديث السلسلة' : 'تم إنشاء السلسلة', 'success');
        renderSeries(main);
      });
    });
  }

  /* ========================================================================
     4. PUBLISHING SCHEDULE (جدول النشر)
     ======================================================================== */
  function renderSchedule(main) {
    const state = S().getState();
    const monthNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const weekdays = ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];

    const firstDay = new Date(calYear, calMonth, 1);
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    // JS getDay(): 0=Sun..6=Sat -> map to Sat=0, Sun=1..Fri=6
    const startOffset = (firstDay.getDay() + 1) % 7;

    const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
    const monthItems = state.schedule.filter(item => (item.date || '').startsWith(monthPrefix));
    const publishedInMonth = monthItems.filter(item => item.status === 'published').length;

    const byDate = {};
    state.schedule.forEach(item => {
      if (!byDate[item.date]) byDate[item.date] = [];
      byDate[item.date].push(item);
    });

    const today = U().todayIso();
    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(`<div class="cal-day empty"></div>`);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const items = byDate[iso] || [];
      const isToday = iso === today;
      const isSelected = iso === selectedDateIso;
      cells.push(`
        <button type="button" class="cal-day ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-cal-day="${iso}">
          <span>${d}</span>
          ${items.length > 0 ? `<div class="cal-dots">${items.slice(0, 4).map(it => `<span class="cal-dot ${it.status === 'published' ? 'published' : ''}"></span>`).join('')}</div>` : ''}
        </button>
      `);
    }

    const dayItems = byDate[selectedDateIso] || [];
    const platMap = new Map(S().PLATFORMS.map(p => [p.id, p.label]));

    main.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">جدول النشر</h2>
          <p class="section-subtitle">تابع مواعيد نشر فيديوهاتك وانتظامك الشهري</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-top-add-schedule">+ جدولة</button>
      </div>

      <div class="pipeline-stats" style="margin-bottom:12px;">
        <div class="stat-tile">
          <div class="stat-value">${monthItems.length}</div>
          <div class="stat-label">مجدول هذا الشهر</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value" style="color:var(--success);">${publishedInMonth}</div>
          <div class="stat-label">نُشر هذا الشهر</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value" style="color:var(--accent);">${monthItems.length ? Math.round((publishedInMonth / monthItems.length) * 100) : 0}%</div>
          <div class="stat-label">الالتزام</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:12px;">
        <div class="calendar-header">
          <button type="button" class="btn btn-secondary btn-xs" id="cal-prev">السابق</button>
          <strong style="font-size:1rem;">${monthNames[calMonth]} ${calYear}</strong>
          <button type="button" class="btn btn-secondary btn-xs" id="cal-next">التالي</button>
        </div>

        <div class="calendar-weekdays">
          ${weekdays.map(w => `<div class="calendar-weekday">${w}</div>`).join('')}
        </div>
        <div class="calendar-days">
          ${cells.join('')}
        </div>
      </div>

      <!-- Selected Day Schedule -->
      <div class="card">
        <div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;">
          <div>
            <strong style="font-size:0.95rem;">مواعيد يوم ${U().formatDateAr(selectedDateIso)}</strong>
            <div class="muted" style="font-size:0.74rem;">${selectedDateIso}</div>
          </div>
          <button type="button" class="btn btn-primary btn-xs" id="btn-add-schedule">+ جدولة فيديو</button>
        </div>

        <div class="stack-sm">
          ${dayItems.length === 0
            ? `<p class="muted" style="text-align:center;margin:8px 0;">لا توجد فيديوهات مجدولة في هذا اليوم.</p>`
            : dayItems.map(item => `
                <div style="padding:10px;border-radius:12px;background:var(--bg-elevated);border:1px solid var(--border);">
                  <div class="row-between" style="margin-bottom:6px;">
                    <strong style="font-size:0.9rem;">${U().escapeHtml(item.title)}</strong>
                    <span class="badge ${item.status === 'published' ? 'badge-success' : 'badge-reel'}">${item.status === 'published' ? 'تم النشر' : 'مجدول'}</span>
                  </div>
                  ${item.platforms && item.platforms.length > 0
                    ? `<div class="row-wrap" style="gap:5px;margin-bottom:6px;">${item.platforms.map(pid => `<span class="platform-pill selected" data-platform="${pid}">${U().escapeHtml(platMap.get(pid) || pid)}</span>`).join('')}</div>`
                    : ''
                  }
                  ${item.notes ? `<div class="muted" style="font-size:0.78rem;margin-bottom:8px;">${U().escapeHtml(item.notes)}</div>` : ''}
                  <div class="row-between">
                    <button type="button" class="btn btn-soft btn-xs" data-toggle-sch="${item.id}">
                      ${item.status === 'published' ? 'إعادة كمجدول' : 'تحديد كمنشور ✓'}
                    </button>
                    <div class="row" style="gap:5px;">
                      ${item.projectId ? `<button type="button" class="btn btn-secondary btn-xs" data-open-sch-proj="${item.projectId}">فتح المشروع</button>` : ''}
                      <button type="button" class="btn btn-danger btn-xs" data-del-sch="${item.id}">حذف</button>
                    </div>
                  </div>
                </div>
              `).join('')
          }
        </div>
      </div>
    `;

    document.getElementById('btn-top-add-schedule').addEventListener('click', () => openScheduleModal(selectedDateIso, main));

    document.getElementById('cal-prev').addEventListener('click', () => {
      calMonth -= 1;
      if (calMonth < 0) { calMonth = 11; calYear -= 1; }
      renderSchedule(main);
    });

    document.getElementById('cal-next').addEventListener('click', () => {
      calMonth += 1;
      if (calMonth > 11) { calMonth = 0; calYear += 1; }
      renderSchedule(main);
    });

    main.querySelectorAll('[data-cal-day]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedDateIso = btn.dataset.calDay;
        renderSchedule(main);
      });
    });

    document.getElementById('btn-add-schedule').addEventListener('click', () => openScheduleModal(selectedDateIso, main));

    main.querySelectorAll('[data-toggle-sch]').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = S().getState().schedule.find(s => s.id === btn.dataset.toggleSch);
        if (!item) return;
        const nextStatus = item.status === 'published' ? 'planned' : 'published';
        S().updateScheduleItem(item.id, { status: nextStatus });
        if (nextStatus === 'published' && item.projectId) {
          S().updateProject(item.projectId, { stage: 'published' });
        }
        U().toast(nextStatus === 'published' ? 'تم التحديد كمنشور' : 'تمت الإعادة كمجدول', 'success');
        renderSchedule(main);
      });
    });

    main.querySelectorAll('[data-open-sch-proj]').forEach(btn => {
      btn.addEventListener('click', () => window.OswaApp.openWorkspace(btn.dataset.openSchProj));
    });

    main.querySelectorAll('[data-del-sch]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!confirm('هل تريد حذف هذا الموعد من الجدول؟')) return;
        S().deleteScheduleItem(btn.dataset.delSch);
        U().toast('تم حذف الموعد', 'info');
        renderSchedule(main);
      });
    });
  }

  function openScheduleModal(dateIso, main) {
    const state = S().getState();
    const selectedPlatforms = new Set(['youtube', 'instagram']);

    openModal('جدولة نشر فيديو', `
      <form id="form-schedule" class="stack-md">
        <div class="form-group">
          <label class="form-label" for="sch-date">تاريخ النشر</label>
          <input type="date" class="input" id="sch-date" required value="${U().escapeHtml(dateIso)}">
        </div>

        <div class="form-group">
          <label class="form-label" for="sch-proj">ربط بمشروع حالي (اختياري)</label>
          <select class="select" id="sch-proj">
            <option value="">— بدون ربط (عنوان يدوي) —</option>
            ${state.projects.map(p => `<option value="${p.id}">${U().escapeHtml(p.title)}</option>`).join('')}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="sch-title">عنوان الفيديو</label>
          <input type="text" class="input" id="sch-title" required placeholder="عنوان الفيديو المجدول...">
        </div>

        <div class="form-group">
          <label class="form-label">منصات النشر</label>
          <div class="row-wrap" id="sch-platforms">
            ${S().PLATFORMS.map(pl => `
              <button type="button" class="platform-pill ${selectedPlatforms.has(pl.id) ? 'selected' : ''}" data-pick-plat="${pl.id}">
                ${U().escapeHtml(pl.label)}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="sch-notes">ملاحظة / وقت النشر</label>
          <input type="text" class="input" id="sch-notes" placeholder="مثلاً: الساعة 8 مساءً">
        </div>

        <button type="submit" class="btn btn-primary btn-block">حفظ في جدول النشر</button>
      </form>
    `, (body) => {
      const projSel = body.querySelector('#sch-proj');
      const titleInp = body.querySelector('#sch-title');

      projSel.addEventListener('change', () => {
        const p = S().getProject(projSel.value);
        if (p && !titleInp.value.trim()) titleInp.value = p.title;
      });

      body.querySelectorAll('[data-pick-plat]').forEach(btn => {
        btn.addEventListener('click', () => {
          const pid = btn.dataset.pickPlat;
          if (selectedPlatforms.has(pid)) selectedPlatforms.delete(pid);
          else selectedPlatforms.add(pid);
          btn.classList.toggle('selected', selectedPlatforms.has(pid));
        });
      });

      body.querySelector('#form-schedule').addEventListener('submit', (e) => {
        e.preventDefault();
        const pickedDate = body.querySelector('#sch-date').value;
        S().addScheduleItem({
          date: pickedDate,
          projectId: projSel.value,
          title: titleInp.value.trim(),
          platforms: Array.from(selectedPlatforms),
          status: 'planned',
          notes: body.querySelector('#sch-notes').value.trim()
        });
        selectedDateIso = pickedDate;
        closeModal();
        U().toast('تمت إضافة الموعد إلى جدول النشر', 'success');
        renderSchedule(main);
      });
    });
  }

  /* ========================================================================
     5. SETTINGS, PIN LOCK, BACKUP & INDEXEDDB STORAGE MANAGEMENT
     ======================================================================== */
  async function openSettingsModal() {
    const state = S().getState();
    const settings = state.settings;
    const stats = await DB().getStorageStats();

    const publishedIds = state.projects.filter(p => p.stage === 'published').map(p => p.id);
    let publishedMediaBytes = 0;
    let publishedMediaCount = 0;
    publishedIds.forEach(pid => {
      if (stats.byProject[pid]) {
        publishedMediaBytes += stats.byProject[pid].bytes;
        publishedMediaCount += stats.byProject[pid].count;
      }
    });

    const totalB = stats.totalBytes || 1;
    const visPct = Math.round((stats.byCategory.visual.bytes / totalB) * 100);
    const voPct = Math.round((stats.byCategory.voiceover.bytes / totalB) * 100);
    const sfxPct = Math.max(0, 100 - visPct - voPct);

    let quotaLine = '';
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        if (est && est.quota) {
          quotaLine = `السعة المتاحة في المتصفح: ${U().formatBytes(est.quota)}`;
        }
      }
    } catch (_) {}

    openModal('الإعدادات والأمان والنسخ الاحتياطي', `
      <div class="stack-lg">
        <!-- Appearance & Writing -->
        <section class="stack-sm">
          <strong style="font-size:0.92rem;color:var(--accent);">المظهر والكتابة</strong>
          <div class="row-between card" style="padding:11px 12px;">
            <span>المظهر الحالي</span>
            <button type="button" class="btn btn-secondary btn-sm" id="set-toggle-theme">
              ${settings.theme === 'dark' ? 'الوضع الليلي (التبديل للنهاري)' : 'الوضع النهاري (التبديل لليلي)'}
            </button>
          </div>
          <div class="row-between card" style="padding:11px 12px;margin-top:0;">
            <span>سرعة القراءة لحساب مدة الكلام</span>
            <select class="select input-sm" id="set-wpm" style="width:auto;">
              <option value="110" ${settings.wpm == 110 ? 'selected' : ''}>هادئ (110 ك/د)</option>
              <option value="130" ${settings.wpm == 130 ? 'selected' : ''}>متوسط (130 ك/د)</option>
              <option value="150" ${settings.wpm == 150 ? 'selected' : ''}>سريع (150 ك/د)</option>
            </select>
          </div>
        </section>

        <!-- PIN Lock -->
        <section class="stack-sm">
          <strong style="font-size:0.92rem;color:var(--accent);">قفل التطبيق برمز دخول (PIN)</strong>
          <div class="card stack-sm" style="margin-top:0;">
            <div class="row-between">
              <span>حالة القفل</span>
              <span class="badge ${settings.pinEnabled ? 'badge-success' : 'badge-neutral'}">${settings.pinEnabled ? 'مفعّل' : 'غير مفعّل'}</span>
            </div>
            <div class="row-wrap">
              ${settings.pinEnabled
                ? `<button type="button" class="btn btn-secondary btn-sm" id="set-pin-change">تغيير الرمز</button>
                   <button type="button" class="btn btn-danger btn-sm" id="set-pin-disable">تعطيل القفل</button>
                   <button type="button" class="btn btn-soft btn-sm" id="set-pin-lock-now">قفل الآن</button>`
                : `<button type="button" class="btn btn-primary btn-sm" id="set-pin-enable">تفعيل قفل PIN</button>`
              }
            </div>
          </div>
        </section>

        <!-- YouTube Channel Connection -->
        <section class="stack-sm">
          <strong style="font-size:0.92rem;color:var(--accent);">ربط قناة يوتيوب (YouTube Data API v3)</strong>
          <div class="card stack-sm" style="margin-top:0;">
            <div class="row-between">
              <span>حالة الربط</span>
              <span class="badge ${window.OswaYouTube && window.OswaYouTube.isSignedIn() ? 'badge-success' : 'badge-neutral'}" id="set-yt-status-badge">
                ${!(window.OswaYouTube ? window.OswaYouTube.isOnline() : navigator.onLine !== false)
                  ? 'غير متصل بالإنترنت'
                  : (window.OswaYouTube && window.OswaYouTube.isSignedIn() ? 'متصل بحساب يوتيوب' : 'غير متصل')
                }
              </span>
            </div>
            <div class="form-group">
              <label class="form-label" for="set-yt-client-id">Google OAuth Client ID</label>
              <input type="text" class="input input-sm input-ltr" id="set-yt-client-id" value="${U().escapeHtml(settings.youtubeClientId || '')}" placeholder="1234567890-xxxx.apps.googleusercontent.com" style="text-align:left;">
              <span class="form-hint">يُحفظ محلياً في المتصفح (localStorage) بصلاحية رفع وتعديل الفيديوهات والصور المصغرة (youtube).</span>
            </div>
            <div class="row-wrap">
              <button type="button" class="btn btn-secondary btn-sm" id="set-yt-save-client">حفظ الـ Client ID</button>
              <button type="button" class="btn btn-primary btn-sm" id="set-yt-signin">تسجيل الدخول بحساب يوتيوب</button>
              ${window.OswaYouTube && window.OswaYouTube.isSignedIn()
                ? `<button type="button" class="btn btn-danger btn-sm" id="set-yt-signout">تسجيل الخروج</button>`
                : ''
              }
            </div>
          </div>
        </section>

        <!-- Backup & Restore -->
        <section class="stack-sm">
          <strong style="font-size:0.92rem;color:var(--accent);">النسخ الاحتياطي (محلي + Google Drive)</strong>
          <div class="card stack-sm" style="margin-top:0;">
            <p class="muted" style="margin:0;font-size:0.8rem;">
              يصدّر كافة البيانات النصية (المشاريع، السكريبتات، المشاهد والتوقيتات، الأفكار، السلاسل، جدول النشر) في ملف JSON يمكنك حفظه مباشرة على Google Drive أو جهازك.
            </p>
            <button type="button" class="btn btn-primary btn-block" id="set-backup-export">
              حفظ على Google Drive / مشاركة النسخة
            </button>
            <label class="btn btn-secondary btn-block" style="cursor:pointer;">
              استيراد نسخة احتياطية (.json)
              <input type="file" id="set-backup-import" accept=".json,application/json" style="display:none;">
            </label>
          </div>
        </section>

        <!-- IndexedDB Media Storage Management -->
        <section class="stack-sm">
          <strong style="font-size:0.92rem;color:var(--accent);">إدارة مساحة الوسائط (IndexedDB)</strong>
          <div class="card stack-sm" style="margin-top:0;">
            <div class="row-between">
              <span style="font-weight:700;">المساحة المستخدمة للوسائط</span>
              <strong style="color:var(--accent);">${U().formatBytes(stats.totalBytes)} (${stats.totalCount} ملف)</strong>
            </div>

            ${stats.totalBytes > 0 ? `
              <div class="storage-bar">
                <div class="storage-seg-visual" style="width:${visPct}%;" title="الصور والفيديو"></div>
                <div class="storage-seg-vo" style="width:${voPct}%;" title="التعليق الصوتي"></div>
                <div class="storage-seg-sfx" style="width:${sfxPct}%;" title="المؤثرات الصوتية"></div>
              </div>
            ` : ''}

            <div class="row-wrap muted" style="font-size:0.74rem;gap:10px;">
              <span>• صور وفيديو: ${U().formatBytes(stats.byCategory.visual.bytes)} (${stats.byCategory.visual.count})</span>
              <span>• تعليق صوتي: ${U().formatBytes(stats.byCategory.voiceover.bytes)} (${stats.byCategory.voiceover.count})</span>
              <span>• مؤثرات: ${U().formatBytes(stats.byCategory.sfx.bytes)} (${stats.byCategory.sfx.count})</span>
              ${stats.byCategory.youtube && stats.byCategory.youtube.count > 0
                ? `<span>• جاهز ليوتيوب: ${U().formatBytes(stats.byCategory.youtube.bytes)} (${stats.byCategory.youtube.count})</span>`
                : ''
              }
            </div>
            ${quotaLine ? `<div class="muted" style="font-size:0.72rem;">${quotaLine}</div>` : ''}

            <div class="divider"></div>
            <p class="muted" style="margin:0;font-size:0.78rem;">
              وسائط المشاريع التي حالتها «نُشر»: <strong>${publishedMediaCount} ملف (${U().formatBytes(publishedMediaBytes)})</strong>
            </p>
            <button type="button" class="btn btn-danger btn-block" id="set-clean-published" ${publishedMediaCount === 0 ? 'disabled style="opacity:0.55;cursor:not-allowed;"' : ''}>
              حذف وسائط المشاريع المنشورة فقط (مع بقاء السكريبتات)
            </button>
          </div>
        </section>

        <!-- App Version & Update -->
        <section class="card row-between" style="padding:11px 12px;margin-top:0;">
          <span class="muted" style="font-size:0.8rem;">إصدار تطبيق أسوة: <strong>v${window.OswaApp && window.OswaApp.APP_VERSION ? window.OswaApp.APP_VERSION : '1.1.1'}</strong></span>
          <button type="button" class="btn btn-secondary btn-xs" id="set-force-update">تحديث التطبيق</button>
        </section>
      </div>
    `, (body) => {
      body.querySelector('#set-toggle-theme').addEventListener('click', () => {
        window.OswaApp.toggleTheme();
        openSettingsModal();
      });

      body.querySelector('#set-wpm').addEventListener('change', (e) => {
        S().updateSettings({ wpm: Number(e.target.value) });
        U().toast('تم تحديث سرعة القراءة', 'success');
      });

      const enableBtn = body.querySelector('#set-pin-enable');
      if (enableBtn) enableBtn.addEventListener('click', () => openPinSetupModal(false));

      const changeBtn = body.querySelector('#set-pin-change');
      if (changeBtn) changeBtn.addEventListener('click', () => openPinSetupModal(true));

      const disableBtn = body.querySelector('#set-pin-disable');
      if (disableBtn) {
        disableBtn.addEventListener('click', () => {
          if (!confirm('هل تريد تعطيل قفل رمز الدخول؟')) return;
          S().updateSettings({ pinEnabled: false, pinHash: '' });
          U().toast('تم تعطيل قفل التطبيق', 'info');
          openSettingsModal();
        });
      }

      const lockNowBtn = body.querySelector('#set-pin-lock-now');
      if (lockNowBtn) {
        lockNowBtn.addEventListener('click', () => {
          closeModal();
          showPinLockScreen();
        });
      }

      // YouTube OAuth Settings Handlers
      const ytClientInput = body.querySelector('#set-yt-client-id');
      const saveYtClient = () => {
        const val = ytClientInput ? ytClientInput.value.trim() : '';
        S().updateSettings({ youtubeClientId: val });
        return val;
      };
      const ytSaveBtn = body.querySelector('#set-yt-save-client');
      if (ytSaveBtn) {
        ytSaveBtn.addEventListener('click', () => {
          saveYtClient();
          U().toast('تم حفظ Google OAuth Client ID بنجاح', 'success');
          if (window.OswaWorkspace && window.OswaWorkspace.getCurrentProjectId()) {
            // Keep workspace Publish tab synced if currently open
            const openId = window.OswaWorkspace.getCurrentProjectId();
            if (document.getElementById('yt-publish-card')) {
              window.OswaWorkspace.open(openId, 'publish');
            }
          }
        });
      }
      if (ytClientInput) {
        ytClientInput.addEventListener('change', () => saveYtClient());
      }

      const ytSignInBtn = body.querySelector('#set-yt-signin');
      if (ytSignInBtn && window.OswaYouTube) {
        ytSignInBtn.addEventListener('click', async () => {
          const cid = saveYtClient();
          if (!cid) {
            U().toast('يرجى إدخال Google OAuth Client ID أولاً', 'error');
            return;
          }
          try {
            ytSignInBtn.disabled = true;
            await window.OswaYouTube.signIn(cid, 'consent');
            U().toast('تم تسجيل الدخول بحساب يوتيوب بنجاح!', 'success');
            openSettingsModal();
          } catch (err) {
            ytSignInBtn.disabled = false;
            U().toast(err.message || 'تعذّر تسجيل الدخول بحساب يوتيوب', 'error');
          }
        });
      }

      const ytSignOutBtn = body.querySelector('#set-yt-signout');
      if (ytSignOutBtn && window.OswaYouTube) {
        ytSignOutBtn.addEventListener('click', () => {
          window.OswaYouTube.signOut();
          U().toast('تم فصل حساب يوتيوب من الجلسة الحالية', 'info');
          openSettingsModal();
        });
      }

      body.querySelector('#set-backup-export').addEventListener('click', async () => {
        const json = S().exportBackupJson();
        const filename = `oswa-backup-${U().todayIso()}.json`;
        const res = await U().shareOrDownloadJson(json, filename);
        if (res === 'shared') U().toast('تمت مشاركة النسخة الاحتياطية بنجاح', 'success');
        else if (res === 'downloaded') U().toast('تم تنزيل ملف النسخة الاحتياطية JSON', 'success');
      });

      body.querySelector('#set-backup-import').addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          if (!confirm('سيتم استبدال البيانات النصية الحالية بمحتوى النسخة الاحتياطية. هل تريد المتابعة؟')) return;
          S().importBackupJson(text);
          closeModal();
          window.OswaApp.applyTheme(S().getState().settings.theme);
          U().toast('تم استيراد النسخة الاحتياطية بنجاح!', 'success');
          window.OswaApp.navigate('projects');
        } catch (err) {
          U().toast(err.message || 'تعذّر قراءة ملف النسخة الاحتياطية', 'error');
        }
      });

      const cleanBtn = body.querySelector('#set-clean-published');
      if (cleanBtn && publishedMediaCount > 0) {
        cleanBtn.addEventListener('click', async () => {
          if (!confirm(`سيتم حذف ${publishedMediaCount} ملف وسائط (${U().formatBytes(publishedMediaBytes)}) من المشاريع المنشورة فقط، مع الاحتفاظ بجميع السكريبتات والبيانات. متابعة؟`)) return;
          const res = await DB().deleteMediaByProjectIds(publishedIds);
          U().toast(`تم توفير ${U().formatBytes(res.freedBytes)} بحذف ${res.deletedCount} ملف`, 'success');
          openSettingsModal();
        });
      }

      const forceUpdBtn = body.querySelector('#set-force-update');
      if (forceUpdBtn && window.OswaApp && window.OswaApp.forceAppUpdate) {
        forceUpdBtn.addEventListener('click', () => window.OswaApp.forceAppUpdate());
      }
    });
  }

  function openPinSetupModal(isChange) {
    openModal(isChange ? 'تغيير رمز الدخول (PIN)' : 'تفعيل رمز الدخول (PIN)', `
      <form id="form-pin-setup" class="stack-md">
        <div class="form-group">
          <label class="form-label" for="pin-new-1">أدخل رمزاً مكوناً من 4 أرقام</label>
          <input type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" class="input input-ltr" id="pin-new-1" required placeholder="••••">
        </div>
        <div class="form-group">
          <label class="form-label" for="pin-new-2">تأكيد الرمز</label>
          <input type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" class="input input-ltr" id="pin-new-2" required placeholder="••••">
        </div>
        <button type="submit" class="btn btn-primary btn-block">حفظ رمز الدخول</button>
      </form>
    `, (body) => {
      body.querySelector('#form-pin-setup').addEventListener('submit', async (e) => {
        e.preventDefault();
        const p1 = body.querySelector('#pin-new-1').value.trim();
        const p2 = body.querySelector('#pin-new-2').value.trim();
        if (!/^\d{4}$/.test(p1)) {
          U().toast('يجب أن يتكون الرمز من 4 أرقام فقط', 'error');
          return;
        }
        if (p1 !== p2) {
          U().toast('الرمزان غير متطابقين', 'error');
          return;
        }
        const hash = await U().hashPin(p1);
        S().updateSettings({ pinEnabled: true, pinHash: hash });
        U().toast('تم تفعيل رمز الدخول بنجاح', 'success');
        openSettingsModal();
      });
    });
  }

  function showPinLockScreen() {
    const settings = S().getState().settings;
    if (!settings.pinEnabled || !settings.pinHash) return;

    const root = document.getElementById('pin-lock-root');
    if (!root) return;

    let entered = '';

    root.innerHTML = `
      <div class="pin-overlay" id="pin-lock-screen">
        <div class="pin-card">
          <div class="brand-logo" style="width:64px;height:64px;border-radius:18px;">
            <img src="./icons/icon.svg" alt="أسوة">
          </div>
          <div>
            <h2 style="margin:0;font-size:1.3rem;">أسوة</h2>
            <p class="muted" style="margin:4px 0 0;">أدخل رمز الدخول للمتابعة</p>
          </div>
          <div class="pin-dots" id="pin-dots">
            <span class="pin-dot"></span>
            <span class="pin-dot"></span>
            <span class="pin-dot"></span>
            <span class="pin-dot"></span>
          </div>
          <div id="pin-error-msg" style="min-height:20px;color:var(--danger);font-size:0.82rem;font-weight:700;"></div>
          <div class="pin-pad">
            ${['1','2','3','4','5','6','7','8','9','','0','⌫'].map(k => {
              if (k === '') return `<div></div>`;
              return `<button type="button" class="pin-key" data-pin-key="${k}">${k}</button>`;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    const dotsWrap = document.getElementById('pin-dots');
    const dots = dotsWrap.querySelectorAll('.pin-dot');
    const errMsg = document.getElementById('pin-error-msg');

    function updateDots() {
      dots.forEach((d, i) => d.classList.toggle('filled', i < entered.length));
    }

    async function handleDigit(key) {
      errMsg.textContent = '';
      if (key === '⌫') {
        entered = entered.slice(0, -1);
        updateDots();
        return;
      }
      if (!/^\d$/.test(key) || entered.length >= 4) return;
      entered += key;
      updateDots();

      if (entered.length === 4) {
        const hash = await U().hashPin(entered);
        if (hash === S().getState().settings.pinHash) {
          window.removeEventListener('keydown', onKeyDown);
          root.innerHTML = '';
        } else {
          errMsg.textContent = 'رمز الدخول غير صحيح';
          dotsWrap.classList.remove('shake');
          void dotsWrap.offsetWidth;
          dotsWrap.classList.add('shake');
          entered = '';
          setTimeout(updateDots, 220);
        }
      }
    }

    function onKeyDown(e) {
      if (!document.getElementById('pin-lock-screen')) {
        window.removeEventListener('keydown', onKeyDown);
        return;
      }
      if (/^\d$/.test(e.key)) handleDigit(e.key);
      else if (e.key === 'Backspace') handleDigit('⌫');
    }

    root.querySelectorAll('[data-pin-key]').forEach(btn => {
      btn.addEventListener('click', () => handleDigit(btn.dataset.pinKey));
    });
    window.addEventListener('keydown', onKeyDown);
  }

  return {
    renderProjects,
    renderIdeas,
    renderSeries,
    renderSchedule,
    openQuickYouTubeModal,
    openSettingsModal,
    showPinLockScreen,
    closeModal
  };
})();
