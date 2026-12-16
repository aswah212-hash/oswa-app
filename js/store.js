/* ==========================================================================
   js/store.js — localStorage Data Model, Templates, Backup/Restore, Settings
   ========================================================================== */

window.OswaStore = (() => {
  const STORAGE_KEY = 'oswa_app_data_v1';

  const STAGES = [
    { id: 'idea', label: 'فكرة' },
    { id: 'script', label: 'سكريبت' },
    { id: 'filming', label: 'تصوير' },
    { id: 'editing', label: 'مونتاج' },
    { id: 'ready', label: 'جاهز للنشر' },
    { id: 'scheduled', label: 'مجدول' },
    { id: 'published', label: 'نُشر' }
  ];

  const PROJECT_TYPES = [
    { id: 'reel', label: 'ريلز / شورتس', short: 'ريلز' },
    { id: 'long', label: 'فيديو طويل / حلقة', short: 'حلقة طويلة' }
  ];

  const REF_CATEGORIES = [
    { id: 'story', label: 'قصة ملهمة' },
    { id: 'metaphor', label: 'تشبيه' },
    { id: 'ayah', label: 'آية قرآنية' },
    { id: 'hadith', label: 'حديث أو أثر' },
    { id: 'situation', label: 'موقف حياتي' },
    { id: 'quote', label: 'اقتباس وحكمة' }
  ];

  const PLATFORMS = [
    { id: 'youtube', label: 'يوتيوب' },
    { id: 'facebook', label: 'فيسبوك' },
    { id: 'instagram', label: 'إنستجرام' },
    { id: 'tiktok', label: 'تيك توك' }
  ];

  function createDefaultChecklist() {
    return [
      { id: 'chk_audio', label: 'الصوت والمايك (التعليق الصوتي والوضوح)', done: false },
      { id: 'chk_visuals', label: 'تجهيز الصور / التصوير والمشاهد', done: false },
      { id: 'chk_edit', label: 'المونتاج والمؤثرات الصوتية والترجمة', done: false },
      { id: 'chk_thumb', label: 'الصورة المصغرة والعنوان الجذاب', done: false },
      { id: 'chk_upload', label: 'الرفع والجدولة والوصف والهاشتاجات', done: false }
    ];
  }

  function getScriptTemplate(type) {
    if (type === 'long') {
      return {
        intro: 'المدخل والتمهيد (0:00 - 0:35):\nابدأ بسؤال يلامس تجربة المشاهد اليومية، واكشف له ماذا سيكتسب من هذه الحلقة في جملة واحدة واضحة.',
        body: 'المحور الأول — القصة أو المشهد الافتتاحي:\nاسرد القصة أو الموقف بتفاصيل حية تقرّب الفكرة للقلب.\n\nالمحور الثاني — المعنى العميق والشاهد:\nاربط القصة بالآية أو التشبيه أو الدرس العملي.\n\nالمحور الثالث — خطوات عملية للتطبيق:\nاذكر 3 خطوات بسيطة يمكن للمشاهد البدء بها اليوم.',
        outro: 'الخلاصة والنهاية:\nلخّص الرسالة في جملة مؤثرة لا تُنسى، ثم اطلب من المشاهد مشاركة رأيه أو تجربته في التعليقات.',
        filmingNotes: 'ملاحظات التصوير والإخراج:\n- إضاءة هادئة دافئة مع خلفية غير مشتتة.\n- تغيير زاوية الكاميرا أو إدراج صور/مشاهد بصرية كل 10-15 ثانية.\n- مؤثر صوتي خفيف عند الانتقال بين المحاور.'
      };
    }
    return {
      intro: 'المدخل / الخطّاف (0 - 5 ثوانٍ):\nجملة خاطفة تشد الانتباه فوراً أو سؤال غير متوقع يوقف التمرير.',
      body: 'القصة / الفكرة الأساسية (5 - 45 ثانية):\nقدّم الفكرة بإيقاع سريع ومباشر مع مثال أو تشبيه قريب من الواقع.',
      outro: 'الخلاصة والنهاية (45 - 60 ثانية):\nجملة ختامية قوية + دعوة لطيفة للحفظ أو المشاركة.',
      filmingNotes: 'ملاحظات التصوير والإخراج:\n- مقاس عمودي 9:16، لقطة قريبة واضحة.\n- تبديل بصري كل 3-5 ثوانٍ مع ترجمة واضحة في منتصف الشاشة.'
    };
  }

  function createEmptyPublishMeta() {
    return {
      titles: ['', '', ''],
      thumbnailIdea: '',
      description: '',
      postPublishNote: ''
    };
  }

  function createStarterData() {
    const now = Date.now();
    const today = window.OswaUtils.todayIso();
    const seriesId = 'series_starter_1';
    const proj1Id = 'proj_starter_1';
    const proj2Id = 'proj_starter_2';

    return {
      version: 1,
      settings: {
        theme: 'dark',
        wpm: 130,
        pinEnabled: false,
        pinHash: '',
        teleprompterSpeed: 38,
        teleprompterFontSize: 30
      },
      series: [
        {
          id: seriesId,
          title: 'سلسلة بناء العادات الهادئة',
          description: 'حلقات أسبوعية قصيرة وعملية حول الاستمرارية والبركة في الوقت.',
          targetCount: 4,
          createdAt: now - 86400000 * 5
        }
      ],
      projects: [
        {
          id: proj1Id,
          title: 'لماذا تفشل خططنا بعد اليوم الثالث؟',
          type: 'reel',
          stage: 'editing',
          seriesId: '',
          episodeNumber: '',
          activeVoiceoverId: '',
          script: {
            intro: 'هل لاحظت أن حماسك لأي عادة جديدة يختفي غالباً في اليوم الثالث؟ المشكلة ليست في إرادتك.. بل في حجم الخطوة الأولى.',
            body: 'حين نبدأ بحماس كبير، نضع لأنفسنا هدفاً ضخماً يرهق النفس، فتنسحب سريعاً. لكن السر النبوي العظيم هو: أحب الأعمال إلى الله أدومها وإن قل.\n\nجرّب قاعدة الدقيقتين: اجعل البداية صغيرة لدرجة لا تستطيع تأجيلها.',
            outro: 'الخطوة الصغيرة التي تستمر عليها شهراً، تغيّر حياتك أكثر من قفزة يوم واحد. احفظ الفيديو وشاركني أول عادة ستبدأ بها اليوم.',
            filmingNotes: 'تصوير عمودي 9:16، نبرة هادئة واثقة، استخدام صور سينمائية هادئة للكتابة والصباح مع مؤثر انتقال خفيف.'
          },
          scenes: [
            {
              id: 'sc_st_1',
              text: 'هل لاحظت أن حماسك لأي عادة جديدة يختفي غالباً في اليوم الثالث؟',
              startTime: 0,
              endTime: 5,
              mediaId: ''
            },
            {
              id: 'sc_st_2',
              text: 'المشكلة ليست في إرادتك.. بل في حجم الخطوة الأولى التي ترهق النفس.',
              startTime: 5,
              endTime: 11,
              mediaId: ''
            },
            {
              id: 'sc_st_3',
              text: 'جرّب قاعدة الدقيقتين: أحب الأعمال إلى الله أدومها وإن قل.',
              startTime: 11,
              endTime: 18,
              mediaId: ''
            }
          ],
          checklist: [
            { id: 'chk_audio', label: 'الصوت والمايك (التعليق الصوتي والوضوح)', done: true },
            { id: 'chk_visuals', label: 'تجهيز الصور / التصوير والمشاهد', done: true },
            { id: 'chk_edit', label: 'المونتاج والمؤثرات الصوتية والترجمة', done: false },
            { id: 'chk_thumb', label: 'الصورة المصغرة والعنوان الجذاب', done: false },
            { id: 'chk_upload', label: 'الرفع والجدولة والوصف والهاشتاجات', done: false }
          ],
          publishMeta: {
            titles: [
              'سر الاستمرارية بعد اليوم الثالث',
              'لماذا نترك العادات الجديدة سريعاً؟',
              'قاعدة الدقيقتين لتغيير يومك'
            ],
            thumbnailIdea: 'نص مختصر: «لماذا اليوم الثالث؟» بخط عربي عريض ذهبي على خلفية هادئة.',
            description: 'الاستمرارية لا تحتاج حماساً مشتعلاً، بل خطوات هادئة ثابتة.\n\n#أسوة #تطوير_الذات #العادات #صناعة_المحتوى',
            postPublishNote: ''
          },
          createdAt: now - 86400000 * 2,
          updatedAt: now - 3600000
        },
        {
          id: proj2Id,
          title: 'كيف تبني روتيناً صباحياً يصنع يومك بالكامل',
          type: 'long',
          stage: 'script',
          seriesId: seriesId,
          episodeNumber: 1,
          activeVoiceoverId: '',
          script: getScriptTemplate('long'),
          scenes: [],
          checklist: createDefaultChecklist(),
          publishMeta: createEmptyPublishMeta(),
          createdAt: now - 86400000,
          updatedAt: now - 1800000
        }
      ],
      ideas: [
        {
          id: 'idea_st_1',
          title: 'تشبيه النخلة: الجذور الصامتة قبل الثمر',
          type: 'reel',
          seriesId: '',
          notes: 'فكرة ريلز ملهمة عن الصبر في فترات البناء التي لا يراها أحد.',
          createdAt: now - 86400000 * 3
        },
        {
          id: 'idea_st_2',
          title: 'إدارة التشتت الرقمي في ساعة العمل العميق',
          type: 'long',
          seriesId: seriesId,
          notes: 'الحلقة الثانية من سلسلة العادات الهادئة — تجربة عملية لترك الهاتف خارج الغرفة.',
          createdAt: now - 86400000
        }
      ],
      references: [
        {
          id: 'ref_st_1',
          title: 'قطرة الماء تحفر الصخر',
          category: 'metaphor',
          content: 'قطرة الماء لا تشق الصخر بقوتها، بل بتتابع سقوطها وثباتها في الموضع نفسه.',
          source: 'تشبيه تربوي للاستمرارية',
          tags: 'استمرارية, صبر, عادات',
          createdAt: now - 86400000 * 4
        },
        {
          id: 'ref_st_2',
          title: 'أحب الأعمال إلى الله أدومها',
          category: 'hadith',
          content: 'قال رسول الله ﷺ: «أحبُّ الأعمالِ إلى اللهِ أدومُها وإن قلَّ».',
          source: 'متفق عليه',
          tags: 'المداومة, البركة, العمل',
          createdAt: now - 86400000 * 3
        },
        {
          id: 'ref_st_3',
          title: 'قصة البستاني وبذرة الخيزران',
          category: 'story',
          content: 'تظل بذرة الخيزران تحت الأرض سنوات تُسقى دون أن يظهر لها أثر، لأنها تبني شبكة جذور عميقة، ثم تنطلق في أسابيع قليلة لعشرات الأمتار.',
          source: 'قصة ملهمة عن البناء الصامت',
          tags: 'صبر, نجاح, جذور',
          createdAt: now - 86400000 * 2
        }
      ],
      schedule: [
        {
          id: 'sch_st_1',
          date: today,
          projectId: proj1Id,
          title: 'لماذا تفشل خططنا بعد اليوم الثالث؟',
          platforms: ['instagram', 'tiktok', 'youtube'],
          status: 'planned',
          notes: 'النشر الساعة 8 مساءً'
        }
      ]
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const starter = createStarterData();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(starter));
        return starter;
      }
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (_) {
      const starter = createStarterData();
      return starter;
    }
  }

  function normalizeState(parsed) {
    const base = {
      version: 1,
      settings: {
        theme: 'dark',
        wpm: 130,
        pinEnabled: false,
        pinHash: '',
        teleprompterSpeed: 38,
        teleprompterFontSize: 30,
        youtubeClientId: '',
        ...(parsed && parsed.settings ? parsed.settings : {})
      },
      series: Array.isArray(parsed && parsed.series) ? parsed.series : [],
      projects: Array.isArray(parsed && parsed.projects) ? parsed.projects : [],
      ideas: Array.isArray(parsed && parsed.ideas) ? parsed.ideas : [],
      references: Array.isArray(parsed && parsed.references) ? parsed.references : [],
      schedule: Array.isArray(parsed && parsed.schedule) ? parsed.schedule : [],
      quickScheduled: Array.isArray(parsed && parsed.quickScheduled) ? parsed.quickScheduled : []
    };

    base.projects = base.projects.map(p => ({
      id: p.id || window.OswaUtils.uid('proj'),
      title: p.title || 'مشروع بدون عنوان',
      type: p.type === 'long' ? 'long' : 'reel',
      stage: STAGES.some(s => s.id === p.stage) ? p.stage : 'idea',
      seriesId: p.seriesId || '',
      episodeNumber: p.episodeNumber === undefined || p.episodeNumber === null ? '' : p.episodeNumber,
      activeVoiceoverId: p.activeVoiceoverId || '',
      script: {
        intro: '',
        body: '',
        outro: '',
        filmingNotes: '',
        ...(p.script || {})
      },
      scenes: Array.isArray(p.scenes) ? p.scenes : [],
      checklist: Array.isArray(p.checklist) && p.checklist.length > 0 ? p.checklist : createDefaultChecklist(),
      publishMeta: {
        titles: ['', '', ''],
        thumbnailIdea: '',
        description: '',
        postPublishNote: '',
        ...(p.publishMeta || {})
      },
      createdAt: p.createdAt || Date.now(),
      updatedAt: p.updatedAt || Date.now()
    }));

    return base;
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      window.OswaUtils.toast('تعذّر الحفظ في الذاكرة المحلية — يرجى التحقق من المساحة', 'error');
    }
  }

  function getState() {
    return state;
  }

  function updateSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    save();
    return state.settings;
  }

  // Projects CRUD
  function getProject(id) {
    return state.projects.find(p => p.id === id) || null;
  }

  function addProject({ title, type = 'reel', stage = 'script', seriesId = '', episodeNumber = '', useTemplate = true, initialNotes = '' }) {
    const script = useTemplate
      ? getScriptTemplate(type)
      : { intro: '', body: '', outro: '', filmingNotes: '' };
    if (initialNotes) {
      script.filmingNotes = script.filmingNotes
        ? `${initialNotes}\n\n${script.filmingNotes}`
        : initialNotes;
    }
    const project = {
      id: window.OswaUtils.uid('proj'),
      title: String(title || 'مشروع جديد').trim(),
      type: type === 'long' ? 'long' : 'reel',
      stage: STAGES.some(s => s.id === stage) ? stage : 'idea',
      seriesId: seriesId || '',
      episodeNumber: episodeNumber !== '' && episodeNumber !== null && episodeNumber !== undefined ? Number(episodeNumber) : '',
      activeVoiceoverId: '',
      script,
      scenes: [],
      checklist: createDefaultChecklist(),
      publishMeta: createEmptyPublishMeta(),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    state.projects.unshift(project);
    save();
    return project;
  }

  function updateProject(id, patch) {
    const idx = state.projects.findIndex(p => p.id === id);
    if (idx === -1) return null;
    state.projects[idx] = {
      ...state.projects[idx],
      ...patch,
      updatedAt: Date.now()
    };
    save();
    return state.projects[idx];
  }

  async function deleteProject(id) {
    state.projects = state.projects.filter(p => p.id !== id);
    state.schedule = state.schedule.map(s => s.projectId === id ? { ...s, projectId: '' } : s);
    save();
    try {
      await window.OswaDB.deleteMediaByProjectIds([id]);
    } catch (_) {}
  }

  function getProjectFullScriptText(project, includeNotes = false) {
    if (!project || !project.script) return '';
    const parts = [];
    if (project.script.intro && project.script.intro.trim()) {
      parts.push(project.script.intro.trim());
    }
    if (project.script.body && project.script.body.trim()) {
      parts.push(project.script.body.trim());
    }
    if (project.script.outro && project.script.outro.trim()) {
      parts.push(project.script.outro.trim());
    }
    if (includeNotes && project.script.filmingNotes && project.script.filmingNotes.trim()) {
      parts.push('--- ملاحظات التصوير ---\n' + project.script.filmingNotes.trim());
    }
    return parts.join('\n\n');
  }

  function getProjectScriptStats(project) {
    const spoken = getProjectFullScriptText(project, false);
    const words = window.OswaUtils.countWords(spoken);
    const durationSec = window.OswaUtils.estimateDurationSeconds(words, state.settings.wpm || 130);
    return { words, durationSec };
  }

  // Ideas CRUD
  function addIdea({ title, type = 'reel', seriesId = '', notes = '' }) {
    const idea = {
      id: window.OswaUtils.uid('idea'),
      title: String(title || '').trim(),
      type: type === 'long' ? 'long' : 'reel',
      seriesId: seriesId || '',
      notes: String(notes || '').trim(),
      createdAt: Date.now()
    };
    state.ideas.unshift(idea);
    save();
    return idea;
  }

  function updateIdea(id, patch) {
    const idx = state.ideas.findIndex(i => i.id === id);
    if (idx === -1) return null;
    state.ideas[idx] = { ...state.ideas[idx], ...patch };
    save();
    return state.ideas[idx];
  }

  function deleteIdea(id) {
    state.ideas = state.ideas.filter(i => i.id !== id);
    save();
  }

  function convertIdeaToProject(ideaId) {
    const idea = state.ideas.find(i => i.id === ideaId);
    if (!idea) return null;
    let nextEp = '';
    if (idea.seriesId) {
      const existing = state.projects.filter(p => p.seriesId === idea.seriesId);
      nextEp = existing.length + 1;
    }
    const project = addProject({
      title: idea.title,
      type: idea.type,
      stage: 'script',
      seriesId: idea.seriesId || '',
      episodeNumber: nextEp,
      useTemplate: true,
      initialNotes: idea.notes ? `ملاحظات الفكرة الأولية:\n${idea.notes}` : ''
    });
    deleteIdea(ideaId);
    return project;
  }

  // References (الشواهد) CRUD
  function addReference({ title, category = 'story', content = '', source = '', tags = '' }) {
    const ref = {
      id: window.OswaUtils.uid('ref'),
      title: String(title || '').trim(),
      category,
      content: String(content || '').trim(),
      source: String(source || '').trim(),
      tags: String(tags || '').trim(),
      createdAt: Date.now()
    };
    state.references.unshift(ref);
    save();
    return ref;
  }

  function updateReference(id, patch) {
    const idx = state.references.findIndex(r => r.id === id);
    if (idx === -1) return null;
    state.references[idx] = { ...state.references[idx], ...patch };
    save();
    return state.references[idx];
  }

  function deleteReference(id) {
    state.references = state.references.filter(r => r.id !== id);
    save();
  }

  // Series CRUD
  function addSeries({ title, description = '', targetCount = 5 }) {
    const item = {
      id: window.OswaUtils.uid('series'),
      title: String(title || '').trim(),
      description: String(description || '').trim(),
      targetCount: Math.max(1, Number(targetCount) || 5),
      createdAt: Date.now()
    };
    state.series.unshift(item);
    save();
    return item;
  }

  function updateSeries(id, patch) {
    const idx = state.series.findIndex(s => s.id === id);
    if (idx === -1) return null;
    state.series[idx] = { ...state.series[idx], ...patch };
    save();
    return state.series[idx];
  }

  function deleteSeries(id) {
    state.series = state.series.filter(s => s.id !== id);
    state.projects = state.projects.map(p => p.seriesId === id ? { ...p, seriesId: '', episodeNumber: '' } : p);
    state.ideas = state.ideas.map(i => i.seriesId === id ? { ...i, seriesId: '' } : i);
    save();
  }

  // Schedule CRUD
  function addScheduleItem({ date, projectId = '', title = '', platforms = [], status = 'planned', notes = '' }) {
    const linked = projectId ? getProject(projectId) : null;
    const item = {
      id: window.OswaUtils.uid('sch'),
      date,
      projectId: projectId || '',
      title: String(title || (linked ? linked.title : 'فيديو مجدول')).trim(),
      platforms: Array.isArray(platforms) ? platforms : [],
      status: status === 'published' ? 'published' : 'planned',
      notes: String(notes || '').trim(),
      createdAt: Date.now()
    };
    state.schedule.push(item);
    save();
    return item;
  }

  function updateScheduleItem(id, patch) {
    const idx = state.schedule.findIndex(s => s.id === id);
    if (idx === -1) return null;
    state.schedule[idx] = { ...state.schedule[idx], ...patch };
    save();
    return state.schedule[idx];
  }

  function deleteScheduleItem(id) {
    state.schedule = state.schedule.filter(s => s.id !== id);
    save();
  }

  // Quick-Uploaded Scheduled Videos (lightweight metadata only, no video blob)
  function addQuickScheduled({ videoId = '', title = '', description = '', publishAt = '', publishAtLocal = '', thumbnailDataUrl = '' }) {
    const item = {
      id: window.OswaUtils.uid('qsch'),
      stage: 'scheduled',
      quickUpload: true,
      videoId: String(videoId || '').trim(),
      title: String(title || 'فيديو مجدول').trim(),
      description: String(description || ''),
      publishAt: String(publishAt || ''),
      publishAtLocal: String(publishAtLocal || ''),
      thumbnailDataUrl: String(thumbnailDataUrl || ''),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    if (!Array.isArray(state.quickScheduled)) state.quickScheduled = [];
    state.quickScheduled.unshift(item);
    save();
    return item;
  }

  function updateQuickScheduled(id, patch) {
    if (!Array.isArray(state.quickScheduled)) return null;
    const idx = state.quickScheduled.findIndex(q => q.id === id);
    if (idx === -1) return null;
    state.quickScheduled[idx] = {
      ...state.quickScheduled[idx],
      ...patch,
      updatedAt: Date.now()
    };
    save();
    return state.quickScheduled[idx];
  }

  function deleteQuickScheduled(id) {
    if (!Array.isArray(state.quickScheduled)) return;
    state.quickScheduled = state.quickScheduled.filter(q => q.id !== id);
    save();
  }

  // Backup Export & Import
  function exportBackupJson() {
    const payload = {
      app: 'Oswa',
      exportedAt: new Date().toISOString(),
      version: 1,
      data: {
        settings: {
          theme: state.settings.theme,
          wpm: state.settings.wpm,
          teleprompterSpeed: state.settings.teleprompterSpeed,
          teleprompterFontSize: state.settings.teleprompterFontSize,
          youtubeClientId: state.settings.youtubeClientId || ''
        },
        series: state.series,
        projects: state.projects,
        ideas: state.ideas,
        schedule: state.schedule,
        quickScheduled: state.quickScheduled || []
      }
    };
    return JSON.stringify(payload, null, 2);
  }

  function importBackupJson(rawText) {
    const parsed = JSON.parse(rawText);
    const source = parsed && parsed.data ? parsed.data : parsed;
    const isValidOswa = source && (
      Array.isArray(source.projects) ||
      Array.isArray(source.ideas) ||
      Array.isArray(source.series) ||
      Array.isArray(source.schedule) ||
      Array.isArray(source.references)
    );
    if (!isValidOswa) {
      throw new Error('ملف النسخة الاحتياطية غير صالح أو غير متوافق مع تطبيق أسوة');
    }
    const currentPin = {
      pinEnabled: state.settings.pinEnabled,
      pinHash: state.settings.pinHash
    };
    const currentYtClientId = state.settings.youtubeClientId || '';
    // Silently ignore legacy references field if present in older backups
    const sanitized = { ...source };
    delete sanitized.references;

    state = normalizeState(sanitized);
    // Keep existing PIN configuration safe unless user changes it explicitly
    state.settings.pinEnabled = currentPin.pinEnabled;
    state.settings.pinHash = currentPin.pinHash;
    // Preserve existing YouTube Client ID if the imported backup does not contain one
    if (!state.settings.youtubeClientId && currentYtClientId) {
      state.settings.youtubeClientId = currentYtClientId;
    }
    save();
    return state;
  }

  return {
    STAGES,
    PROJECT_TYPES,
    REF_CATEGORIES,
    PLATFORMS,
    createDefaultChecklist,
    getScriptTemplate,
    getState,
    save,
    updateSettings,
    getProject,
    addProject,
    updateProject,
    deleteProject,
    getProjectFullScriptText,
    getProjectScriptStats,
    addIdea,
    updateIdea,
    deleteIdea,
    convertIdeaToProject,
    addReference,
    updateReference,
    deleteReference,
    addSeries,
    updateSeries,
    deleteSeries,
    addScheduleItem,
    updateScheduleItem,
    deleteScheduleItem,
    addQuickScheduled,
    updateQuickScheduled,
    deleteQuickScheduled,
    exportBackupJson,
    importBackupJson
  };
})();
