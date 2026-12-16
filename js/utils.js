/* ==========================================================================
   js/utils.js — Formatting, Timecodes, SRT Export, Clipboard, Share, Toast
   ========================================================================== */

window.OswaUtils = (() => {
  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function countWords(text) {
    if (!text) return 0;
    const cleaned = String(text)
      .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics for clean counting
      .trim();
    if (!cleaned) return 0;
    return cleaned.split(/\s+/).filter(Boolean).length;
  }

  function estimateDurationSeconds(wordCount, wpm = 130) {
    if (!wordCount || wordCount <= 0) return 0;
    const rate = Math.max(60, Number(wpm) || 130);
    return Math.round((wordCount / rate) * 60);
  }

  function formatDurationAr(totalSeconds) {
    const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    if (mins === 0) return `${rem} ثانية`;
    if (rem === 0) return `${mins} دقيقة`;
    return `${mins} د ${rem} ث`;
  }

  function formatTimecode(seconds, withTenths = false) {
    const val = Math.max(0, Number(seconds) || 0);
    const mins = Math.floor(val / 60);
    const secs = Math.floor(val % 60);
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    if (withTenths) {
      const tenth = Math.floor((val - Math.floor(val)) * 10);
      return `${mm}:${ss}.${tenth}`;
    }
    return `${mm}:${ss}`;
  }

  function parseTimecode(str) {
    if (typeof str === 'number' && !Number.isNaN(str)) return Math.max(0, str);
    const raw = String(str || '').trim().replace(',', '.');
    if (!raw) return 0;
    if (/^\d+(\.\d+)?$/.test(raw)) return Math.max(0, parseFloat(raw));
    const parts = raw.split(':').map(p => parseFloat(p));
    if (parts.some(n => Number.isNaN(n))) return 0;
    if (parts.length === 2) {
      return Math.max(0, parts[0] * 60 + parts[1]);
    }
    if (parts.length === 3) {
      return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
    }
    return 0;
  }

  function formatSrtTimestamp(seconds) {
    const totalMs = Math.max(0, Math.round((Number(seconds) || 0) * 1000));
    const hrs = Math.floor(totalMs / 3600000);
    const mins = Math.floor((totalMs % 3600000) / 60000);
    const secs = Math.floor((totalMs % 60000) / 1000);
    const ms = totalMs % 1000;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  }

  function buildSrt(scenes, fallbackAudioDuration = 0) {
    const valid = (scenes || []).filter(s => (s.text || '').trim().length > 0);
    if (valid.length === 0) return '';

    const blocks = valid.map((scene, idx) => {
      const start = Math.max(0, Number(scene.startTime) || 0);
      let end = Number(scene.endTime);
      const nextScene = valid[idx + 1];
      if (!end || end <= start) {
        if (nextScene && Number(nextScene.startTime) > start) {
          end = Number(nextScene.startTime);
        } else if (fallbackAudioDuration && fallbackAudioDuration > start) {
          end = fallbackAudioDuration;
        } else {
          const words = countWords(scene.text);
          end = start + Math.max(2, estimateDurationSeconds(words, 130));
        }
      }
      const cleanText = scene.text.trim().replace(/\r\n/g, '\n');
      return `${idx + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${cleanText}`;
    });

    return blocks.join('\n\n') + '\n';
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} بايت`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} ك.ب`;
    if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} م.ب`;
    return `${(b / (1024 * 1024 * 1024)).toFixed(2)} ج.ب`;
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatDateAr(isoOrTs) {
    if (!isoOrTs) return '';
    const d = typeof isoOrTs === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoOrTs)
      ? new Date(`${isoOrTs}T12:00:00`)
      : new Date(isoOrTs);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      }).format(d);
    } catch (_) {
      return d.toLocaleDateString();
    }
  }

  function sanitizeFilename(name, fallback = 'oswa-file') {
    const cleaned = String(name || '')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '_');
    return cleaned || fallback;
  }

  async function copyToClipboard(text) {
    const content = String(text || '');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(content);
        return true;
      }
    } catch (_) {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = content;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
  }

  function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([text], { type: mime });
    downloadBlob(blob, filename);
  }

  async function shareOrDownloadJson(jsonString, filename) {
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    try {
      if (typeof File !== 'undefined' && navigator.share && navigator.canShare) {
        const file = new File([blob], filename, { type: 'application/json' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'نسخة احتياطية — تطبيق أسوة',
            text: 'نسخة احتياطية لبيانات تطبيق أسوة لصناعة المحتوى',
            files: [file]
          });
          return 'shared';
        }
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to direct download
    }
    downloadBlob(blob, filename);
    return 'downloaded';
  }

  async function hashPin(pin) {
    const input = `oswa_pin_salt_v1::${String(pin)}`;
    if (window.crypto && window.crypto.subtle) {
      try {
        const enc = new TextEncoder().encode(input);
        const buf = await window.crypto.subtle.digest('SHA-256', enc);
        return Array.from(new Uint8Array(buf))
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');
      } catch (_) {
        // Fallback below
      }
    }
    // Deterministic fallback hash for non-HTTPS offline contexts
    let h1 = 0xdeadbeef ^ input.length;
    let h2 = 0x41c6ce57 ^ input.length;
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }

  let toastTimer = null;
  function toast(message, type = 'info') {
    const root = document.getElementById('toast-root');
    if (!root) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    root.innerHTML = '';
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    root.appendChild(el);
    toastTimer = setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.22s ease';
      setTimeout(() => {
        if (el.parentNode) el.remove();
      }, 240);
    }, 2200);
  }

  function isoToDatetimeLocal(isoOrLocal) {
    if (!isoOrLocal) return '';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(isoOrLocal).trim())) {
      return String(isoOrLocal).trim();
    }
    const d = new Date(isoOrLocal);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day}T${hh}:${mm}`;
  }

  function formatDateTimeAr(isoOrLocal) {
    if (!isoOrLocal) return '';
    const d = new Date(isoOrLocal);
    if (Number.isNaN(d.getTime())) return String(isoOrLocal);
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      }).format(d);
    } catch (_) {
      return d.toLocaleString();
    }
  }

  function compressImageToDataUrl(fileOrBlob, maxWidth = 320, quality = 0.72) {
    return new Promise((resolve) => {
      if (!fileOrBlob) {
        resolve('');
        return;
      }
      const url = URL.createObjectURL(fileOrBlob);
      const img = new Image();
      img.onload = () => {
        try {
          const origW = img.naturalWidth || img.width || maxWidth;
          const origH = img.naturalHeight || img.height || Math.round(maxWidth * 9 / 16);
          const scale = origW > maxWidth ? (maxWidth / origW) : 1;
          const targetW = Math.max(1, Math.round(origW * scale));
          const targetH = Math.max(1, Math.round(origH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          URL.revokeObjectURL(url);
          resolve(dataUrl || '');
        } catch (_) {
          URL.revokeObjectURL(url);
          resolve('');
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve('');
      };
      img.src = url;
    });
  }

  return {
    uid,
    escapeHtml,
    countWords,
    estimateDurationSeconds,
    formatDurationAr,
    formatTimecode,
    parseTimecode,
    formatSrtTimestamp,
    buildSrt,
    formatBytes,
    todayIso,
    formatDateAr,
    isoToDatetimeLocal,
    formatDateTimeAr,
    compressImageToDataUrl,
    sanitizeFilename,
    copyToClipboard,
    downloadBlob,
    downloadText,
    shareOrDownloadJson,
    hashPin,
    toast
  };
})();
